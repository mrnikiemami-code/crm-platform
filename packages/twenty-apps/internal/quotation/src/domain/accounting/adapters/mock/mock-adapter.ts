import {
  DEFAULT_MOCK_PROFILE,
  mockProfileCapabilities,
  type MockProfile,
} from 'src/domain/accounting/adapters/mock/mock-profiles';
import {
  ACCOUNTING_ADAPTER_CONTRACT_VERSION,
  type AccountingAdapter,
  type AdapterHealth,
  type RemoteCatalogItem,
  type RemoteCustomerFinanceSummary,
  type RemoteCustomerLedgerRow,
  type RemoteDocument,
  type RemoteItemInput,
  type RemotePage,
  type RemotePageRequest,
  type RemoteParty,
  type RemotePartyInput,
  type RemoteProformaInput,
  type RemoteProformaObservation,
} from 'src/domain/accounting/adapter-contract';
import {
  type AdapterCapabilities,
  type RemoteReadStrategy,
} from 'src/domain/accounting/capabilities';
import {
  clampPageSize,
  decodeRemoteOffsetCursor,
  encodeRemoteOffsetCursor,
} from 'src/domain/accounting/pagination';
import { MOCK_CATALOG_ITEMS, MOCK_PARTIES, MOCK_PARTY_UAT_100 } from 'src/domain/accounting/adapters/mock/mock-dataset';
import {
  loadMockDurableCatalog,
  MOCK_PROFORMA_REPORT_LIMIT,
  saveMockDurableCatalog,
  type MockDurableCatalogClient,
  type MockFault,
  type MockFaultOperation,
  type MockFaults,
} from 'src/domain/accounting/adapters/mock/mock-durable-catalog';
import { accepted, refused, type Result } from 'src/domain/shared/result';

// A deterministic adapter used by tests and by a workspace that wants to exercise the
// import/preview surfaces without a vendor server. It is deliberately NOT a simulation of
// Asan's response codes: those are tested against the real parser with recorded fixtures.
// Its job is to make the CRM side of the contract observable and repeatable.
//
// It can declare either read strategy. `REMOTE_PAGED` gives tests a destination that really
// pages (the page is cut from its own store and the cursor is its own token), which is how
// the paged branch is proven end to end with no vendor call. `REMOTE_UNPAGED` is the default
// because that is what Asan is, and the mock must not describe a richer API than Asan has.
export type MockAdapterConfig = {
  items?: RemoteCatalogItem[];
  parties?: RemoteParty[];
  readStrategy?: RemoteReadStrategy;
  // Which destination contract this mock stands in for. Defaults to the simple contract so
  // the default mock never pretends to need a code its "vendor" does not read.
  profile?: MockProfile;
  // Forces every write to fail so retry and failure paths can be exercised.
  refuseWrites?: boolean;
  now?: () => Date;
  // Durable workspace KV so outbound writes survive across requests and workers.
  durable?: {
    connectionId: string;
    client: MockDurableCatalogClient;
  };
};

const DEFAULT_ITEMS: RemoteCatalogItem[] = MOCK_CATALOG_ITEMS;

const DEFAULT_PARTIES: RemoteParty[] = MOCK_PARTIES;

const mockCapabilities = (
  readStrategy: RemoteReadStrategy,
  profile: MockProfile,
): AdapterCapabilities => ({
  ...mockProfileCapabilities(profile),
  readStrategy,
});

export class MockAccountingAdapter implements AccountingAdapter {
  readonly id = 'mock' as const;
  readonly contractVersion = ACCOUNTING_ADAPTER_CONTRACT_VERSION;
  readonly capabilities: AdapterCapabilities;
  readonly isLive = false;

  private items: RemoteCatalogItem[];
  private parties: RemoteParty[];
  private readonly refuseWrites: boolean;
  private readonly now: () => Date;
  private readonly durable: MockAdapterConfig['durable'];
  private hydrated = false;
  private nextDocumentNumber = 500;
  private proformas: RemoteProformaObservation[] = [];
  private faults: MockFaults = {};

  constructor(config: MockAdapterConfig = {}) {
    this.items = [...(config.items ?? DEFAULT_ITEMS)];
    this.parties = [...(config.parties ?? (config.profile === 'PARTY_UAT' ? MOCK_PARTY_UAT_100 : DEFAULT_PARTIES))];
    this.capabilities = mockCapabilities(
      config.readStrategy ?? 'REMOTE_UNPAGED',
      config.profile ?? DEFAULT_MOCK_PROFILE,
    );
    this.refuseWrites = config.refuseWrites ?? false;
    this.now = config.now ?? (() => new Date());
    this.durable = config.durable;
  }

