import { describe, expect, it } from 'vitest';

import { type RemoteCatalogItem } from 'src/domain/accounting/adapter-contract';
import { MockAccountingAdapter } from 'src/domain/accounting/adapters/mock/mock-adapter';
import { type ItemStatusFilter } from 'src/domain/accounting/item-status-filter';
import { readPageRequest } from 'src/domain/accounting/pagination';
import { loadItemMappingPage } from 'src/services/accounting-mapping.service';
import { createMemorySnapshotStorage, type SnapshotStorage } from 'src/services/accounting-snapshot-storage';

// The status filter is applied by the server to the whole classified snapshot. Expected ids
// come from how the fixture is built below, not from the filter predicate.
const COUNT = 1_200;
const code = (index: number) => String(50_000 + index);
const DUPLICATE_OF = { 1_103: 3 } as Record<number, number>;
const LINKED_IN_SYNC = [10, 1_150];
const LINKED_CHANGED = [600, 777];
const SUGGESTED = Array.from({ length: 10 }, (_, offset) => 20 + offset);
const AMBIGUOUS = 1_199;

const remoteItem = (index: number): RemoteCatalogItem => ({
  externalItemId: `x-${index}`,
  code: code(DUPLICATE_OF[index] ?? index),
  name: `کالای ${index}`,
  secondaryName: null,
  // In-sync rows carry no price, so the comparison rests on name and version only.
  sellPriceUnits: LINKED_IN_SYNC.includes(index) ? null : 1_000 + index,
  salesPriceUnits: [],
  stock: null,
  remoteVersion: `v-${index}`,
  isActive: true,
});

const linkEdges = [...LINKED_IN_SYNC, ...LINKED_CHANGED].map((index) => ({ node: {
  id: `link-${index}`, externalItemId: `x-${index}`, syncStatus: 'LINKED', item: { id: `crm-${index}` },
  remoteVersion: LINKED_CHANGED.includes(index) ? 'v-old' : `v-${index}`,
} }));

const crmItems = [
  ...[...LINKED_IN_SYNC, ...LINKED_CHANGED].map((index) => ({ id: `crm-${index}`, name: `کالای ${index}`, sku: `crm-only-${index}` })),
  ...SUGGESTED.map((index) => ({ id: `crm-s-${index}`, name: `کالای CRM ${index}`, sku: code(index) })),
  { id: 'crm-a-1', name: 'تکراری ۱', sku: code(AMBIGUOUS) },
  { id: 'crm-a-2', name: 'تکراری ۲', sku: code(AMBIGUOUS) },
];

const emptyPage = { edges: [], pageInfo: { hasNextPage: false, endCursor: null } };
const listIn = (query: string, field: string): Set<string> | null => {
  const match = new RegExp(`(?<![A-Za-z])${field}: ?\\{ ?in: ?(\\[[^\\]]*\\])`).exec(query);
  return match === null ? null : new Set(JSON.parse(match[1]) as string[]);
};

const createExecute = () => {
  const calls = { catalogItems: 0, links: 0 };
  const execute = async (query: string): Promise<Record<string, unknown>> => {
    if (query.includes('accountingItemLinks(')) {
      calls.links += 1;
      const wanted = listIn(query, 'externalItemId');
      const edges = linkEdges.filter((edge) => wanted === null || wanted.has(edge.node.externalItemId));
      return { accountingItemLinks: { edges, pageInfo: { hasNextPage: false, endCursor: null } } };
    }
    if (query.includes('catalogItems(')) {
      calls.catalogItems += 1;
      const skus = listIn(query, 'sku') ?? new Set<string>();
      const ids = listIn(query, 'id') ?? new Set<string>();
      const edges = crmItems.filter((item) => skus.has(item.sku) || ids.has(item.id))
        .map((item) => ({ node: { ...item, unitRecord: null, prices: emptyPage } }));
      return { catalogItems: { edges, pageInfo: { hasNextPage: false, endCursor: null } }, priceLists: { edges: [] } };
    }
    return { accountingPartyLinks: emptyPage };
  };
  return { execute, calls };
};

