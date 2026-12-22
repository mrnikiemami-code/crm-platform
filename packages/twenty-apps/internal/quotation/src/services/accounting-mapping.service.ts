import { executeRecordGraphql } from 'src/data/record-api';
import {
  type AccountingAdapter,
  type AccountingMoneyUnit,
} from 'src/domain/accounting/adapter-contract';
import {
  collectItemLookupKeys,
  enrichItemPage,
  type PartyCandidatePage,
} from 'src/domain/accounting/mapping-page';
import {
  type ItemImportRow,
  type PartyImportRow,
} from 'src/domain/accounting/import-plan';
import {
  type PageRequest,
  type SnapshotMeta,
} from 'src/domain/accounting/pagination';
import {
  itemStatusFilterNeedsCrm,
  matchesItemStatusFilter,
  type ItemStatusFilter,
} from 'src/domain/accounting/item-status-filter';
import {
  matchesPartyStatusFilter,
  partyStatusFilterFromSnapshot,
  type PartyStatusFilter,
} from 'src/domain/accounting/party-status-filter';
import {
  buildItemPageFromRemote,
  buildItemSnapshot,
  buildPartyPageFromRemote,
  buildPartySnapshot,
  itemRowHaystack,
  partyRowHaystack,
  snapshotKey,
  type DestinationSnapshot,
} from 'src/services/accounting-destination-snapshot.service';
import {
  getFallbackEntry,
  getFreshSnapshotEntry,
  readSnapshotPage,
  writeSnapshot,
  type SnapshotIndexEntry,
  type SnapshotRevision,
  type SnapshotStorage,
} from 'src/services/accounting-snapshot-storage';
import { loadItemLinks, loadPartyLinks } from 'src/services/accounting-import.service';
import { enrichPartyRows } from 'src/services/accounting-party-identity.service';
import { loadCrmItemIndex } from 'src/services/accounting-crm-lookup.service';
import {
  type CustomerKind,
  CUSTOMER_PICKER_PAGE_SIZE,
} from 'src/data/customer-queries';
import { searchCustomersForPicker } from 'src/services/customer-picker.service';
import { refused, type Result } from 'src/domain/shared/result';

// One screenful of the accounting mapping screens.
//
// The screen never learns which read strategy the destination uses. A `REMOTE_PAGED`
// adapter is asked for page N; a `REMOTE_UNPAGED` adapter is read once into a bounded,
// durable snapshot and page N is cut from it. Both produce this same payload, so the person
// sees one list with one pager and one search box either way.
//
// Each call costs at most three bounded reads: one destination page (paged) or one index
// entry plus the chunk(s) of the snapshot that cover the page (unpaged), one batched CRM
// lookup for the SKUs on the page, and — for customers only — one server-side search page.
// Nothing here is proportional to the size of the CRM or the destination catalog.

export type MappingDependencies = {
  // Durable storage for unpaged destinations. Required, not optional: process memory does
  // not survive a logic-function invocation, and falling back to it would silently turn
  // every page request into a full destination re-read.
  storage: SnapshotStorage;
  execute?: (query: string) => Promise<Record<string, unknown>>;
  nowMs?: () => number;
  newSnapshotId?: () => string;
};

export type MappingPagePayload<TRow> = {
  connectionId: string;
  rows: TRow[];
  nextCursor: string | null;
  hasNextPage: boolean;
  totalKnown: number | null;
  pageNumber?: number;
  search: string;
  statusFilter?: ItemStatusFilter | PartyStatusFilter;
  pageSize: number;
  snapshot: SnapshotMeta & {
    // True when this response reused an existing snapshot instead of contacting the
    // destination again. Always false for a paged destination, whose page is always fresh.
    reused: boolean;
    ageMs: number;
    // Set when the destination failed on refresh and the rows came from the last snapshot
    // that was known to be whole. The screen stays usable and says the data is older.
    degradedReason: string | null;
  };
  summary: Record<string, number>;
  timings: {
    snapshotMs: number;
    crmLookupMs: number;
    totalMs: number;
  };
};

