import { createHash, randomUUID } from 'node:crypto';

import {
  buildAccountingOperationsQuery,
  buildCreateAccountingItemLinkMutation,
  buildCreateAccountingOperationMutation,
  buildExportableQuotationsQuery,
  buildUpdateAccountingItemLinkMutation,
  buildUpdateAccountingOperationMutation,
} from 'src/data/accounting-queries';
import { buildExportHeaderAndLinesQuery, buildExportIssuedRevisionQuery, buildExportLinksQuery,
  buildQuotationClaimMutation, buildQuotationClaimReadQuery, buildQuotationFinishMutation, buildSealedRevisionListQuery } from 'src/data/quotation-export-queries';
import { RecordApiError, executeRecordGraphql } from 'src/data/record-api';
import { requireActiveAccountingConnection } from 'src/services/accounting-connection.service';
import { loadItemLinks as loadImportedItemLinks } from 'src/services/accounting-import.service';
import {
  type AccountingAdapter,
  type AccountingMoneyUnit,
} from 'src/domain/accounting/adapter-contract';
import { crmMicrosToAsanUnits } from 'src/domain/accounting/adapters/asan/asan-money-unit';
import { compareQuotationReport, type QuotationReconciliationObservation } from 'src/domain/accounting/quotation-reconciliation';
import { type AsanFactorViewModel } from 'src/domain/accounting/adapters/asan/asan-factor';
import {
  type QuotationDocumentPreview,
  buildQuotationDocumentPreview,
} from 'src/domain/accounting/document-preview';
import {
  planItemPush,
  planQuotationExport,
  QUOTATION_EXPORTABLE_STATUSES,
  type ItemPushDecision,
  type OperationSnapshot,
  type QuotationExportDecision,
} from 'src/domain/accounting/outbound-plan';
import {
  buildAccountingOperationId,
  type AccountingOperationKind,
  type AccountingOperationState,
} from 'src/domain/accounting/sync-operation';
import { type ConnectionSettings } from 'src/domain/accounting/adapter-contract';
import { canonicalizeForHash, hashQuotationRevision, parseRevisionMicros, validateRevisionFinancialFacts, type QuotationRevisionSnapshot } from 'src/domain/quotation/revision';
import {
  resolveDestinationVisitorForExport,
  resolveSealedSalesRepresentativeForExport,
} from 'src/domain/accounting/visitor-mapping-config';
import { accepted, refused, type Result } from 'src/domain/shared/result';
import { formatMicrosExact, parseMicrosExact } from 'src/domain/money/micros';

export type OutboundDependencies = {
  execute?: (query: string) => Promise<Record<string, unknown>>;
  now?: () => Date;
};