  private async hydrate(): Promise<void> {
    if (this.hydrated || this.durable === undefined) {
      this.hydrated = true;
      return;
    }

    const stored = await loadMockDurableCatalog(this.durable);

    if (stored !== null) {
      this.items = stored.items;
      this.parties = stored.parties;
      this.nextDocumentNumber = stored.nextDocumentNumber;
      this.proformas = stored.proformas ?? [];
      this.faults = stored.faults ?? {};
    }

    this.hydrated = true;
  }

  private async persist(): Promise<void> {
    if (this.durable === undefined) {
      return;
    }

    await saveMockDurableCatalog({
      ...this.durable,
      state: {
        items: this.items,
        parties: this.parties,
        nextDocumentNumber: this.nextDocumentNumber,
        proformas: this.proformas,
        faults: this.faults,
      },
    });
  }

  // A fault fires once: it is removed from the vendor state in the same persist that
  // records (or skips) the write, so a retry observes the committed vendor state.
  private takeFault(operation: MockFaultOperation): MockFault | null {
    const fault = this.faults[operation] ?? null;

    if (fault !== null) {
      const { [operation]: _consumed, ...remaining } = this.faults;
      this.faults = remaining;
    }

    return fault;
  }

  private async timeoutBeforeCommit<TValue>(): Promise<Result<TValue>> {
    await this.persist();

    return refused('TIMEOUT', 'mock fixture: the vendor did not answer before committing');
  }

  private async commitThenTimeout<TValue>(): Promise<Result<TValue>> {
    await this.persist();

    return refused('TIMEOUT', 'mock fixture: the vendor committed, then the answer was lost');
  }

  private partyWritableFields(): string[] {
    return [...(this.capabilities.parties.fields?.writable ?? [])];
  }

  private writablePartyFields(input: RemotePartyInput): Record<string, string | null> {
    const source = input as unknown as Record<string, unknown>;
    return Object.fromEntries(this.partyWritableFields().map((field) => {
      const value = source[field];
      return [field, typeof value === 'string' ? value : null];
    }));
  }

  async testConnection(): Promise<Result<AdapterHealth>> {
    return accepted({
      kind: 'REACHABLE',
      checkedAt: this.now().toISOString(),
      latencyMs: 1,
      transportIsSecure: true,
      detail: 'mock adapter answered without a network call',
    });
  }

  async listItems(): Promise<Result<RemoteCatalogItem[]>> {
    await this.hydrate();
    return accepted([...this.items]);
  }

  // Explicit synthetic warehouse fixture; no positional inference from stock.
  async listStores() {
    return accepted([{ externalStorageId: '90', name: 'انبار مرکزی (آزمایشی)' },
      { externalStorageId: '7', name: 'انبار دوم (آزمایشی)' }]);
  }

  async readStockByStore(externalItemId: string, externalStorageId: string): Promise<Result<number>> {
    await this.hydrate();
    if (this.items.filter(item => item.externalItemId === externalItemId && item.isActive).length !== 1) return refused('UNAVAILABLE', 'unknown mock item');
    if (externalItemId === '1001' && externalStorageId === '90') return accepted(0);
    if (externalItemId === '1001' && externalStorageId === '7') return accepted(12);
    if (externalItemId === '1003' && externalStorageId === '7') return accepted(4);
    return refused('UNAVAILABLE', 'no explicit mock warehouse balance');
  }

  async listParties(): Promise<Result<RemoteParty[]>> {
    await this.hydrate();
    return accepted([...this.parties]);
  }

  // Present on the mock regardless of the declared strategy, so a test can prove that a
  // `REMOTE_PAGED` destination is read page by page. The mapping service only calls these
  // when the adapter DECLARES `REMOTE_PAGED`, which is the same gate a real vendor uses.
  async readItemPage(
    request: RemotePageRequest,
  ): Promise<Result<RemotePage<RemoteCatalogItem>>> {
    await this.hydrate();
    return this.readPage(
      this.items,
      request,
      (item) => [item.code, item.name, item.externalItemId, item.secondaryName ?? ''],
    );
  }

  async readPartyPage(
    request: RemotePageRequest,
  ): Promise<Result<RemotePage<RemoteParty>>> {
    await this.hydrate();
    return this.readPage(
      this.parties,
      request,
      (party) => [
        party.code,
        party.fullName,
        party.externalPartyId,
        party.nationalCode ?? '',
        party.mobile ?? '',
      ],
    );
  }