export type LoadItemPageInput = {
  connectionId: string;
  adapterId: string;
  baseUrl: string;
  remoteUserId: string;
  moneyUnit: AccountingMoneyUnit;
  adapter: AccountingAdapter;
  request: PageRequest;
  // Forces a re-read of the destination. Without it the snapshot is reused, which is the
  // cheap path a person gets when they come back to a screen they abandoned.
  refresh?: boolean;
};

export class SnapshotRefusal extends Error {
  constructor(
    readonly code: string,
    readonly detail: string,
  ) {
    super(detail);
  }
}

const newSnapshotId = (dependencies: MappingDependencies): string =>
  (dependencies.newSnapshotId ?? (() => crypto.randomUUID()))();

const loadLinks = async <TLink>({
  load,
}: {
  load: () => Promise<TLink[]>;
}): Promise<TLink[]> => {
  try {
    return await load();
  } catch {
    // Missing links are not evidence that the destination records are unlinked.
    // Never present create/attach decisions from an incomplete CRM relationship set.
    throw new SnapshotRefusal('ACCOUNTING_LINKS_INCOMPLETE', 'CRM accounting links could not be read completely');
  }
};

// Resolves which snapshot page N belongs to, building one only when there is no fresh
// snapshot. A failed build falls back to the last snapshot known to be whole.
const resolveSnapshotRevision = async ({
  key,
  refresh,
  dependencies,
  build,
  isUnusable,
  allowFallback = true,
}: {
  key: string;
  refresh: boolean;
  dependencies: MappingDependencies;
  build: () => Promise<Result<DestinationSnapshot>>;
  isUnusable?: (revision: SnapshotRevision) => boolean;
  allowFallback?: boolean;
}): Promise<{
  revision: SnapshotRevision;
  key: string;
  reused: boolean;
  degradedReason: string | null;
}> => {
  const nowMs = dependencies.nowMs ?? (() => Date.now());
  const index = await dependencies.storage.readIndex();
  const freshCandidate = refresh ? null : getFreshSnapshotEntry(index, key, nowMs());
  // A snapshot can outlive the shape it was written in. Serving one whose stored counts no
  // longer mean what the screen reads shows zeros next to real rows, so it is rebuilt once.
  const fresh =
    freshCandidate !== null && isUnusable !== undefined && isUnusable(freshCandidate)
      ? null
      : freshCandidate;

  if (fresh !== null) {
    return { revision: fresh, key, reused: true, degradedReason: null };
  }

  const built = await build();

  if (!built.ok) {
    const fallback = allowFallback ? getFallbackEntry(index, key) : null;

    if (fallback !== null) {
      return {
        revision: fallback.revision,
        key: fallback.key,
        reused: true,
        degradedReason: built.refusal.detail,
      };
    }

    throw new SnapshotRefusal(built.refusal.code, built.refusal.detail);
  }

  const entry: SnapshotIndexEntry = await writeSnapshot({
    storage: dependencies.storage,
    key,
    nowMs: nowMs(),
    meta: built.value.meta,
    itemRows: built.value.itemRows,
    partyRows: built.value.partyRows,
    itemSummary: built.value.itemSummary,
    partySummary: built.value.partySummary,
  });

  return { revision: entry, key, reused: false, degradedReason: null };
};

// Authorization must precede the cache lookup, not merely the network read.
const requireSnapshotAuthorization = (adapter: AccountingAdapter): void => {
  if (adapter.id === 'asan' && adapter.isLive &&
      (adapter.readAccessScope === undefined || !/^[a-f0-9]{64}$/.test(adapter.readAccessScope))) {
    throw new SnapshotRefusal('ASAN_READ_APPROVAL_REQUIRED', 'the current connection has no approved read authorization');
  }
};