const setup = (storage: SnapshotStorage = createMemorySnapshotStorage(), readStrategy: 'REMOTE_UNPAGED' | 'REMOTE_PAGED' = 'REMOTE_UNPAGED') => {
  const adapter = new MockAccountingAdapter({ items: Array.from({ length: COUNT }, (_, index) => remoteItem(index)), readStrategy });
  const { execute, calls } = createExecute();
  const load = (body: Record<string, unknown>) => loadItemMappingPage({
    connectionId: 'conn-1', adapterId: adapter.id, baseUrl: 'http://127.0.0.1:1', remoteUserId: '1', moneyUnit: 'RIAL',
    adapter, request: readPageRequest({ pageSize: 25, ...body }),
  }, { execute, storage });
  return { load, calls };
};

const collectIds = async (load: ReturnType<typeof setup>['load'], statusFilter: ItemStatusFilter, search = '') => {
  const ids: string[] = [];
  let cursor: string | null = null;
  let total: number | null = null;
  for (let guard = 0; guard < 100; guard += 1) {
    const page = await load({ statusFilter, search, cursor, pageSize: 100 });
    expect(page.statusFilter).toBe(statusFilter);
    total = page.totalKnown;
    ids.push(...page.rows.map((row) => row.externalItemId));
    if (!page.hasNextPage) break;
    cursor = page.nextCursor;
  }
  return { ids, total };
};