  // One page, cut from the adapter's own store. A cursor from a different generation is
  // refused rather than reinterpreted, because an offset into a changed list would attach a
  // decision to the wrong record.
  private readPage<TRow>(
    rows: TRow[],
    request: RemotePageRequest,
    haystack: (row: TRow) => string[],
  ): Result<RemotePage<TRow>> {
    const offset = decodeRemoteOffsetCursor(request.cursor);

    if (offset === null) {
      return refused('INVALID_RESPONSE', 'the mock adapter did not issue this cursor');
    }

    const needle = request.search.trim().toLowerCase();
    const matching =
      needle === ''
        ? rows
        : rows.filter((row) =>
            haystack(row).some((field) =>
              field.toLowerCase().includes(needle),
            ),
          );

    const pageSize = clampPageSize(request.pageSize);
    const safeOffset = Math.min(offset, matching.length);
    const end = Math.min(safeOffset + pageSize, matching.length);

    return accepted({
      rows: matching.slice(safeOffset, end),
      nextCursor: end < matching.length ? encodeRemoteOffsetCursor(end) : null,
      hasNextPage: end < matching.length,
      totalKnown: matching.length,
    });
  }

  async createItem(input: RemoteItemInput): Promise<Result<RemoteCatalogItem>> {
    await this.hydrate();
    if (this.refuseWrites) {
      return refused('VENDOR_REFUSED', 'the mock adapter is configured to refuse writes');
    }

    if (!/^\d+$/.test(input.code) || Number(input.code) <= 0) {
      return refused('ASAN_PRODUCT_CODE_INVALID', 'the mock needs a positive numeric code');
    }

    const fault = this.takeFault('createItem');

    if (fault === 'TIMEOUT_BEFORE_COMMIT') {
      return this.timeoutBeforeCommit();
    }

    const created: RemoteCatalogItem = {
      externalItemId: input.externalItemId ?? input.code,
      code: input.code,
      name: input.name,
      secondaryName: input.secondaryName,
      sellPriceUnits: input.sellPriceUnits,
      salesPriceUnits: input.salesPriceUnits,
      stock: null,
      remoteVersion: `mock-${this.items.length + 1}`,
      isActive: true,
    };

    this.items.push(created);

    if (fault === 'COMMIT_THEN_TIMEOUT') {
      return this.commitThenTimeout();
    }

    await this.persist();

    return accepted(created);
  }

  async updateItemPrices(
    input: RemoteItemInput,
  ): Promise<Result<RemoteCatalogItem>> {
    await this.hydrate();
    if (this.refuseWrites) {
      return refused('VENDOR_REFUSED', 'the mock adapter is configured to refuse writes');
    }

    const index = this.items.findIndex(
      (item) => item.code === (input.externalItemId ?? input.code),
    );

    if (index < 0) {
      return refused('TARGET_NOT_LINKED', 'the mock has no such item');
    }

    const fault = this.takeFault('updateItemPrices');

    if (fault === 'TIMEOUT_BEFORE_COMMIT') {
      return this.timeoutBeforeCommit();
    }

    const updated: RemoteCatalogItem = {
      ...this.items[index],
      sellPriceUnits: input.sellPriceUnits,
      salesPriceUnits: input.salesPriceUnits,
      remoteVersion: `${this.items[index].remoteVersion}-p`,
    };

    this.items[index] = updated;

    if (fault === 'COMMIT_THEN_TIMEOUT') {
      return this.commitThenTimeout();
    }

    await this.persist();

    return accepted(updated);
  }

  async createParty(input: RemotePartyInput): Promise<Result<RemoteParty>> {
    await this.hydrate();
    if (this.refuseWrites) {
      return refused('VENDOR_REFUSED', 'the mock adapter is configured to refuse writes');
    }

    if (input.externalPartyId !== null && this.parties.some(party => party.externalPartyId === input.externalPartyId)) {
      return refused('ASAN_CUSTOMER_ALREADY_EXISTS', 'mock fixture identity already exists');
    }
    const fault = this.takeFault('createParty');
    if (fault === 'TIMEOUT_BEFORE_COMMIT') {
      return this.timeoutBeforeCommit();
    }
    // Like Asan's PersonCode, an assigned identity is a positive integer above 100.
    const externalPartyId = input.externalPartyId ?? String(Math.max(100, ...this.parties
      .map((party) => /^[1-9]\d*$/.test(party.externalPartyId) ? Number(party.externalPartyId) : 0)
      .filter((value) => Number.isSafeInteger(value))) + 1);
    // The vendor stores only what its customer contract can carry; anything else the CRM
    // holds (email, registration number, split names) never reaches the destination.
    const created: RemoteParty = {
      ...this.writablePartyFields(input),
      externalPartyId,
      code: externalPartyId,
      fullName: input.fullName,
      mobile: input.mobile,
      nationalCode: input.nationalCode,
      remoteVersion: `mock-party-${externalPartyId}-v1`,
    };

    this.parties.push(created);
    if (fault === 'COMMIT_THEN_TIMEOUT') {
      return this.commitThenTimeout();
    }
    await this.persist();

    return accepted(created);
  }