export const loadItemMappingPage = async (
  input: LoadItemPageInput,
  dependencies: MappingDependencies,
): Promise<MappingPagePayload<ItemImportRow>> => {
  requireSnapshotAuthorization(input.adapter);
  const nowMs = dependencies.nowMs ?? (() => Date.now());
  const execute = dependencies.execute ?? executeRecordGraphql;
  const started = nowMs();

  const statusFilter = input.request.statusFilter;

  // A destination that pages is asked for the page itself: no snapshot, no full read.
  if (input.adapter.capabilities.readStrategy === 'REMOTE_PAGED') {
    // Classifying the whole result would mean walking every vendor page per click.
    if (statusFilter !== undefined) {
      throw new SnapshotRefusal('STATUS_FILTER_UNAVAILABLE', 'status filter needs a complete snapshot; this destination pages remotely');
    }
    // Declaring paging and then reading the whole list anyway is the failure this contract
    // exists to prevent: the vendor's limit, not ours, would decide how much memory this
    // process allocates. Missing reader is a broken adapter, not a reason to fall back.
    if (input.adapter.readItemPage === undefined) {
      throw new SnapshotRefusal(
        'ADAPTER_CONTRACT_INCOMPLETE',
        `${input.adapterId} declares REMOTE_PAGED but implements no readItemPage`,
      );
    }
    const remote = await input.adapter.readItemPage({
      cursor: input.request.cursor,
      pageSize: input.request.pageSize,
      search: input.request.search,
    });

    if (!remote.ok) {
      throw new SnapshotRefusal(remote.refusal.code, remote.refusal.detail);
    }

    // Decisions on a page read links by the page's own external ids only.
    const links = await loadLinks({
      load: () => loadItemLinks(input.connectionId, { execute }, {
        externalItemIds: remote.value.rows.map((row) => row.externalItemId),
      }),
    });
    const built = buildItemPageFromRemote({
      nowMs: nowMs(),
      remoteItems: remote.value.rows,
      links,
      moneyUnit: input.moneyUnit,
      search: input.request.search,
      nextCursor: remote.value.nextCursor,
      hasNextPage: remote.value.hasNextPage,
      totalKnown: remote.value.totalKnown,
    });

    const lookupStarted = nowMs();
    const rows = await enrichPageForItems({ rows: built.rows, execute });
    const crmLookupMs = nowMs() - lookupStarted;

    return {
      connectionId: input.connectionId,
      rows,
      nextCursor: built.nextCursor ?? null,
      hasNextPage: built.hasNextPage,
      totalKnown: built.totalKnown,
      search: input.request.search,
      statusFilter: 'ALL',
      pageSize: input.request.pageSize,
      snapshot: {
        ...built.snapshot,
        reused: false,
        ageMs: 0,
        degradedReason: null,
      },
      summary: built.summary,
      timings: {
        snapshotMs: 0,
        crmLookupMs,
        totalMs: nowMs() - started,
      },
    };
  }

  const key = snapshotKey({
    connectionId: input.connectionId,
    adapterId: input.adapterId,
    resource: 'ITEMS',
    moneyUnit: input.moneyUnit,
    baseUrl: input.baseUrl,
    remoteUserId: input.remoteUserId,
    ...(input.adapter.readAccessScope === undefined ? {} : { readAccessScope: input.adapter.readAccessScope }),
  });

  const snapshotStarted = nowMs();
  const { revision, reused, degradedReason } = await resolveSnapshotRevision({
    key,
    refresh: input.refresh === true,
    dependencies,
    allowFallback: !input.adapter.isLive,
    // Snapshots written before the counters were business-shaped stored the internal
    // decision histogram, which the screen reads as zeros. Rebuild those once.
    isUnusable: (candidate) => candidate.itemSummary.unlinked === undefined,
    build: async () => {
      const links = await loadLinks({ load: () => loadItemLinks(input.connectionId, { execute }) });
      const remote = await input.adapter.listItems();

      return remote.ok
        ? buildItemSnapshot({
            snapshotId: newSnapshotId(dependencies),
            nowMs: nowMs(),
            remoteItems: remote.value,
            links,
            moneyUnit: input.moneyUnit,
            readStrategy: input.adapter.capabilities.readStrategy,
          })
        : refused(remote.refusal.code, remote.refusal.detail);
    },
  });
  const snapshotMs = nowMs() - snapshotStarted;

  // Counting a prefix as the whole list is the false total this filter must never show.
  if (statusFilter !== undefined && revision.meta.syncStatus !== 'COMPLETE') {
    throw new SnapshotRefusal('STATUS_FILTER_UNAVAILABLE', 'status filter needs a complete snapshot');
  }

  let crmLookupMs = 0;
  const enrichedDuringFilter = new WeakSet<ItemImportRow>();
  const page = await readSnapshotPage<ItemImportRow>({
    storage: dependencies.storage,
    key,
    revision,
    request: input.request,
    resource: 'ITEMS',
    haystack: itemRowHaystack,
    ...(statusFilter === undefined ? {} : {
      cursorScope: `${statusFilter}#${input.request.search.trim().toLowerCase()}`,
      // The same enrichment the visible page gets, one batched CRM lookup per chunk, so the
      // filtered status is exactly the status the row shows.
      refineChunk: async (chunkRows: ItemImportRow[]) => {
        const undecided = chunkRows.filter((row) => itemStatusFilterNeedsCrm(row, statusFilter));
        const lookupStarted = nowMs();
        const enriched = await enrichPageForItems({ rows: undecided, execute });
        crmLookupMs += nowMs() - lookupStarted;
        const byRow = new Map(undecided.map((row, index) => [row, enriched[index]]));
        return chunkRows.map((row) => {
          const decided = byRow.get(row);
          if (decided === undefined) return row;
          enrichedDuringFilter.add(decided);
          return decided;
        }).filter((row) => matchesItemStatusFilter(row.decision, statusFilter));
      },
    }),
  });

  // Rows the filter settled without the CRM keep passing once enriched (a duplicate stays a
  // duplicate, an unlinked row never becomes IN_SYNC), so enriching them here is display only.
  const lookupStarted = nowMs();
  const pending = page.rows.filter((row) => !enrichedDuringFilter.has(row));
  const enrichedPending = await enrichPageForItems({ rows: pending, execute });
  const byPending = new Map(pending.map((row, index) => [row, enrichedPending[index]]));
  const rows = page.rows.map((row) => byPending.get(row) ?? row);
  crmLookupMs += nowMs() - lookupStarted;

  return {
    connectionId: input.connectionId,
    rows,
    nextCursor: page.nextCursor,
    hasNextPage: page.hasNextPage,
    totalKnown: page.totalKnown,
    ...(page.pageNumber === undefined ? {} : { pageNumber: page.pageNumber }),
    search: input.request.search,
    statusFilter: statusFilter ?? 'ALL',
    pageSize: input.request.pageSize,
    snapshot: {
      ...revision.meta,
      reused,
      ageMs: Math.max(0, nowMs() - revision.meta.createdAtMs),
      degradedReason,
    },
    summary: revision.itemSummary,
    timings: {
      snapshotMs,
      crmLookupMs,
      totalMs: nowMs() - started,
    },
  };
};