export type OutboundFlags = {
  outboundEnabled: boolean;
  documentExportEnabled: boolean;
  maxAttempts: number;
  reconciled: boolean;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const readNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const readRows = (
  data: Record<string, unknown>,
  root: string,
): Record<string, unknown>[] => {
  const connection = asRecord(data[root]);
  const edges = connection?.edges;

  if (!Array.isArray(edges)) {
    return [];
  }

  return edges.flatMap((edge) => {
    const node = asRecord(asRecord(edge)?.node);

    return node === null ? [] : [node];
  });
};

export const parseOperations = (
  data: Record<string, unknown>,
): OperationSnapshot[] =>
  readRows(data, 'accountingSyncOperations').flatMap((node) => {
    const id = readString(node.id);
    const kind = readString(node.kind);
    const state = readString(node.state);

    if (id === '' || kind === '' || state === '') {
      return [];
    }

    return [
      {
        id,
        kind: kind as AccountingOperationKind,
        state: state as AccountingOperationState,
        attempts: readNumber(node.attempts) ?? 0,
        internalRevision: readNumber(node.internalRevision),
        externalDocumentId: readString(node.externalDocumentId) || null,
      },
    ];
  });

export const loadOperations = async (
  connectionId: string,
  dependencies: OutboundDependencies = {},
  internalEntityId?: string,
): Promise<OperationSnapshot[]> => {
  const execute = dependencies.execute ?? executeRecordGraphql;
  const operations: OperationSnapshot[] = [];
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let afterCursor: string | null = null;
  for (;;) {
    const data = await execute(buildAccountingOperationsQuery({
      connectionId, afterCursor,
      ...(internalEntityId === undefined || internalEntityId.trim() === '' ? {} : { internalEntityId }),
    }));
    const root = asRecord(data.accountingSyncOperations);
    if (!Array.isArray(root?.edges)) throw new RecordApiError('INVALID_RESPONSE', 'Operation history unavailable');
    const page = parseOperations(data);
    if (page.length !== root.edges.length || new Set(page.map((entry) => entry.id)).size !== page.length ||
        page.some((entry) => ids.has(entry.id))) {
      throw new RecordApiError('INVALID_RESPONSE', 'Operation history has invalid or repeated identities');
    }
    for (const entry of page) { ids.add(entry.id); operations.push(entry); }
    const pageInfo = asRecord(root.pageInfo);
    if (typeof pageInfo?.hasNextPage !== 'boolean') throw new RecordApiError('INVALID_RESPONSE', 'Missing operation pagination metadata');
    if (!pageInfo.hasNextPage) return operations;
    const next = readString(pageInfo.endCursor);
    if (!next || cursors.has(next) || cursors.size >= 1000) {
      throw new RecordApiError('INVALID_RESPONSE', 'Incomplete operation history');
    }
    cursors.add(next);
    afterCursor = next;
  }
};

type ItemLinkRow = {
  linkId: string;
  externalItemId: string | null;
  internalItemId: string | null;
  remoteVersion: string | null;
};

// The one link of this item on this connection, read completely. A connection with
// hundreds of links must not make a linked item look unlinked and be created twice.
const loadItemLink = async (
  connectionId: string,
  internalItemId: string,
  execute: (query: string) => Promise<Record<string, unknown>>,
): Promise<ItemLinkRow | null> => {
  const links = await loadImportedItemLinks(connectionId, { execute }, { itemIds: [internalItemId] });

  if (links.length > 1) {
    throw new RecordApiError('INVALID_RESPONSE', 'The item has more than one accounting link on this connection');
  }

  return links[0] === undefined
    ? null
    : { linkId: links[0].linkId, externalItemId: links[0].externalItemId,
        internalItemId: links[0].internalItemId, remoteVersion: links[0].remoteVersion };
};

export const operationName = ({
  kind,
  internalEntityId,
  revision,
}: {
  kind: AccountingOperationKind;
  internalEntityId: string;
  revision: number | null;
}): string =>
  `${kind} ${internalEntityId}${revision === null ? '' : ` rev ${revision}`}`;

const recordOperation = async (
  {
    id,
    connectionId,
    kind,
    internalEntityId,
    internalRevision,
    state,
    attempts,
    externalDocumentId,
    errorCode,
    correlationId,
    isNew,
    requireExactReceipt = false,
  }: {
    id: string;
    connectionId: string;
    kind: AccountingOperationKind;
    internalEntityId: string;
    internalRevision: number | null;
    state: AccountingOperationState;
    attempts: number;
    externalDocumentId: string | null;
    errorCode: string | null;
    correlationId: string;
    isNew: boolean;
    requireExactReceipt?: boolean;
  },
  execute: (query: string) => Promise<Record<string, unknown>>,
): Promise<void> => {
  const data = {
    name: operationName({ kind, internalEntityId, revision: internalRevision }),
    kind,
    state,
    internalEntityId,
    internalRevision,
    attempts,
    externalDocumentId,
    errorCode,
    correlationId,
    connectionId,
  };

  const mutation = isNew ? 'createAccountingSyncOperation' : 'updateAccountingSyncOperation';
  const result = await execute(isNew
    ? buildCreateAccountingOperationMutation({ ...data, id })
    : buildUpdateAccountingOperationMutation(id, data));
  // A transport success is not a durable claim. Live writes must see the
  // precise identity and state returned by the persistence authority.
  if (requireExactReceipt) {
    const receipt = asRecord(result[mutation]);
    if (receipt === null || receipt.id !== id || receipt.kind !== kind ||
        receipt.internalEntityId !== internalEntityId || receipt.internalRevision !== internalRevision ||
        receipt.state !== state || receipt.attempts !== attempts ||
        receipt.externalDocumentId !== externalDocumentId || receipt.errorCode !== errorCode ||
        receipt.correlationId !== correlationId) {
      throw new RecordApiError('INVALID_RESPONSE', 'Accounting operation persistence receipt differs from the intended claim');
    }
  }
};

// The operation row exists BEFORE the vendor call, so a crash mid-write leaves an IN_FLIGHT
// record rather than no trace at all. A retry that finds a non-terminal row will not send a
// second write blind.
const beginOperation = async ({
  id,
  connectionId,
  kind,
  internalEntityId,
  internalRevision,
  attempts,
  isNew,
  execute,
  requireExactReceipt = false,
}: {
  id: string;
  connectionId: string;
  kind: AccountingOperationKind;
  internalEntityId: string;
  internalRevision: number | null;
  attempts: number;
  isNew: boolean;
  execute: (query: string) => Promise<Record<string, unknown>>;
  requireExactReceipt?: boolean;
}): Promise<Result<true>> => {
  try {
    await recordOperation(
      {
        id,
        connectionId,
        kind,
        internalEntityId,
        internalRevision,
        state: 'IN_FLIGHT',
        attempts,
        externalDocumentId: null,
        errorCode: null,
        correlationId: randomUUID(),
        isNew,
        requireExactReceipt,
      },
      execute,
    );
    return accepted(true);
  } catch (error) {
    if (error instanceof RecordApiError) {
      if (error.code === 'QUERY_ERROR') {
        // A duplicate primary key means another attempt already owns this intended write.
        // Treating that as an ordinary error would hide the mutex that prevents duplicates.
        return refused(
          'DUPLICATE_OPERATION',
          'another attempt already owns this accounting operation',
        );
      }

      // Auth and transport failures are NOT duplicates; reporting them as one would tell a
      // retry to reconcile a write that was never even recorded.
      return refused(
        error.code,
        'the accounting operation could not be recorded',
      );
    }

    return refused('QUERY_ERROR', 'the operation record was not written');
  }
};

const finishOperation = async ({
  id,
  connectionId,
  kind,
  internalEntityId,
  internalRevision,
  state,
  attempts,
  externalDocumentId,
  errorCode,
  execute,
  requireExactReceipt = false,
}: {
  id: string;
  connectionId: string;
  kind: AccountingOperationKind;
  internalEntityId: string;
  internalRevision: number | null;
  state: AccountingOperationState;
  attempts: number;
  externalDocumentId: string | null;
  errorCode: string | null;
  execute: (query: string) => Promise<Record<string, unknown>>;
  requireExactReceipt?: boolean;
}): Promise<void> => {
  await recordOperation(
    {
      id,
      connectionId,
      kind,
      internalEntityId,
      internalRevision,
      state,
      attempts,
      externalDocumentId,
      errorCode,
      correlationId: randomUUID(),
      isNew: false,
      requireExactReceipt,
    },
    execute,
  );
};

export type ItemPushPreview = {
  decision: ItemPushDecision;
  link: ItemLinkRow | null;
};

export const previewItemPush = async (
  {
    connectionId,
    internalItemId,
    changedFields,
    adapter,
    observedRemoteVersion = null,
    flags,
    itemCode = null,
  }: {
    connectionId: string;
    internalItemId: string;
    changedFields: string[];
    adapter: AccountingAdapter;
    settings: ConnectionSettings;
    observedRemoteVersion?: string | null;
    flags: OutboundFlags;
    itemCode?: string | null;
  },
  dependencies: OutboundDependencies = {},
): Promise<Result<ItemPushPreview>> => {
  const execute = dependencies.execute ?? executeRecordGraphql;
  const [link, operations] = await Promise.all([
    loadItemLink(connectionId, internalItemId, execute),
    loadOperations(connectionId, dependencies, internalItemId),
  ]);

  if (adapter.writesEnabled === false) {
    return accepted({ link, decision: { kind: 'BLOCKED', code: 'ASAN_LIVE_WRITE_NOT_APPROVED',
      detail: 'the configured adapter is read-only', operationId: null } });
  }

  const decision = planItemPush({
    connectionId,
    internalItemId,
    changedFields,
    capabilities: adapter.capabilities,
    link:
      link === null
        ? null
        : {
            externalItemId: link.externalItemId,
            remoteVersion: link.remoteVersion,
          },
    observedRemoteVersion,
    existingOperations: operations,
    maxAttempts: flags.maxAttempts,
    // A browser assertion is not vendor reconciliation evidence.
    reconciled: adapter.isLive && !adapter.capabilities.documents.remoteIdempotency ? false : flags.reconciled,
  });

  // An unlinked CRM item may already exist in the vendor (created by hand, or by an
  // earlier attempt whose answer was lost). Creating it again would duplicate it, so
  // the remote catalog is read first and an existing code is routed to linking.
  if (link === null && (decision.kind === 'CREATE' || decision.kind === 'RETRY')) {
    const code = itemCode?.trim() ?? '';

    if (code === '') {
      return accepted({ link, decision: { kind: 'BLOCKED', code: 'REMOTE_READ_REQUIRED',
        detail: 'the CRM item code is required to check the vendor before creating', operationId: decision.operationId } });
    }

    const remote = await adapter.listItems();

    if (!remote.ok) {
      return accepted({ link, decision: { kind: 'BLOCKED', code: 'REMOTE_READ_REQUIRED',
        detail: 'the vendor catalog could not be read; an item is never created blind', operationId: decision.operationId } });
    }

    const existingExternalItemIds = remote.value
      .filter((item) => item.code === code || item.externalItemId === code)
      .map((item) => item.externalItemId);

    if (existingExternalItemIds.length > 0) {
      return accepted({ link, decision: { kind: 'CONFLICT', code: 'REMOTE_ITEM_EXISTS',
        detail: 'the vendor already has an item with this code; link it instead of creating another',
        operationId: decision.operationId, existingExternalItemIds } });
    }
  }

  return accepted({ link, decision });
};

export type ItemPushExecution = {
  operationId: string;
  outcome: 'SUCCEEDED' | 'FAILED_RETRYABLE' | 'FAILED_FINAL' | 'MANUAL_EXPORT_REQUIRED';
  externalItemId: string | null;
  errorCode: string | null;
};

export const executeItemPush = async (
  {
    connectionId,
    internalItemId,
    changedFields,
    adapter,
    settings,
    flags,
    item,
    observedRemoteVersion = null,
  }: {
    connectionId: string;
    internalItemId: string;
    changedFields: string[];
    adapter: AccountingAdapter;
    settings: ConnectionSettings;
    flags: OutboundFlags;
    item: {
      code: string;
      name: string;
      secondaryName: string | null;
      sellPriceMicros: string;
      salesPriceMicros: string[];
    };
    observedRemoteVersion?: string | null;
  },
  dependencies: OutboundDependencies = {},
): Promise<Result<ItemPushExecution>> => {
  // Cutoff for concurrent retire vs send: refuse before any ledger write if the
  // destination was soft-retired after the caller resolved it as active.
  const active = await requireActiveAccountingConnection(connectionId, {
    execute: dependencies.execute,
  });

  if (!active.ok) {
    return active;
  }

  if (adapter.writesEnabled === false) {
    return refused('ASAN_LIVE_WRITE_NOT_APPROVED', 'the configured adapter is read-only');
  }

  if (!flags.outboundEnabled) {
    return refused(
      'OUTBOUND_DISABLED',
      'outbound accounting writes are disabled for this workspace',
    );
  }

  const preview = await previewItemPush(
    {
      connectionId,
      internalItemId,
      changedFields,
      adapter,
      settings,
      observedRemoteVersion,
      flags,
      itemCode: item.code,
    },
    dependencies,
  );

  if (!preview.ok) {
    return preview;
  }

  const { decision } = preview.value;

  if (decision.kind === 'BLOCKED' || decision.kind === 'CONFLICT') {
    return refused(decision.code, decision.detail);
  }

  if (decision.kind === 'ALREADY_SUCCEEDED') {
    return refused('ALREADY_SUCCEEDED', 'this write already succeeded');
  }

  if (decision.kind === 'IN_PROGRESS') {
    return refused('OPERATION_IN_PROGRESS', 'the write is already in flight');
  }

  const operationKind =
    decision.kind === 'CREATE' ? 'CATALOG_ITEM_CREATE' : 'CATALOG_ITEM_UPDATE';
  const attempts =
    (await loadOperations(connectionId, dependencies, internalItemId)).find(
      (operation) => operation.id === decision.operationId,
    )?.attempts ?? 0;

  const started = await beginOperation({
    id: decision.operationId,
    connectionId,
    kind: operationKind,
    internalEntityId: internalItemId,
    internalRevision: null,
    attempts: attempts + 1,
    isNew: decision.kind !== 'RETRY',
    requireExactReceipt: adapter.isLive,
    execute: dependencies.execute ?? executeRecordGraphql,
  });

  if (!started.ok) {
    return started;
  }

  // An unreadable amount must never become 0: that would publish a free product as a real
  // price. The operation is closed as FAILED_FINAL so a retry cannot silently price it later.
  const parsedSellPrice = parseMicrosExact(item.sellPriceMicros);
  const parsedSalesPrices = item.salesPriceMicros.map((text) =>
    parseMicrosExact(text),
  );
  const unreadableAmount = !parsedSellPrice.ok
    ? parsedSellPrice
    : parsedSalesPrices.find((result) => !result.ok);

  if (unreadableAmount !== undefined) {
    await finishOperation({
      id: decision.operationId,
      connectionId,
      kind: operationKind,
      internalEntityId: internalItemId,
      internalRevision: null,
      state: 'FAILED_FINAL',
      attempts: attempts + 1,
      externalDocumentId: null,
      errorCode: !unreadableAmount.ok ? unreadableAmount.refusal.code : null,
      requireExactReceipt: adapter.isLive,
      execute: dependencies.execute ?? executeRecordGraphql,
    });

    return unreadableAmount;
  }

  const price = crmMicrosToAsanUnits(
    parsedSellPrice.ok ? parsedSellPrice.value : 0n,
    settings.moneyUnit,
  );
  const salesPrices = parsedSalesPrices.map((result) =>
    crmMicrosToAsanUnits(result.ok ? result.value : 0n, settings.moneyUnit),
  );

  const conversionFailure =
    price.ok === false
      ? price
      : salesPrices.find((result) => !result.ok);

  if (conversionFailure !== undefined) {
    await finishOperation({
      id: decision.operationId,
      connectionId,
      kind: operationKind,
      internalEntityId: internalItemId,
      internalRevision: null,
      state: 'FAILED_FINAL',
      attempts: attempts + 1,
      externalDocumentId: null,
      errorCode: !conversionFailure.ok ? conversionFailure.refusal.code : null,
      requireExactReceipt: adapter.isLive,
      execute: dependencies.execute ?? executeRecordGraphql,
    });

    return conversionFailure;
  }

  const payload = {
    externalItemId: preview.value.link?.externalItemId ?? item.code,
    code: item.code,
    name: item.name,
    secondaryName: item.secondaryName,
    sellPriceUnits: price.ok ? price.value : 0,
    salesPriceUnits: salesPrices.flatMap((result) =>
      result.ok ? [result.value] : [],
    ),
  };

  const vendorResult =
    decision.kind === 'CREATE'
      ? await adapter.createItem(payload)
      : await adapter.updateItemPrices(payload);

  const execute = dependencies.execute ?? executeRecordGraphql;

  if (!vendorResult.ok) {
    // A lost answer may follow a committed write, so it is never retried blind,
    // whether the destination is live or a fixture standing in for one.
    const outcomeUnknown = ['TIMEOUT', 'TRANSPORT_ERROR', 'INVALID_RESPONSE'].includes(vendorResult.refusal.code);
    const state: AccountingOperationState =
      outcomeUnknown || (adapter.isLive && !adapter.capabilities.documents.remoteIdempotency)
        ? 'MANUAL_EXPORT_REQUIRED'
        : attempts + 1 >= flags.maxAttempts ? 'FAILED_FINAL' : 'FAILED_RETRYABLE';

    await finishOperation({
      id: decision.operationId,
      connectionId,
      kind: operationKind,
      internalEntityId: internalItemId,
      internalRevision: null,
      state,
      attempts: attempts + 1,
      externalDocumentId: null,
      errorCode: vendorResult.refusal.code,
      requireExactReceipt: adapter.isLive,
      execute,
    });

    return outcomeUnknown
      ? refused('RECONCILIATION_REQUIRED', 'the vendor outcome is unknown; confirm it in the vendor before any retry')
      : vendorResult;
  }

  const existingLink = await loadItemLink(connectionId, internalItemId, execute);
  const syncedAt = (dependencies.now ?? (() => new Date()))().toISOString();
  const externalItemId = vendorResult.value.externalItemId || null;

  if (existingLink !== null) {
    await execute(
      buildUpdateAccountingItemLinkMutation(existingLink.linkId, {
        remoteVersion: vendorResult.value.remoteVersion,
        lastSyncedAt: syncedAt,
        syncStatus: 'LINKED',
      }),
    );
  } else if (decision.kind === 'CREATE' && externalItemId) {
    // CREATE must persist the local accounting link; updates alone leave
    // SUCCEEDED operations without a nonempty link identity for readback.
    const created = await execute(
      buildCreateAccountingItemLinkMutation({
        id: randomUUID(),
        name: `${item.name} @ ${connectionId.slice(0, 8)}`,
        externalItemId,
        externalCode: item.code,
        itemId: internalItemId,
        connectionId,
        remoteVersion: vendorResult.value.remoteVersion,
        lastSyncedAt: syncedAt,
        syncStatus: 'LINKED',
      }),
    );
    const createdNode = created.createAccountingItemLink as
      | { id?: string }
      | undefined;
    const createdId =
      typeof createdNode?.id === 'string' && createdNode.id.trim() !== ''
        ? createdNode.id
        : null;
    if (!createdId) {
      // The vendor item exists now; a retry would create a second one.
      await finishOperation({
        id: decision.operationId,
        connectionId,
        kind: operationKind,
        internalEntityId: internalItemId,
        internalRevision: null,
        state: 'MANUAL_EXPORT_REQUIRED',
        attempts: attempts + 1,
        externalDocumentId: externalItemId,
        errorCode: 'LOCAL_LINK_NOT_CONFIRMED',
        requireExactReceipt: adapter.isLive,
        execute,
      });
      return refused('RECONCILIATION_REQUIRED', 'the vendor item was created but its local link was not confirmed; do not replay');
    }
  }

  await finishOperation({
    id: decision.operationId,
    connectionId,
    kind: operationKind,
    internalEntityId: internalItemId,
    internalRevision: null,
    state: 'SUCCEEDED',
    attempts: attempts + 1,
    externalDocumentId: externalItemId,
    errorCode: null,
    requireExactReceipt: adapter.isLive,
    execute,
  });

  return accepted({
    operationId: decision.operationId,
    outcome: 'SUCCEEDED',
    externalItemId,
    errorCode: null,
  });
};

type QuotationContext = {
  quotation: {
    id: string;
    name: string;
    status: string;
    version: number;
    currencyCode: string;
    sellerWorkspaceMemberId: string | null;
    personId: string | null;
    companyId: string | null;
  };
  lineItemIds: { lineId: string; itemId: string | null }[];
  revision: {
    version: number;
    snapshot: QuotationRevisionSnapshot;
    snapshotHash: string;
  } | null;
};

const parseSnapshot = (value: unknown): QuotationRevisionSnapshot | null => {
  const record = typeof value === 'string' ? safeJson(value) : asRecord(value);

  if (record === null) {
    return null;
  }

  const snapshot = record as unknown as QuotationRevisionSnapshot;

  return typeof snapshot.quotationId === 'string' &&
    Array.isArray(snapshot.lines) &&
    asRecord(snapshot.totals) !== null
    ? snapshot
    : null;
};

const safeJson = (text: string): Record<string, unknown> | null => {
  try {
    return asRecord(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
};

const completePage = (data: Record<string, unknown>, rootName: string) => {
  const root = asRecord(data[rootName]);
  const info = asRecord(root?.pageInfo);
  const rows = readRows(data, rootName);
  if (!Array.isArray(root?.edges) || root.edges.length !== rows.length ||
      typeof info?.hasNextPage !== 'boolean') {
    throw new RecordApiError('INVALID_RESPONSE', 'Incomplete ' + rootName + ' response');
  }
  return { rows, hasNextPage: info.hasNextPage, cursor: readString(info.endCursor) };
};

const loadQuotationContext = async (
  quotationId: string,
  execute: (query: string) => Promise<Record<string, unknown>>,
): Promise<Result<QuotationContext>> => {
  const data = await execute(buildExportHeaderAndLinesQuery(quotationId));
  const quotation = asRecord(data.quotation);
  if (!quotation || readString(quotation.id) !== quotationId) {
    return refused('QUOTATION_NOT_FOUND', 'quotation not found');
  }
  const header: QuotationContext['quotation'] = {
    id: quotationId, name: readString(quotation.name), status: readString(quotation.status),
    version: readNumber(quotation.version) ?? 0, currencyCode: readString(quotation.currencyCode),
    sellerWorkspaceMemberId: readString(quotation.sellerWorkspaceMemberId) || null,
    personId: readString(asRecord(quotation.person)?.id) || null,
    companyId: readString(asRecord(quotation.company)?.id) || null,
  };
  if (!QUOTATION_EXPORTABLE_STATUSES.has(header.status)) {
    return accepted({ quotation: header, lineItemIds: [], revision: null });
  }
  const first = completePage(data, 'quotationLines');
  const rows = [...first.rows];
  let page = first;
  const cursors = new Set<string>();
  while (page.hasNextPage) {
    if (!page.cursor || cursors.has(page.cursor) || rows.length >= 2000 || cursors.size >= 20) {
      return refused('INVALID_RESPONSE', 'quotation line retrieval incomplete or above supported limit');
    }
    cursors.add(page.cursor);
    const next = await execute(buildExportHeaderAndLinesQuery(quotationId, page.cursor));
    const nextHeader = asRecord(next.quotation);
    if (readString(nextHeader?.id) !== quotationId || readNumber(nextHeader?.version) !== header.version) {
      return refused('REVISION_MISMATCH', 'quotation changed while reading lines');
    }
    page = completePage(next, 'quotationLines');
    rows.push(...page.rows);
  }
  const lineItemIds = rows.map((node) => ({
    lineId: readString(node.id), itemId: readString(asRecord(node.item)?.id) || null,
  }));
  if (lineItemIds.length > 2000 || lineItemIds.some(line => !line.lineId) ||
      new Set(lineItemIds.map(line => line.lineId)).size !== lineItemIds.length) {
    return refused('INVALID_RESPONSE', 'quotation lines have invalid or repeated identities');
  }
  const revisionData = await execute(buildExportIssuedRevisionQuery(quotationId));
  const revisions = completePage(revisionData, 'quotationRevisions');
  if (revisions.hasNextPage || revisions.rows.length > 1) {
    return refused('REVISION_MISMATCH', 'multiple issued revisions are not exportable');
  }
  const node = revisions.rows[0];
  if (!node) return accepted({ quotation: header, lineItemIds, revision: null });
  const snapshot = parseSnapshot(node.snapshotJson);
  const revisionNumber = readNumber(node.version);
  const snapshotHash = readString(node.snapshotHash);
  if (!snapshot || !snapshotHash || hashQuotationRevision(snapshot) !== snapshotHash) {
    return refused('REVISION_IMMUTABLE', 'issued revision hash is missing or mismatched');
  }
  const customerId = header.companyId ?? header.personId;
  if (!Number.isSafeInteger(revisionNumber) || revisionNumber === null || revisionNumber < 1 ||
      !Number.isSafeInteger(snapshot.version) || snapshot.version < 1 ||
      snapshot.quotationId !== quotationId || snapshot.currencyCode !== header.currencyCode ||
      !customerId || (!!header.companyId === !!header.personId) || snapshot.customerRef !== customerId ||
      (snapshot.sellerSnapshot?.workspaceMemberId !== undefined &&
        header.sellerWorkspaceMemberId !== null &&
        snapshot.sellerSnapshot.workspaceMemberId.toLowerCase() !== header.sellerWorkspaceMemberId.toLowerCase()) ||
      (snapshot.schemaVersion === 2 && (snapshot.revisionNumber !== revisionNumber ||
        snapshot.version > header.version || snapshot.customerSnapshot?.id !== customerId ||
        snapshot.customerSnapshot?.kind !== (header.companyId ? 'COMPANY' : 'PERSON'))) ||
      (snapshot.schemaVersion === undefined && snapshot.version > header.version + 1)) {
    return refused('REVISION_MISMATCH', 'issued revision, quotation or customer identity differs');
  }
  const amounts = validateRevisionFinancialFacts(snapshot);
  if (!amounts.ok) return amounts;
  const current = new Map(lineItemIds.map(line => [line.lineId, line.itemId]));
  if (snapshot.lines.length !== lineItemIds.length || snapshot.lines.some(line =>
      !current.has(line.lineId) || (snapshot.schemaVersion === 2 && (line.itemId === undefined || current.get(line.lineId) !== line.itemId)))) {
    return refused('REVISION_MISMATCH', 'issued line identity differs from current quotation');
  }
  return accepted({ quotation: header, lineItemIds,
    revision: { version: revisionNumber, snapshot, snapshotHash } });
};

type ExportBinding = { id: string; internalId: string; externalId: string; syncStatus: string; remoteVersion: string; partyType: string; observationJson: string | null; observationVersion: string | null };

const loadExportBindings = async (
  connectionId: string, kind: 'item' | 'party', ids: string[],
  byExternal: boolean, execute: (query: string) => Promise<Record<string, unknown>>,
): Promise<ExportBinding[]> => {
  const requested = [...new Set(ids)];
  const results: ExportBinding[] = [];
  const seen = new Set<string>();
  for (let offset = 0; offset < requested.length; offset += 100) {
    const batch = requested.slice(offset, offset + 100);
    let after: string | null = null;
    const cursors = new Set<string>();
    for (;;) {
      const data = await execute(buildExportLinksQuery({ connectionId, kind, ids: batch, byExternal, after }));
      const page = completePage(data, kind === 'item' ? 'accountingItemLinks' : 'accountingPartyLinks');
      for (const node of page.rows) {
        const row: ExportBinding = {
          id: readString(node.id), syncStatus: readString(node.syncStatus), remoteVersion: readString(node.remoteVersion),
          internalId: kind === 'item' ? readString(asRecord(node.item)?.id) : readString(node.internalPartyId),
          externalId: readString(kind === 'item' ? node.externalItemId : node.externalPartyId),
          partyType: kind === 'party' ? readString(node.partyType) : '',
          observationJson: kind === 'item' ? readString(node.observationJson) || null : null,
          observationVersion: kind === 'item' ? readString(node.observationVersion) || null : null,
        };
        if (!row.id || seen.has(row.id) || readString(asRecord(node.connection)?.id) !== connectionId ||
            !batch.includes(byExternal ? row.externalId : row.internalId)) {
          throw new RecordApiError('INVALID_RESPONSE', 'Accounting binding response differs from requested identity');
        }
        seen.add(row.id); results.push(row);
      }
      if (!page.hasNextPage) break;
      if (!page.cursor || cursors.has(page.cursor) || cursors.size >= 20) {
        throw new RecordApiError('INVALID_RESPONSE', 'Incomplete accounting binding history');
      }
      cursors.add(page.cursor); after = page.cursor;
    }
  }
  return results;
};

const selectExportBindings = async (
  connectionId: string, context: QuotationContext,
  execute: (query: string) => Promise<Record<string, unknown>>,
) => {
  const customerId = context.quotation.companyId ?? context.quotation.personId;
  const kind = context.quotation.companyId ? 'COMPANY' : 'PERSON';
  const itemIds = context.lineItemIds.flatMap(line => line.itemId ? [line.itemId] : []);
  const [items, parties] = await Promise.all([
    loadExportBindings(connectionId, 'item', itemIds, false, execute),
    loadExportBindings(connectionId, 'party', customerId ? [customerId] : [], false, execute),
  ]);
  const valid = (row: ExportBinding) => row.syncStatus === 'LINKED' && !!row.remoteVersion &&
    /^[1-9]\d*$/.test(row.externalId) && BigInt(row.externalId) <= 2147483647n;
  // Reverse check prevents two CRM identities from claiming the same remote record.
  const [reverseItems, reverseParties] = await Promise.all([
    loadExportBindings(connectionId, 'item', items.filter(valid).map(row => row.externalId), true, execute),
    loadExportBindings(connectionId, 'party', parties.filter(valid).map(row => row.externalId), true, execute),
  ]);
  const unique = (rows: ExportBinding[], reverse: ExportBinding[], internalId: string | null) => {
    const matches = rows.filter(row => row.internalId === internalId);
    if (matches.length !== 1 || !valid(matches[0])) return null;
    const row = matches[0];
    const back = reverse.filter(other => other.externalId === row.externalId);
    return back.length === 1 && back[0].id === row.id &&
      back[0].internalId === row.internalId && back[0].syncStatus === row.syncStatus &&
      back[0].remoteVersion === row.remoteVersion && back[0].partyType === row.partyType &&
      back[0].observationJson === row.observationJson && back[0].observationVersion === row.observationVersion ? row : null;
  };
  const candidate = unique(parties, reverseParties, customerId);
  const party = candidate?.partyType === kind ? candidate : null;
  const lineBindings = context.lineItemIds.map(line => ({
    lineId: line.lineId, binding: unique(items, reverseItems, line.itemId),
  }));
  return { party, lineBindings };
};

// A CRM accounting code is not an Asan ProductUnitID. The imported, explicitly
// confirmed primary-unit mapping must agree with the sealed line AND current
// vendor product. FactorDetails has no UnitID; do not attempt secondary units.
export const verifyAsanPrimaryUnit = (
  line: { unitRecordId?: string | null; unitCode?: string; unitAccountingCode?: string },
  binding: { externalId: string; observationJson: string | null; observationVersion: string | null; remoteVersion: string },
  remote: { externalItemId: string; isActive: boolean; remoteVersion: string; observation?: { unitId?: string; unitName?: string } },
): boolean => {
  const observed = binding.observationJson ? safeJson(binding.observationJson) : null;
  return !!line.unitRecordId && !!line.unitCode?.trim() && !!line.unitAccountingCode?.trim() &&
    binding.observationVersion === '1' && observed?.version === '1' &&
    observed.externalItemId === binding.externalId && observed.crmUnitRecordId === line.unitRecordId &&
    typeof observed.vendorUnitId === 'string' && /^[1-9]\d*$/.test(observed.vendorUnitId) &&
    typeof observed.vendorUnitName === 'string' && observed.vendorUnitName.trim() !== '' &&
    remote.externalItemId === binding.externalId && remote.isActive === true &&
    remote.remoteVersion === binding.remoteVersion && remote.observation?.unitId === observed.vendorUnitId &&
    remote.observation?.unitName === observed.vendorUnitName;
};

const checkAsanPrimaryUnits = async (
  adapter: AccountingAdapter, sealed: QuotationRevisionSnapshot,
  bindings: { lineId: string; binding: ExportBinding | null }[],
): Promise<boolean> => {
  if (!adapter.readItem) return false;
  const byLine = new Map(bindings.map(entry => [entry.lineId, entry.binding]));
  // Do not launch unbounded remote parallel requests.
  const observed = new Map<string, Awaited<ReturnType<NonNullable<AccountingAdapter['readItem']>>>>();
  for (const line of sealed.lines) {
    const binding = byLine.get(line.lineId);
    if (!binding) return false;
    let remote = observed.get(binding.externalId);
    if (!remote) {
      remote = await adapter.readItem(binding.externalId);
      observed.set(binding.externalId, remote);
    }
    if (!remote.ok || !verifyAsanPrimaryUnit(line, binding, remote.value)) return false;
  }
  return sealed.lines.length > 0;
};

export type QuotationExportPreview = {
  decision: QuotationExportDecision;
  quotationStatus: string;
  revisionVersion: number | null;
  lineItemIds: { lineId: string; itemId: string | null }[];
  documentPreview: QuotationDocumentPreview;
  // Internal claim inputs, removed from public preview at the route boundary.
  claim: { fingerprint: string; snapshot: string; payload: AsanFactorViewModel } | null;
};

export type DestinationBindingContext = {
  adapterVersion: string | null;
  datasetBindingId: string | null;
  rawVisitorMappings: unknown;
};

export const previewQuotationExport = async (
  {
    connectionId,
    quotationId,
    adapter,
    settings,
    flags,
    destinationBinding,
  }: {
    connectionId: string;
    quotationId: string;
    adapter: AccountingAdapter;
    settings: ConnectionSettings;
    flags: OutboundFlags;
    destinationBinding?: DestinationBindingContext;
  },
  dependencies: OutboundDependencies = {},
): Promise<Result<QuotationExportPreview>> => {
  const execute = dependencies.execute ?? executeRecordGraphql;
  const context = await loadQuotationContext(quotationId, execute);

  if (!context.ok) {
    return context;
  }

  const [bindings, operations] = await Promise.all([
    context.value.revision === null ? Promise.resolve({ party: null, lineBindings: [] }) :
      selectExportBindings(connectionId, context.value, execute),
    loadOperations(connectionId, dependencies, quotationId),
  ]);
  const customerExternalId = bindings.party?.externalId ?? null;
  const lineLinks = bindings.lineBindings.map(line => ({
    lineId: line.lineId, externalItemId: line.binding?.externalId ?? null,
  }));

  let decision = planQuotationExport({
    connectionId,
    quotation: context.value.quotation,
    revision: context.value.revision,
    customerExternalId,
    lineLinks,
    capabilities: adapter.capabilities,
    settings,
    outboundEnabled: flags.outboundEnabled && adapter.writesEnabled !== false,
    documentExportEnabled: flags.documentExportEnabled && adapter.writesEnabled !== false,
    existingOperations: operations,
    maxAttempts: flags.maxAttempts,
    // A browser assertion is not vendor reconciliation evidence.
      reconciled: adapter.isLive && !adapter.capabilities.documents.remoteIdempotency ? false : flags.reconciled,
  });

  const sealedRepresentative =
    context.value.revision?.snapshot.salesRepresentativeSnapshot;
  const sealedSellerMemberId =
    sealedRepresentative !== undefined
      ? null
      : (context.value.revision?.snapshot.sellerSnapshot?.workspaceMemberId ??
        context.value.quotation.sellerWorkspaceMemberId ??
        null);
  const sellerResolution =
    sealedRepresentative !== undefined
      ? resolveSealedSalesRepresentativeForExport({
          sealed: sealedRepresentative,
          connectionId,
        })
      : resolveDestinationVisitorForExport({
          sellerWorkspaceMemberId: sealedSellerMemberId,
          connectionId,
          adapterVersion:
            destinationBinding !== undefined
              ? destinationBinding.adapterVersion
              : adapter.contractVersion,
          datasetBindingId: destinationBinding?.datasetBindingId ?? null,
          rawVisitorMappings: destinationBinding?.rawVisitorMappings ?? null,
        });
  const sellerRequired =
    sealedRepresentative !== undefined || sealedSellerMemberId !== null;

  const documentPreview = buildQuotationDocumentPreview({
    revision: context.value.revision?.snapshot ?? null,
    quotationStatus: context.value.quotation.status,
    quotationName: context.value.revision?.snapshot.documentTitle ?? context.value.quotation.name,
    asanWire: adapter.id === 'asan',
    ...(context.value.revision && (adapter.id === 'asan' || adapter.id === 'mock') ? {
      descriptionOverride: (context.value.revision.snapshot.documentTitle || context.value.revision.snapshot.quotationNumber) +
        ' [CRM:' + buildAccountingOperationId({ connectionId, kind: 'QUOTATION_REVISION_PUSH',
          internalEntityId: quotationId, internalRevision: context.value.revision.version }) + ']',
    } : {}),
    settings,
    capabilities: adapter.capabilities,
    flags: {
      outboundEnabled: flags.outboundEnabled && adapter.writesEnabled !== false,
      documentExportEnabled: flags.documentExportEnabled && adapter.writesEnabled !== false,
    },
    customerExternalId,
    lineLinks,
    sellerMapping:
      sellerRequired
        ? sellerResolution.ok
          ? {
              required: true,
              ok: true,
              visitorId: sellerResolution.visitorId,
            }
          : {
              required: true,
              ok: false,
              visitorId: null,
              errorCode: sellerResolution.code,
              errorDetail: sellerResolution.detail,
            }
        : {
            required: false,
            ok: true,
            visitorId: null,
          },
  });

  const sealed = context.value.revision;
  if ((decision.kind === 'READY' || decision.kind === 'RETRY') && adapter.isLive && sealed?.snapshot.schemaVersion !== 2) {
    decision = { kind: 'BLOCKED', code: 'REVISION_MISMATCH', detail: 'historical seal has no complete item/customer identity; reissue before live export', operationId: decision.operationId };
  }
  if ((decision.kind === 'READY' || decision.kind === 'RETRY') && adapter.isLive &&
      sealed?.snapshot.lines.some(line => !line.unitRecordId || !line.unitCode?.trim() || !line.unitAccountingCode?.trim())) {
    decision = { kind: 'BLOCKED', code: 'UNIT_MAPPING_REQUIRED', detail: 'live export requires an issued unit reference and nonempty accounting code; do not guess legacy units', operationId: decision.operationId };
  }
  // Perform the same compatibility check at preview and after the claim. An
  // unavailable/changed base unit must never be treated as ready.
  if (adapter.id === 'asan' && sealed && (decision.kind === 'READY' || decision.kind === 'RETRY' || decision.kind === 'IN_PROGRESS')) {
    let verified = false;
    try { verified = await checkAsanPrimaryUnits(adapter, sealed.snapshot, bindings.lineBindings); } catch { /* fail closed */ }
    if (!verified) {
      decision = { kind: 'BLOCKED', code: 'UNIT_MAPPING_REQUIRED', detail: 'primary unit mapping or current vendor product version is unverified; reconcile the product before dispatch', operationId: decision.operationId };
    }
  }
  if ((decision.kind === 'READY' || decision.kind === 'RETRY') && documentPreview.document === null) {
    decision = { kind: 'BLOCKED', code: documentPreview.documentError?.code ?? 'INVALID_INPUT',
      detail: documentPreview.documentError?.detail ?? 'no exact vendor payload', operationId: decision.operationId };
  }
  const payload = documentPreview.document;
  const snapshot = sealed && payload ? canonicalizeForHash({
    schemaVersion: 1, connectionId, adapterId: adapter.id, adapterVersion: adapter.contractVersion,
    baseUrl: settings.baseUrl, remoteUserId: settings.remoteUserId, moneyUnit: settings.moneyUnit,
    ...(adapter.readAccessScope ? { readAccessScope: adapter.readAccessScope } : {}),
    ...(sellerResolution.ok && sellerResolution.workspaceMemberId !== null
      ? {
          sellerVisitorMapping: {
            workspaceMemberId: sellerResolution.workspaceMemberId,
            visitorId: sellerResolution.visitorId,
          },
        }
      : {}),
    ...(sellerResolution.ok && sealedRepresentative !== undefined
      ? {
          salesRepresentative: {
            id: sealedRepresentative.id,
            visitorId: sellerResolution.visitorId,
          },
        }
      : {}),
    revisionNumber: sealed.version, revisionHash: sealed.snapshotHash,
    party: bindings.party, lineBindings: bindings.lineBindings, payload,
  }) : null;
  const claim = snapshot && payload ? {
    snapshot, payload, fingerprint: createHash('sha256').update(snapshot, 'utf8').digest('hex'),
  } : null;

  return accepted({
    decision,
    quotationStatus: context.value.quotation.status,
    revisionVersion: context.value.revision?.version ?? null,
    lineItemIds: context.value.lineItemIds,
    documentPreview,
    claim,
  });
};

type QuotationClaimIdentity = { id: string; connectionId: string; quotationId: string; revisionNumber: number; fingerprint: string; snapshot: string };

const verifyClaimReceipt = (node: unknown, claim: QuotationClaimIdentity, state: AccountingOperationState,
  externalDocumentId: string | null, errorCode: string | null): boolean => {
  const row = asRecord(node);
  // The record API returns an unset text field as '' rather than null.
  const nullableText = (value: unknown) => (value === '' ? null : value);
  return !!row && row.id === claim.id && row.kind === 'QUOTATION_REVISION_PUSH' &&
    row.internalEntityId === claim.quotationId && row.internalRevision === claim.revisionNumber &&
    row.state === state && row.attempts === 1 && nullableText(row.externalDocumentId) === externalDocumentId &&
    nullableText(row.errorCode) === errorCode && row.correlationId === claim.id &&
    row.payloadFingerprint === claim.fingerprint && row.payloadSnapshot === claim.snapshot &&
    asRecord(row.connection)?.id === claim.connectionId;
};

export const executeQuotationExport = async (
  {
    connectionId,
    quotationId,
    adapter,
    settings,
    flags,
    expectedFingerprint,
  }: {
    connectionId: string;
    quotationId: string;
    adapter: AccountingAdapter;
    settings: ConnectionSettings;
    flags: OutboundFlags;
    // The opaque fingerprint of the preview the operator reviewed.
    expectedFingerprint: string;
  },
  dependencies: OutboundDependencies = {},
): Promise<
  Result<{
    operationId: string;
    externalDocumentId: string;
    documentNumber: string;
  }>
> => {
  if (!/^[0-9a-f]{64}$/.test(expectedFingerprint)) {
    return refused('QUOTATION_EXPORT_PREVIEW_STALE', 'no reviewed document preview; nothing was claimed');
  }
  const active = await requireActiveAccountingConnection(connectionId, {
    execute: dependencies.execute,
  });

  if (!active.ok) {
    return active;
  }

  if (adapter.writesEnabled === false) {
    return refused('ASAN_LIVE_WRITE_NOT_APPROVED', 'the configured adapter is read-only');
  }

  const activeBinding: DestinationBindingContext = {
    adapterVersion: active.value.adapterVersion,
    datasetBindingId: active.value.datasetBindingId ?? null,
    rawVisitorMappings: active.value.rawVisitorMappings ?? null,
  };

  const preview = await previewQuotationExport(
    { connectionId, quotationId, adapter, settings, flags, destinationBinding: activeBinding },
    dependencies,
  );

  if (!preview.ok) {
    return preview;
  }

  const { decision } = preview.value;

  if (decision.kind === 'BLOCKED') {
    return refused(decision.code, decision.detail);
  }

  if (decision.kind === 'ALREADY_EXPORTED') {
    return refused('ALREADY_SUCCEEDED', 'this revision already has a document');
  }

  if (decision.kind === 'IN_PROGRESS') {
    return refused('OPERATION_IN_PROGRESS', 'the document is already in flight');
  }

  // There is no documented Asan idempotency, and a generic update is not a
  // compare-and-swap claim. Never replay an uncertain document on a browser assertion.
  if (decision.kind === 'RETRY') return refused('RECONCILIATION_REQUIRED', 'a previous attempt requires authorized reconciliation; no automatic replay');
  const execute = dependencies.execute ?? executeRecordGraphql;
  const initial = preview.value.claim;
  const revisionNumber = preview.value.revisionVersion;
  if (initial === null || revisionNumber === null) return refused('REVISION_MISMATCH', 'no verified payload to claim');
  // The operator approved one exact payload; anything else must be reviewed again.
  if (initial.fingerprint !== expectedFingerprint) {
    return refused('QUOTATION_EXPORT_PREVIEW_STALE', 'document differs from the reviewed preview; nothing was claimed');
  }
  const fresh = await previewQuotationExport({ connectionId, quotationId, adapter, settings, flags, destinationBinding: activeBinding }, dependencies);
  if (!fresh.ok) return fresh;
  if (fresh.value.decision.kind !== 'READY' || fresh.value.decision.operationId !== decision.operationId ||
      fresh.value.revisionVersion !== revisionNumber || fresh.value.claim?.fingerprint !== initial.fingerprint) {
    return refused('REVISION_MISMATCH', 'document or destination binding changed before claim');
  }
  const claim: QuotationClaimIdentity = {
    id: decision.operationId, connectionId, quotationId, revisionNumber, fingerprint: initial.fingerprint, snapshot: initial.snapshot,
  };
  // The deterministic primary key gives a single insert winner. There is NO
  // second write path and no update-in-place retry for an uncertain request.
  try {
    const created = await execute(buildQuotationClaimMutation({
      id: claim.id, connectionId, name: operationName({ kind: 'QUOTATION_REVISION_PUSH', internalEntityId: quotationId, revision: revisionNumber }),
      kind: 'QUOTATION_REVISION_PUSH', internalEntityId: quotationId, internalRevision: revisionNumber,
      state: 'IN_FLIGHT', attempts: 1, correlationId: claim.id, externalDocumentId: null, errorCode: null,
      payloadFingerprint: initial.fingerprint, payloadSnapshot: initial.snapshot,
    }));
    if (!verifyClaimReceipt(created.createAccountingSyncOperation, claim, 'IN_FLIGHT', null, null)) {
      return refused('RECONCILIATION_REQUIRED', 'claim persistence not confirmed; no vendor call made');
    }
  } catch {
    return refused('RECONCILIATION_REQUIRED', 'operation claim not confirmed; do not replay');
  }
  const finish = async (state: AccountingOperationState, externalDocumentId: string | null, errorCode: string | null) => {
    const result = await execute(buildQuotationFinishMutation(claim, { state, externalDocumentId, errorCode }));
    const updated = result.updateAccountingSyncOperations;
    if (!Array.isArray(updated) || updated.length !== 1 || !verifyClaimReceipt(updated[0], claim, state, externalDocumentId, errorCode)) {
      throw new RecordApiError('INVALID_RESPONSE', 'Accounting document outcome persistence not confirmed');
    }
  };
  // Re-read the claimed revision, links and operation ledger after the insert.
  // A claim alone does not authorize dispatch if the document or destination moved.
  // This is a fail-closed source guard, not an atomic connection/dispatch lock.
  try {
    const persistedClaim = await execute(buildQuotationClaimReadQuery(claim.id, connectionId));
    const root = asRecord(persistedClaim.accountingSyncOperations);
    const rows = readRows(persistedClaim, 'accountingSyncOperations');
    if (!Array.isArray(root?.edges) || root.edges.length !== 1 || rows.length !== 1 ||
        asRecord(root.pageInfo)?.hasNextPage !== false ||
        !verifyClaimReceipt(rows[0], claim, 'IN_FLIGHT', null, null)) {
      return refused('RECONCILIATION_REQUIRED', 'exact persisted claim no longer confirmed; no vendor call made');
    }
    const cutoff = await requireActiveAccountingConnection(connectionId, { execute });
    if (!cutoff.ok) {
      await finish('CANCELLED', null, cutoff.refusal.code);
      return cutoff;
    }
    const cutoffBinding: DestinationBindingContext = {
      adapterVersion: cutoff.value.adapterVersion,
      datasetBindingId: cutoff.value.datasetBindingId ?? null,
      rawVisitorMappings: cutoff.value.rawVisitorMappings ?? null,
    };
    const claimedPreview = await previewQuotationExport({ connectionId, quotationId, adapter, settings, flags, destinationBinding: cutoffBinding }, dependencies);
    if (!claimedPreview.ok || claimedPreview.value.decision.kind !== 'IN_PROGRESS' ||
        claimedPreview.value.decision.operationId !== claim.id) {
      // Never overwrite a ledger that no longer reports our in-flight claim.
      return refused('RECONCILIATION_REQUIRED', 'in-flight claim no longer confirmed; no vendor call made');
    }
    if (claimedPreview.value.revisionVersion !== revisionNumber ||
        claimedPreview.value.claim?.fingerprint !== claim.fingerprint ||
        !claimedPreview.value.documentPreview.checks.every(check => check.ok || check.code === 'TAX_CODE_VERIFIED')) {
      await finish('CANCELLED', null, 'REVISION_MISMATCH');
      return refused('REVISION_MISMATCH', 'document or binding changed after persistence; no vendor call made');
    }
    if (cutoff.value.adapterId !== active.value.adapterId ||
        cutoff.value.adapterVersion !== active.value.adapterVersion ||
        canonicalizeForHash(cutoff.value.settings) !== canonicalizeForHash(active.value.settings) ||
        canonicalizeForHash(cutoff.value.rawVisitorMappings ?? null) !== canonicalizeForHash(active.value.rawVisitorMappings ?? null)) {
      await finish('CANCELLED', null, 'CONNECTION_CHANGED');
      return refused('RECONCILIATION_REQUIRED', 'destination settings changed after claim; no vendor call made');
    }
  } catch {
    return refused('RECONCILIATION_REQUIRED', 'pre-dispatch authority could not be confirmed; no vendor call made');
  }

  const operationId = claim.id;
  let vendorResult: Awaited<ReturnType<AccountingAdapter['registerProforma']>>;
  try {
    vendorResult = await adapter.registerProforma({
      payload: initial.payload,
      description: initial.payload.Description,
    });
  } catch {
    // A thrown transport error may occur after the remote write. Never replay.
    try { await finish('MANUAL_EXPORT_REQUIRED', null, 'ASAN_DOCUMENT_READBACK_REQUIRED'); } catch { /* retain durable IN_FLIGHT claim */ }
    return refused('RECONCILIATION_REQUIRED', 'document registration outcome is unknown; do not replay');
  }

  try {
    if (!vendorResult.ok) {
      // Preserve the exact claim and force reconciliation after any uncertain result.
      await finish('MANUAL_EXPORT_REQUIRED', null, vendorResult.refusal.code);
      return refused('RECONCILIATION_REQUIRED', 'registration was attempted; verify the destination outcome before any further action');
    }

    const acknowledgedId = typeof vendorResult.value?.externalDocumentId === 'string' &&
      /^[1-9]\d*$/.test(vendorResult.value.externalDocumentId) ? vendorResult.value.externalDocumentId : null;
    if (acknowledgedId === null || typeof vendorResult.value.documentNumber !== 'string' ||
        !vendorResult.value.documentNumber.trim()) {
      await finish('MANUAL_EXPORT_REQUIRED', acknowledgedId, 'INVALID_RESPONSE');
      return refused('RECONCILIATION_REQUIRED', 'registration response lacks a confirmed document identity');
    }

    if (adapter.isLive) {
      const evidence = vendorResult.value.registrationEvidence;
      await finish('MANUAL_EXPORT_REQUIRED', vendorResult.value.externalDocumentId,
        evidence === 'IDENTITY_OBSERVED' ? 'ASAN_FISCAL_READBACK_REQUIRED' : 'ASAN_DOCUMENT_READBACK_REQUIRED');
      return refused('RECONCILIATION_REQUIRED', 'the acknowledged document number is retained for authorized reconciliation; do not replay');
    }

    // Mock success requires a readback of the committed fixture, not just an
    // incremented document number. This never promotes a prior uncertain claim.
    let exactMockReadback = false;
    if (adapter.id === 'mock' && adapter.listRecentProformas) {
      try {
        const report = await adapter.listRecentProformas(100);
        if (report.ok && report.value.length <= 100) {
          const observation = compareQuotationReport({ payload: initial.payload, report: report.value, acknowledgedDocumentId: acknowledgedId });
          exactMockReadback = observation.status === 'DETAILS_OBSERVED' && observation.priceFieldsEqual === true;
        }
      } catch { /* an acknowledged number must survive unavailable readback */ }
    }
    if (!exactMockReadback) {
      await finish('MANUAL_EXPORT_REQUIRED', acknowledgedId, 'RECONCILIATION_REQUIRED');
      return refused('RECONCILIATION_REQUIRED', 'document number received but exact Mock readback could not be confirmed');
    }
    await finish('SUCCEEDED', acknowledgedId, null);
  } catch {
    return refused('RECONCILIATION_REQUIRED', 'document outcome persistence not confirmed; do not replay');
  }

  return accepted({
    operationId,
    externalDocumentId: vendorResult.value.externalDocumentId,
    documentNumber: vendorResult.value.documentNumber,
  });
};

// Authorized, bounded read-only reconciliation. Nothing in this action updates
// the ledger or enables retry. A recent report cannot certify fiscal success.
export const observeQuotationReconciliation = async ({
  connectionId, quotationId, operationId, adapter, settings,
}: {
  connectionId: string; quotationId: string; operationId: string;
  adapter: AccountingAdapter; settings: ConnectionSettings;
}, dependencies: OutboundDependencies = {}): Promise<Result<QuotationReconciliationObservation>> => {
  const approvedRead = adapter.id === 'asan' ? Boolean(adapter.readAccessScope) : adapter.id === 'mock' && !adapter.isLive;
  if (!quotationId || !operationId || !approvedRead || !adapter.listRecentProformas) {
    return refused('RECONCILIATION_REQUIRED', 'approved destination read scope and exact operation are required');
  }
  const execute = dependencies.execute ?? executeRecordGraphql;
  const data = await execute(buildQuotationClaimReadQuery(operationId, connectionId));
  const page = completePage(data, 'accountingSyncOperations');
  const claim = page.rows[0];
  const revision = readNumber(claim?.internalRevision);
  if (page.hasNextPage || page.rows.length !== 1 || !claim || claim.id !== operationId ||
      asRecord(claim.connection)?.id !== connectionId || claim.internalEntityId !== quotationId ||
      claim.kind !== 'QUOTATION_REVISION_PUSH' || claim.correlationId !== operationId ||
      revision === null || !Number.isSafeInteger(revision) || revision < 1 ||
      buildAccountingOperationId({ connectionId, kind: 'QUOTATION_REVISION_PUSH', internalEntityId: quotationId, internalRevision: revision }) !== operationId ||
      claim.attempts !== 1 || (claim.state !== 'IN_FLIGHT' && claim.state !== 'MANUAL_EXPORT_REQUIRED')) {
    return refused('RECONCILIATION_REQUIRED', 'operation identity or uncertainty state is not confirmed');
  }
  const stored = typeof claim.payloadSnapshot === 'string' ? claim.payloadSnapshot : '';
  if (!stored || createHash('sha256').update(stored, 'utf8').digest('hex') !== claim.payloadFingerprint) {
    return refused('RECONCILIATION_REQUIRED', 'operation payload fingerprint differs');
  }
  const snapshot = safeJson(stored);
  if (!snapshot || snapshot.schemaVersion !== 1 || snapshot.connectionId !== connectionId ||
      snapshot.adapterId !== adapter.id || snapshot.adapterVersion !== adapter.contractVersion ||
      snapshot.baseUrl !== settings.baseUrl || snapshot.remoteUserId !== settings.remoteUserId ||
      snapshot.moneyUnit !== settings.moneyUnit || snapshot.revisionNumber !== revision ||
      snapshot.readAccessScope !== adapter.readAccessScope) {
    return refused('RECONCILIATION_REQUIRED', 'original destination and authorization generation cannot be confirmed');
  }
  const payload = asRecord(snapshot.payload);
  const rows = payload?.FactorDetails;
  if (!payload || typeof payload.Description !== 'string' ||
      !payload.Description.endsWith(' [CRM:' + operationId + ']') ||
      typeof payload.CustomerID !== 'number' || !Number.isSafeInteger(payload.CustomerID) || payload.CustomerID <= 0 ||
      !Array.isArray(rows) || rows.length < 1 || rows.length > 2000 ||
      rows.some(raw => {
        const detail = asRecord(raw);
        return !detail || typeof detail.ProductID !== 'number' || !Number.isSafeInteger(detail.ProductID) ||
          typeof detail.StorageID !== 'number' || !Number.isSafeInteger(detail.StorageID) ||
          typeof detail.Count !== 'number' || !Number.isFinite(detail.Count) ||
          typeof detail.Price !== 'number' || !Number.isSafeInteger(detail.Price);
      })) return refused('RECONCILIATION_REQUIRED', 'original document payload is not usable');
  // The record API returns unset text as either null or the empty string.
  if (claim.externalDocumentId != null && typeof claim.externalDocumentId !== 'string') {
    return refused('RECONCILIATION_REQUIRED', 'acknowledged document id is not usable');
  }
  const acknowledgedDocumentId = readString(claim.externalDocumentId) || null;
  if (acknowledgedDocumentId !== null && !/^[1-9]\d*$/.test(acknowledgedDocumentId)) {
    return refused('RECONCILIATION_REQUIRED', 'acknowledged document id is not usable');
  }
  const report = await adapter.listRecentProformas(100);
  if (!report.ok) return report;
  if (report.value.length > 100) return refused('RECONCILIATION_REQUIRED', 'destination report exceeded the authorized bound');
  return accepted(compareQuotationReport({ payload: payload as unknown as AsanFactorViewModel,
    acknowledgedDocumentId, report: report.value }));
};

export const outboundFailureMessage = (error: unknown): string => {
  if (error instanceof RecordApiError) {
    return error.code === 'FORBIDDEN'
      ? 'دسترسی لازم برای همگام‌سازی حسابداری وجود ندارد.'
      : 'خواندن یا ثبت عملیات همگام‌سازی انجام نشد.';
  }

  return 'ارتباط با سرور برقرار نشد.';
};

export const asMoneyUnit = (value: unknown): AccountingMoneyUnit =>
  value === 'RIAL' || value === 'TOMAN' ? value : 'UNCONFIRMED';


export type ExportableQuotationRow = {
  quotationId: string;
  quotationNumber: string;
  status: string;
  customerName: string;
  issuedAt: string | null;
  totalExact: string | null;
  revisionVersion: number | null;
  // SENT is destination-confirmed; ACKNOWLEDGED kept a document number that still needs
  // reconciliation; UNKNOWN has no observable outcome. Only PENDING may be dispatched.
  sendState: 'PENDING' | 'SENT' | 'ACKNOWLEDGED' | 'UNKNOWN' | 'IN_FLIGHT' | 'FAILED';
  lastErrorCode: string | null;
  externalDocumentId: string | null;
  reconciliationOperationId?: string | null;
};

const readCustomerName = (node: Record<string, unknown>): string => {
  const company = asRecord(node.company);
  if (company !== null) {
    const name = readString(company.name);
    if (name !== '') {
      return name;
    }
  }
  const person = asRecord(node.person);
  if (person !== null) {
    const name = asRecord(person.name);
    const full = `${readString(name?.firstName)} ${readString(name?.lastName)}`.trim();
    if (full !== '') {
      return full;
    }
  }
  return readString(node.name) || '-';
};

export const listExportableQuotations = async (
  {
    connectionId,
    cursor = null,
    pageSize = 25,
  }: {
    connectionId: string;
    cursor?: string | null;
    pageSize?: number;
  },
  dependencies: OutboundDependencies = {},
): Promise<{
  rows: ExportableQuotationRow[];
  nextCursor: string | null;
  hasNextPage: boolean;
}> => {
  const execute = dependencies.execute ?? executeRecordGraphql;
  const statuses = [...QUOTATION_EXPORTABLE_STATUSES];
  const listed = await execute(
    buildExportableQuotationsQuery({
      statuses,
      first: pageSize,
      afterCursor: cursor,
    }),
  );

  const quotationRoot = asRecord(listed.quotations);
  const edges = Array.isArray(quotationRoot?.edges) ? quotationRoot.edges : [];
  const pageInfo = asRecord(quotationRoot?.pageInfo);

  const quotations = edges.flatMap((edge) => {
    const record = asRecord(edge);
    const node = record === null ? null : asRecord(record.node);
    if (node === null) {
      return [] as { id: string; node: Record<string, unknown> }[];
    }
    const id = readString(node.id);
    if (id === '') {
      return [];
    }
    return [{ id, node }];
  });

  if (quotations.length === 0) {
    return { rows: [], nextCursor: null, hasNextPage: false };
  }

  const quotationIds = quotations.map((row) => row.id);
  const revisionsData = await execute(buildSealedRevisionListQuery(quotationIds));
  const revisionPage = completePage(revisionsData, 'quotationRevisions');
  if (revisionPage.hasNextPage) throw new RecordApiError('INVALID_RESPONSE', 'Incomplete issued revision list');
  const operationRows: Record<string, unknown>[] = [];
  let operationCursor: string | null = null;
  const operationCursors = new Set<string>();
  for (;;) {
    const operationsData = await execute(buildAccountingOperationsQuery({ connectionId, internalEntityIds: quotationIds, limit: 100, afterCursor: operationCursor }));
    if (!Array.isArray(asRecord(operationsData.accountingSyncOperations)?.edges)) {
      throw new RecordApiError('INVALID_RESPONSE', 'Document operation history unavailable');
    }
    operationRows.push(...readRows(operationsData, 'accountingSyncOperations'));
    const page = asRecord(asRecord(operationsData.accountingSyncOperations)?.pageInfo);
    if (page?.hasNextPage !== true) break;
    const next = readString(page.endCursor);
    if (!next || operationCursors.has(next) || operationCursors.size >= 1000) throw new RecordApiError('INVALID_RESPONSE', 'Incomplete document operation history');
    operationCursors.add(next); operationCursor = next;
  }

  const revisionByQuotation = new Map<
    string,
    { version: number; totalExact: string | null; issuedAt: string | null }
  >();
  for (const node of revisionPage.rows) {
    const quotationId = readString(node.quotationId);
    if (!quotationIds.includes(quotationId) || revisionByQuotation.has(quotationId)) {
      throw new RecordApiError('INVALID_RESPONSE', 'Repeated or unexpected issued revision');
    }
    const seal = parseSnapshot(node.snapshotJson);
    if (!seal || seal.quotationId !== quotationId || hashQuotationRevision(seal) !== readString(node.snapshotHash) ||
        !validateRevisionFinancialFacts(seal).ok) throw new RecordApiError('INVALID_RESPONSE', 'Issued revision seal is invalid');
    const total = parseRevisionMicros(seal.totals.totalMicros);
    revisionByQuotation.set(quotationId, {
      version: readNumber(node.version) ?? 0,
      totalExact: total.ok ? formatMicrosExact(total.value) : null,
      issuedAt: readString(node.issuedAt) || null,
    });
  }

  const rows: ExportableQuotationRow[] = [];
  for (const quotation of quotations) {
    const revision = revisionByQuotation.get(quotation.id);
    if (revision === undefined) {
      continue;
    }

    const matching = operationRows.filter(
      (operation) =>
        readString(operation.kind) === 'QUOTATION_REVISION_PUSH' &&
        readString(operation.internalEntityId) === quotation.id &&
        readNumber(operation.internalRevision) === revision.version,
    );

    const succeeded = matching.find(
      (operation) => readString(operation.state) === 'SUCCEEDED',
    );
    const inFlight = matching.find((operation) => {
      const state = readString(operation.state);
      return state === 'IN_FLIGHT' || state === 'PENDING';
    });
    const manual = matching.find(
      (operation) => readString(operation.state) === 'MANUAL_EXPORT_REQUIRED',
    );
    const failed = manual ?? matching.find((operation) => {
      const state = readString(operation.state);
      return (
        state === 'FAILED_RETRYABLE' ||
        state === 'FAILED_FINAL' ||
        state === 'CANCELLED'
      );
    });
    const manualDocumentId =
      manual === undefined ? '' : readString(manual.externalDocumentId);

    let sendState: ExportableQuotationRow['sendState'] = 'PENDING';
    if (matching.length > 1) {
      // Conflicting ledger rows can never justify a success or a repeat send.
      sendState = 'UNKNOWN';
    } else if (succeeded !== undefined) {
      sendState = 'SENT';
    } else if (inFlight !== undefined) {
      sendState = 'IN_FLIGHT';
    } else if (manual !== undefined) {
      sendState = manualDocumentId === '' ? 'UNKNOWN' : 'ACKNOWLEDGED';
    } else if (failed !== undefined) {
      sendState = 'FAILED';
    } else if (matching.length > 0) {
      sendState = 'UNKNOWN';
    }

    rows.push({
      quotationId: quotation.id,
      quotationNumber:
        readString(quotation.node.quotationNumber) ||
        readString(quotation.node.name) ||
        quotation.id.slice(0, 8),
      status: readString(quotation.node.status),
      customerName: readCustomerName(quotation.node),
      issuedAt: revision.issuedAt,
      totalExact: revision.totalExact,
      revisionVersion: revision.version,
      sendState,
      lastErrorCode: matching.length > 1 ? 'RECONCILIATION_REQUIRED' :
        failed === undefined ? null : readString(failed.errorCode) || null,
      externalDocumentId: matching.length > 1 ? null :
        succeeded === undefined
          ? manualDocumentId || null
          : readString(succeeded.externalDocumentId) || null,
      ...(matching.length === 1 && (manual || readString(inFlight?.state) === 'IN_FLIGHT')
        ? { reconciliationOperationId: readString((manual ?? inFlight)?.id) || null } : {}),
    });
  }

  return {
    rows,
    nextCursor: readString(pageInfo?.endCursor) || null,
    hasNextPage: pageInfo?.hasNextPage === true,
  };
};