  async updateParty(input: RemotePartyInput): Promise<Result<RemoteParty>> {
    await this.hydrate();
    if (this.refuseWrites) {
      return refused('VENDOR_REFUSED', 'the mock adapter is configured to refuse writes');
    }

    if (input.externalPartyId === null) {
      return refused('TARGET_NOT_LINKED', 'the mock has no such party');
    }

    const index = this.parties.findIndex(
      (party) => party.externalPartyId === input.externalPartyId,
    );

    if (index < 0) {
      return refused('TARGET_NOT_LINKED', 'the mock has no such party');
    }

    const fault = this.takeFault('updateParty');

    if (fault === 'TIMEOUT_BEFORE_COMMIT') {
      return this.timeoutBeforeCommit();
    }

    // Asan's customer update replaces the whole writable record. As its adapter does, an
    // absent writable value is carried from the current vendor record instead of blanking
    // it, and fields outside the writable contract keep their vendor value.
    const current = this.parties[index];
    const body = this.writablePartyFields(input);
    const replaced = Object.fromEntries(this.partyWritableFields().map((field) => {
      const next = body[field];
      return [field, typeof next === 'string' && next.trim() !== '' ? next : current[field as keyof RemoteParty] ?? null];
    }));
    const renamed = replaced.fullName !== current.fullName;
    const updated: RemoteParty = {
      ...current,
      ...replaced,
      // The vendor has one name field; a stale split name must not outrank the new one.
      ...(renamed ? { firstName: null, lastName: null, companyName: null } : {}),
      externalPartyId: current.externalPartyId,
      code: current.code,
      remoteVersion: current.remoteVersion + '-u',
    };

    this.parties[index] = updated;

    if (fault === 'COMMIT_THEN_TIMEOUT') {
      return this.commitThenTimeout();
    }

    await this.persist();

    return accepted(updated);
  }

  // Deterministic read-only finance fixtures. Amounts derive from the customer
  // code so a report is repeatable; customer 106 reports no credit fields so the
  // UI's unavailable-data state is observable without a vendor.
  private async financeParty(externalPartyId: string): Promise<Result<number>> {
    await this.hydrate();
    if (!/^[1-9]\d{0,8}$/.test(externalPartyId) ||
        this.parties.filter(party => party.externalPartyId === externalPartyId).length !== 1) {
      return refused('ASAN_INCOMPLETE_DATASET', 'mock fixture has no unique customer for this code');
    }
    return accepted(Number(externalPartyId));
  }

  async readCustomerFinance(externalPartyId: string): Promise<Result<RemoteCustomerFinanceSummary>> {
    const party = await this.financeParty(externalPartyId);
    if (!party.ok) return party;
    const reported = (value: number) => ({ reportedText: String(value), representation: 'JSON_NUMBER' as const });
    const withoutCredit = party.value === 106;
    return accepted({
      customerExternalId: externalPartyId,
      remain: reported(party.value * 125_000),
      bookCredit: withoutCredit ? null : reported(party.value * 1_000_000),
      chequeCredit: withoutCredit ? null : reported(party.value * 400_000),
      settlementDays: withoutCredit ? null : 30,
    });
  }