const enrichPageForItems = async ({
  rows,
  execute,
}: {
  rows: ItemImportRow[];
  execute: (query: string) => Promise<Record<string, unknown>>;
}): Promise<ItemImportRow[]> => {
  const { skus, ids } = collectItemLookupKeys(rows);

  // A page with neither a SKU nor a linked record needs no second round-trip at all.
  if (skus.length === 0 && ids.length === 0) {
    return rows;
  }

  try {
    const index = await loadCrmItemIndex({ skus, ids }, { execute });
    return enrichItemPage({ rows, index });
  } catch {
    throw new SnapshotRefusal('ACCOUNTING_MATCHES_INCOMPLETE', 'CRM catalog matches could not be read completely');
  }
};

export type LoadPartyPageInput = {
  connectionId: string;
  adapterId: string;
  baseUrl: string;
  remoteUserId: string;
  moneyUnit: AccountingMoneyUnit;
  adapter: AccountingAdapter;
  request: PageRequest;
  refresh?: boolean;
  // Absent means every customer.
  statusFilter?: PartyStatusFilter;
};

// Identity classification costs two CRM queries per 25 customers and shares the application
// API budget with every other screen, so a filter that needs it is refused past this many
// customers rather than exhausting the budget or counting part of the list as the whole.
export const PARTY_FILTER_CRM_ROW_LIMIT = 500;