describe('server-side item status filter over the whole snapshot', () => {
  it('returns exact id sets and totals across chunks and pages', async () => {
    const { load } = setup();
    await load({ refresh: true });
    const needsAction = await collectIds(load, 'NEEDS_ACTION');
    expect(needsAction).toEqual({ ids: ['x-3', 'x-600', 'x-777', 'x-1103', 'x-1199'], total: 5 });
    expect(await collectIds(load, 'DUPLICATE')).toEqual({ ids: ['x-3', 'x-1103'], total: 2 });
    const unlinked = await collectIds(load, 'UNLINKED');
    expect(unlinked.total).toBe(COUNT - LINKED_IN_SYNC.length);
    expect(new Set(unlinked.ids).size).toBe(unlinked.ids.length);
    expect(unlinked.ids).not.toContain('x-10');
    expect(unlinked.ids).not.toContain('x-1150');
    const all = await collectIds(load, 'ALL');
    expect(all.total).toBe(COUNT);
  });

  it('numbers filtered pages and resets an out-of-range jump to page one', async () => {
    const { load } = setup();
    const first = await load({ refresh: true });
    const snapshotId = first.snapshot.snapshotId;
    const page2 = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber: 2, snapshotId });
    expect([page2.pageNumber, page2.totalKnown, page2.rows.map((row) => row.externalItemId)]).toEqual([2, 5, ['x-777', 'x-1103']]);
    const last = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber: 3, snapshotId });
    expect([last.pageNumber, last.hasNextPage, last.rows.map((row) => row.externalItemId)]).toEqual([3, false, ['x-1199']]);
    const beyond = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber: 40, snapshotId });
    expect([beyond.pageNumber, beyond.rows.map((row) => row.externalItemId)]).toEqual([1, ['x-3', 'x-600']]);
    const foreign = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber: 2, snapshotId: 'stale' });
    expect(foreign.pageNumber).toBe(1);
  });

  it('restarts instead of skipping when a cursor comes from another filter, search or snapshot', async () => {
    const { load } = setup();
    await load({ refresh: true });
    const unfiltered = await load({ pageSize: 2 });
    const filteredFromForeign = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, cursor: unfiltered.nextCursor });
    expect(filteredFromForeign.rows.map((row) => row.externalItemId)).toEqual(['x-3', 'x-600']);
    const filtered = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2 });
    const next = await load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, cursor: filtered.nextCursor });
    expect(next.rows.map((row) => row.externalItemId)).toEqual(['x-777', 'x-1103']);
    const otherFilter = await load({ statusFilter: 'DUPLICATE', pageSize: 2, cursor: filtered.nextCursor });
    expect(otherFilter.rows.map((row) => row.externalItemId)).toEqual(['x-3', 'x-1103']);
    const otherSearch = await load({ statusFilter: 'NEEDS_ACTION', search: 'کالای', pageSize: 2, cursor: filtered.nextCursor });
    expect(otherSearch.rows.map((row) => row.externalItemId)).toEqual(['x-3', 'x-600']);
    const unfilteredFromFiltered = await load({ pageSize: 2, cursor: filtered.nextCursor });
    expect(unfilteredFromFiltered.rows.map((row) => row.externalItemId)).toEqual(['x-0', 'x-1']);
    const otherSnapshot = setup();
    const rebuilt = await otherSnapshot.load({ statusFilter: 'NEEDS_ACTION', pageSize: 2 });
    expect(rebuilt.snapshot.snapshotId).not.toBe(filtered.snapshot.snapshotId);
    const staleCursor = await otherSnapshot.load({ statusFilter: 'NEEDS_ACTION', pageSize: 2, cursor: filtered.nextCursor });
    expect(staleCursor.rows.map((row) => row.externalItemId)).toEqual(['x-3', 'x-600']);
  });

  it('combines with search, including an empty combination', async () => {
    const { load } = setup();
    await load({ refresh: true });
    const one = await load({ statusFilter: 'NEEDS_ACTION', search: code(600) });
    expect([one.totalKnown, one.rows.map((row) => [row.externalItemId, row.decision])]).toEqual([1, [['x-600', 'REMOTE_CHANGED']]]);
    const none = await load({ statusFilter: 'DUPLICATE', search: 'کالای 5' });
    expect([none.totalKnown, none.rows, none.hasNextPage]).toEqual([0, [], false]);
    const suggested = await load({ statusFilter: 'UNLINKED', search: code(25) });
    expect(suggested.rows.map((row) => row.decision)).toEqual(['LINK_SUGGESTED']);
  });

  it('classifies with batched CRM lookups, only for rows whose status depends on the CRM', async () => {
    const { load, calls } = setup();
    await load({ refresh: true });
    calls.catalogItems = 0;
    await load({ statusFilter: 'NEEDS_ACTION' });
    // 3 chunks of up to 500 rows, each at most 5 batches of 100 SKUs.
    expect(calls.catalogItems).toBeLessThanOrEqual(15);
    calls.catalogItems = 0;
    const duplicates = await load({ statusFilter: 'DUPLICATE' });
    expect(calls.catalogItems).toBe(1);
    expect(duplicates.rows.map((row) => row.externalItemId)).toEqual(['x-3', 'x-1103']);
    calls.catalogItems = 0;
    const unlinked = await load({ statusFilter: 'UNLINKED' });
    // One lookup per chunk holding a linked row, then the unlinked rows on the page.
    expect(calls.catalogItems).toBe(4);
    expect(unlinked.rows.find((row) => row.externalItemId === 'x-20')).toMatchObject({
      decision: 'LINK_SUGGESTED', suggestedInternalItemName: 'کالای CRM 20' });
  });

  it('refuses instead of filtering a partial or remotely paged list', async () => {
    const previous = process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT;
    process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT = '1000';
    try {
      const { load } = setup();
      const partial = await load({ refresh: true });
      expect(partial.snapshot.syncStatus).toBe('INCOMPLETE');
      await expect(load({ statusFilter: 'NEEDS_ACTION' })).rejects.toMatchObject({ code: 'STATUS_FILTER_UNAVAILABLE' });
    } finally {
      if (previous === undefined) delete process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT;
      else process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT = previous;
    }
    const paged = setup(createMemorySnapshotStorage(), 'REMOTE_PAGED');
    await expect(paged.load({ statusFilter: 'DUPLICATE' })).rejects.toMatchObject({ code: 'STATUS_FILTER_UNAVAILABLE' });
    expect((await paged.load({})).statusFilter).toBe('ALL');
  });

  it('never reports an unreadable chunk as absent rows', async () => {
    const storage = createMemorySnapshotStorage();
    const { load } = setup(storage);
    await load({ refresh: true });
    const readChunk = storage.readChunk;
    storage.readChunk = async (key, snapshotId, resource, chunkIndex) => chunkIndex === 1 ? [] : readChunk(key, snapshotId, resource, chunkIndex);
    await expect(load({ statusFilter: 'NEEDS_ACTION' })).rejects.toThrow(/incomplete/);
  });

  it('ignores unknown or ALL filters at the request parser', () => {
    expect(readPageRequest({ statusFilter: 'ALL' }).statusFilter).toBeUndefined();
    expect(readPageRequest({ statusFilter: 'IN_SYNC' }).statusFilter).toBeUndefined();
    expect(readPageRequest({ statusFilter: 'DUPLICATE' }).statusFilter).toBe('DUPLICATE');
  });
});