  async readCustomerLedger(externalPartyId: string, from: string, to: string): Promise<Result<RemoteCustomerLedgerRow[]>> {
    const party = await this.financeParty(externalPartyId);
    if (!party.ok) return party;
    const start = Date.parse(from + 'T00:00:00.000Z');
    const end = Date.parse(to + 'T00:00:00.000Z');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      return refused('INVALID_INPUT', 'mock ledger needs an ordered date range');
    }
    const rows: RemoteCustomerLedgerRow[] = [];
    let balance = 0;
    for (let time = start, rowNumber = 1; time <= end && rowNumber <= 10; time += 10 * 86_400_000, rowNumber += 1) {
      const debit = rowNumber % 2 === 1 ? party.value * 10_000 : 0;
      const credit = rowNumber % 2 === 0 ? party.value * 6_000 : 0;
      balance += debit - credit;
      rows.push({ rowNumber, shownDate: new Date(time).toISOString().slice(0, 10),
        description: rowNumber % 2 === 1 ? 'فاکتور فروش (آزمایشی)' : 'دریافت وجه (آزمایشی)',
        documentType: rowNumber % 2 === 1 ? 'فروش' : 'دریافت',
        debitText: String(debit), creditText: String(credit), balanceText: String(balance) });
    }
    return accepted(rows);
  }

  async listCustomerProformas(externalPartyId: string, count: number): Promise<Result<RemoteProformaObservation[]>> {
    const party = await this.financeParty(externalPartyId);
    if (!party.ok) return party;
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      return refused('INVALID_INPUT', 'recent document count must be between 1 and 100');
    }
    return accepted(Array.from({ length: Math.min(count, 3) }, (_, index) => ({
      externalDocumentId: String(party.value * 100 + index + 1),
      customerExternalId: externalPartyId,
      description: `پیش‌فاکتور آزمایشی ${index + 1}`,
      rows: [{ externalItemId: '1001', quantity: index + 1, observedPrice: 450_000, storageId: '90' }],
    })));
  }

  // A bounded recent-N report is independent vendor evidence, not a proof of
  // non-registration for a missing record or a certification of fiscal amounts.
  async listRecentProformas(count: number): Promise<Result<RemoteProformaObservation[]>> {
    await this.hydrate();
    if (!Number.isSafeInteger(count) || count < 1 || count > MOCK_PROFORMA_REPORT_LIMIT) {
      return refused('INVALID_INPUT', 'recent document count must be between 1 and 100');
    }
    // Re-read persisted vendor state even immediately after the write. A successful
    // local push is not independent evidence if the durable KV did not retain it.
    const observed = this.durable === undefined ? this.proformas :
      (await loadMockDurableCatalog(this.durable))?.proformas ?? [];
    return accepted(observed.slice(-count).reverse().map(document => ({
      ...document, rows: document.rows.map(row => ({ ...row })),
    })));
  }

  async registerProforma(
    input: RemoteProformaInput,
  ): Promise<Result<RemoteDocument>> {
    await this.hydrate();
    if (this.refuseWrites) {
      return refused('VENDOR_REFUSED', 'the mock adapter is configured to refuse writes');
    }
    // Persist what the destination received, not a later reconstruction from
    // the CRM. The document counter and observation share one durable KV write.
    const payload = input.payload as Record<string, unknown> | null;
    const customerId = payload?.CustomerID;
    const details = payload?.FactorDetails;
    if (!payload || typeof customerId !== 'number' || !Number.isSafeInteger(customerId) || customerId <= 0 ||
        typeof payload.Description !== 'string' || !payload.Description.trim() || payload.Description !== input.description ||
        !Array.isArray(details) || details.length < 1 || details.length > 2000 ||
        !Number.isSafeInteger(this.nextDocumentNumber) || this.nextDocumentNumber < 1 || this.nextDocumentNumber >= Number.MAX_SAFE_INTEGER) {
      return refused('INVALID_INPUT', 'mock proforma is missing a valid customer, description or rows');
    }
    const rows: RemoteProformaObservation['rows'] = [];
    for (const detail of details) {
      if (!detail || typeof detail !== 'object' ||
          typeof detail.ProductID !== 'number' || !Number.isSafeInteger(detail.ProductID) || detail.ProductID <= 0 ||
          typeof detail.StorageID !== 'number' || !Number.isSafeInteger(detail.StorageID) || detail.StorageID < 0 ||
          typeof detail.Count !== 'number' || !Number.isFinite(detail.Count) ||
          typeof detail.Price !== 'number' || !Number.isSafeInteger(detail.Price)) {
        return refused('INVALID_INPUT', 'invalid mock proforma detail');
      }
      rows.push({ externalItemId: String(detail.ProductID), storageId: String(detail.StorageID), quantity: detail.Count, observedPrice: detail.Price });
    }
    const fault = this.takeFault('registerProforma');
    if (fault === 'TIMEOUT_BEFORE_COMMIT') return this.timeoutBeforeCommit();
    const documentNumber = String(this.nextDocumentNumber);
    this.nextDocumentNumber += 1;
    this.proformas = [...this.proformas, {
      externalDocumentId: documentNumber,
      customerExternalId: String(customerId),
      description: input.description,
      rows,
    }].slice(-MOCK_PROFORMA_REPORT_LIMIT);
    if (fault === 'COMMIT_THEN_TIMEOUT') return this.commitThenTimeout();
    await this.persist();

    return accepted({
      externalDocumentId: documentNumber,
      documentNumber,
      registeredAt: this.now().toISOString(),
    });
  }
}