export const loadPartyMappingPage = async (
  input: LoadPartyPageInput,
  dependencies: MappingDependencies,
): Promise<MappingPagePayload<PartyImportRow>> => {
  requireSnapshotAuthorization(input.adapter);
  const nowMs = dependencies.nowMs ?? (() => Date.now());
  const execute = dependencies.execute ?? executeRecordGraphql;
  const started = nowMs();
  const statusFilter = input.statusFilter === 'ALL' ? undefined : input.statusFilter;

  if (input.adapter.capabilities.readStrategy === 'REMOTE_PAGED') {
    if (statusFilter !== undefined) {
      throw new SnapshotRefusal('STATUS_FILTER_UNAVAILABLE', 'status filter needs a complete snapshot; this destination pages remotely');
    }
    if (input.adapter.readPartyPage === undefined) {
      throw new SnapshotRefusal(
        'ADAPTER_CONTRACT_INCOMPLETE',
        `${input.adapterId} declares REMOTE_PAGED but implements no readPartyPage`,
      );
    }
    const remote = await input.adapter.readPartyPage({
      cursor: input.request.cursor,
      pageSize: input.request.pageSize,
      search: input.request.search,
    });

    if (!remote.ok) {
      throw new SnapshotRefusal(remote.refusal.code, remote.refusal.detail);
    }

    const links = await loadLinks({
      load: () => loadPartyLinks(input.connectionId, { execute }, {
        externalPartyIds: remote.value.rows.map((row) => row.externalPartyId),
      }),
    });
    const built = buildPartyPageFromRemote({
      nowMs: nowMs(),
      remoteParties: remote.value.rows,
      links,
      search: input.request.search,
      nextCursor: remote.value.nextCursor,
      hasNextPage: remote.value.hasNextPage,
      totalKnown: remote.value.totalKnown,
    });

    return {
      connectionId: input.connectionId,
      rows: await enrichPartyRows(built.rows, execute, input.connectionId, undefined, true),
      nextCursor: built.nextCursor ?? null,
      hasNextPage: built.hasNextPage,
      totalKnown: built.totalKnown,
      search: input.request.search,
      statusFilter: 'ALL',
      pageSize: input.request.pageSize,
      snapshot: {
        ...built.snapshot,
        reused: false,
        ageMs: 0,
        degradedReason: null,
      },
      summary: built.summary,
      timings: {
        snapshotMs: 0,
        crmLookupMs: 0,
        totalMs: nowMs() - started,
      },
    };
  }

  const key = snapshotKey({
    connectionId: input.connectionId,
    adapterId: input.adapterId,
    resource: 'PARTIES',
    moneyUnit: input.moneyUnit,
    baseUrl: input.baseUrl,
    remoteUserId: input.remoteUserId,
    ...(input.adapter.readAccessScope === undefined ? {} : { readAccessScope: input.adapter.readAccessScope }),
  });

  const snapshotStarted = nowMs();
  const { revision, reused, degradedReason } = await resolveSnapshotRevision({
    key,
    refresh: input.refresh === true,
    dependencies,
    allowFallback: !input.adapter.isLive,
    build: async () => {
      const links = await loadLinks({ load: () => loadPartyLinks(input.connectionId, { execute }) });
      const remote = await input.adapter.listParties();

      return remote.ok
        ? buildPartySnapshot({
            snapshotId: newSnapshotId(dependencies),
            nowMs: nowMs(),
            remoteParties: remote.value,
            links,
            readStrategy: input.adapter.capabilities.readStrategy,
          })
        : refused(remote.refusal.code, remote.refusal.detail);
    },
  });
  const snapshotMs = nowMs() - snapshotStarted;

  if (statusFilter !== undefined && revision.meta.syncStatus !== 'COMPLETE') {
    throw new SnapshotRefusal('STATUS_FILTER_UNAVAILABLE', 'status filter needs a complete snapshot');
  }

  let crmLookupMs = 0;
  let classifiedRows = 0;
  const enrichedDuringFilter = new WeakSet<PartyImportRow>();
  const page = await readSnapshotPage<PartyImportRow>({
    storage: dependencies.storage,
    key,
    revision,
    request: input.request,
    resource: 'PARTIES',
    haystack: partyRowHaystack,
    ...(statusFilter === undefined ? {} : {
      cursorScope: `${statusFilter}#${input.request.search.trim().toLowerCase()}`,
      refineChunk: async (chunkRows: PartyImportRow[]) => {
        const undecided = chunkRows.filter((row) => partyStatusFilterFromSnapshot(row, statusFilter) === null);
        classifiedRows += undecided.length;
        if (classifiedRows > PARTY_FILTER_CRM_ROW_LIMIT) {
          throw new SnapshotRefusal('STATUS_FILTER_TOO_BROAD', `more than ${PARTY_FILTER_CRM_ROW_LIMIT} customers need CRM classification for this filter`);
        }
        const lookupStarted = nowMs();
        const enriched = undecided.length === 0
          ? []
          : await enrichPartyRows(undecided, execute, input.connectionId, undefined, true);
        crmLookupMs += nowMs() - lookupStarted;
        const byRow = new Map(undecided.map((row, index) => [row, enriched[index]]));
        return chunkRows.flatMap((row) => {
          const classified = byRow.get(row);
          if (classified === undefined) return partyStatusFilterFromSnapshot(row, statusFilter) === true ? [row] : [];
          enrichedDuringFilter.add(classified);
          return matchesPartyStatusFilter(classified, statusFilter) ? [classified] : [];
        });
      },
    }),
  });

  const lookupStarted = nowMs();
  const pending = page.rows.filter((row) => !enrichedDuringFilter.has(row));
  const enrichedPending = pending.length === 0 ? [] : await enrichPartyRows(pending, execute, input.connectionId, undefined, true);
  const byPending = new Map(pending.map((row, index) => [row, enrichedPending[index]]));
  const rows = page.rows.map((row) => byPending.get(row) ?? row);
  crmLookupMs += nowMs() - lookupStarted;

  return {
    connectionId: input.connectionId,
    rows,
    nextCursor: page.nextCursor,
    hasNextPage: page.hasNextPage,
    totalKnown: page.totalKnown,
    ...(page.pageNumber === undefined ? {} : { pageNumber: page.pageNumber }),
    search: input.request.search,
    statusFilter: statusFilter ?? 'ALL',
    pageSize: input.request.pageSize,
    snapshot: {
      ...revision.meta,
      reused,
      ageMs: Math.max(0, nowMs() - revision.meta.createdAtMs),
      degradedReason,
    },
    summary: revision.partySummary,
    timings: {
      snapshotMs,
      crmLookupMs,
      totalMs: nowMs() - started,
    },
  };
};

// The CRM side of the customer screen: server-side search, one capped page, with the cursor
// the server issued so the next page continues from the same sort position.
export const searchPartyCandidates = async (
  {
    partyType,
    search,
    cursor,
    pageSize = CUSTOMER_PICKER_PAGE_SIZE,
  }: {
    partyType: CustomerKind;
    search: string;
    cursor: string | null;
    pageSize?: number;
  },
  dependencies: { execute?: (query: string) => Promise<Record<string, unknown>> } = {},
): Promise<PartyCandidatePage> => {
  const execute = dependencies.execute ?? executeRecordGraphql;
  const page = await searchCustomersForPicker(
    {
      customerType: partyType,
      search,
      afterCursor: cursor,
      pageSize,
      includeTotal: true,
    },
    { execute },
  );

  return {
    rows: page.rows.map((row) => ({
      id: row.id,
      label: row.label,
      detail: row.detail,
    })),
    hasNextPage: page.hasNextPage,
    endCursor: page.endCursor,
    totalKnown: page.totalKnown,
  };
};
