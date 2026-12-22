import { describe, expect, it } from 'vitest';

import { type RemoteParty } from 'src/domain/accounting/adapter-contract';
import { MockAccountingAdapter } from 'src/domain/accounting/adapters/mock/mock-adapter';
import { readPageRequest } from 'src/domain/accounting/pagination';
import { type PartyStatusFilter } from 'src/domain/accounting/party-status-filter';
import { loadPartyMappingPage } from 'src/services/accounting-mapping.service';
import { createMemorySnapshotStorage } from 'src/services/accounting-snapshot-storage';

// The customer filter is applied by the server to the whole classified snapshot. Expected ids
// come from how the fixture is built below, not from the filter predicate.
const COUNT = 2_500;
const UNKNOWN_KIND = [5, 2_450];
const SHARED_ECONOMIC_CODE = [400, 2_400];
const SHARED_MOBILE = [450, 2_350];
const NAME_CLASH = 700;
const LINKED = [10, 2_480];
const LINKED_TARGET_MISSING = 600;

const id = (index: number) => `p-${index}`;
const ids = (indexes: number[]) => [...indexes].sort((a, b) => a - b).map(id);
const kindOf = (index: number) => (index % 3 === 0 ? 'COMPANY' : 'PERSON');
const range = Array.from({ length: COUNT }, (_, index) => index);

const remoteParty = (index: number): RemoteParty => ({
  externalPartyId: id(index),
  code: String(70_000 + index),
  fullName: `مشتری ${index}`,
  mobile: SHARED_MOBILE.includes(index) ? '09121234567' : null,
  nationalCode: null,
  remoteVersion: `v-${index}`,
  ...(UNKNOWN_KIND.includes(index) ? {} : { partyType: kindOf(index) }),
  ...(SHARED_ECONOMIC_CODE.includes(index) ? { economicCode: '12345678' } : {}),
});

const linkEdges = [...LINKED, LINKED_TARGET_MISSING].map((index) => ({ node: {
  id: `link-${index}`, externalPartyId: id(index), internalPartyId: `crm-${index}`,
  remoteVersion: `v-${index}`, syncStatus: 'LINKED', partyType: kindOf(index),
} }));

const crmParty = (index: number, recordId: string) => kindOf(index) === 'PERSON'
  ? { id: recordId, name: { firstName: 'مشتری', lastName: String(index) }, phones: null }
  : { id: recordId, name: `مشتری ${index}` };
const crmRecords = [...LINKED.map((index) => crmParty(index, `crm-${index}`)), crmParty(NAME_CLASH, 'crm-clash')];

const emptyPage = { edges: [], pageInfo: { hasNextPage: false, endCursor: null } };
const listIn = (query: string, field: string): Set<string> | null => {
  const match = new RegExp(`(?<![A-Za-z])${field}: ?\\{ ?in: ?(\\[[^\\]]*\\])`).exec(query);
  return match === null ? null : new Set(JSON.parse(match[1]) as string[]);
};

const createExecute = (failAfter?: number) => {
  const calls = { identities: 0 };
  const execute = async (query: string): Promise<Record<string, unknown>> => {
    if (query.includes('accountingPartyLinks(')) {
      const external = listIn(query, 'externalPartyId');
      const internal = listIn(query, 'internalPartyId');
      const edges = linkEdges.filter((edge) => (external === null || external.has(edge.node.externalPartyId)) &&
        (internal === null || internal.has(edge.node.internalPartyId)));
      return { accountingPartyLinks: { edges, pageInfo: { hasNextPage: false, endCursor: null } } };
    }
    const response: Record<string, unknown> = {};
    for (const root of ['people', 'companies'] as const) {
      if (query.includes(`${root}(`)) {
        const wantCompany = root === 'companies';
        const edges = crmRecords.filter((record) => (typeof record.name === 'string') === wantCompany)
          .map((record) => ({ node: { ...record, updatedAt: '2026-12-01T00:00:00.000Z', deletedAt: null, nationalCode: null, economicCode: null } }));
        response[root] = { edges, pageInfo: { hasNextPage: false, endCursor: null } };
      }
    }
    if (Object.keys(response).length) {
      calls.identities += 1;
      if (failAfter !== undefined && calls.identities > failAfter) {
        // A missing root after several successful chunks must reject the whole page.
        delete response.companies;
      }
      return response;
    }
    return { accountingItemLinks: emptyPage };
  };
  return { execute, calls };
};

const setup = (readStrategy: 'REMOTE_UNPAGED' | 'REMOTE_PAGED' = 'REMOTE_UNPAGED', failAfter?: number, count = COUNT) => {
  const adapter = new MockAccountingAdapter({ parties: Array.from({ length: count }, (_, index) => remoteParty(index)), readStrategy });
  const storage = createMemorySnapshotStorage();
  const { execute, calls } = createExecute(failAfter);
  const load = ({ statusFilter, ...body }: Record<string, unknown> & { statusFilter?: PartyStatusFilter }) => loadPartyMappingPage({
    connectionId: 'conn-1', adapterId: adapter.id, baseUrl: 'http://127.0.0.1:1', remoteUserId: '1', moneyUnit: 'RIAL',
    adapter, request: readPageRequest({ pageSize: 25, ...body }), ...(statusFilter === undefined ? {} : { statusFilter }),
  }, { execute, storage });
  return { load, calls };
};

const collect = async (load: ReturnType<typeof setup>['load'], statusFilter: PartyStatusFilter, search = '', pageSize = 100) => {
  const rows: { externalPartyId: string; decision: string; conflictCode?: string | null }[] = [];
  let cursor: string | null = null;
  let total: number | null = null;
  for (let guard = 0; guard < 100; guard += 1) {
    const page = await load({ statusFilter, search, cursor, pageSize });
    expect(page.statusFilter).toBe(statusFilter);
    total = page.totalKnown;
    rows.push(...page.rows);
    if (!page.hasNextPage) break;
    cursor = page.nextCursor;
  }
  return { ids: rows.map((row) => row.externalPartyId), rows, total };
};

describe('server-side customer status filter over the whole snapshot', () => {
  it('returns exact id sets for the filters the snapshot settles, with no CRM classification', async () => {
    const { load, calls } = setup();
    await load({ refresh: true });
    calls.identities = 0;
    expect(await collect(load, 'DUPLICATE')).toMatchObject({ ids: ids(SHARED_ECONOMIC_CODE), total: 2 });
    expect(calls.identities).toBe(0);
    const companies = await collect(load, 'COMPANY');
    expect(companies.ids).toEqual(ids(range.filter((index) => kindOf(index) === 'COMPANY' && !UNKNOWN_KIND.includes(index))));
    const people = await collect(load, 'PERSON');
    expect(people.ids).toEqual(ids(range.filter((index) => kindOf(index) === 'PERSON' && !UNKNOWN_KIND.includes(index))));
    expect(people.total! + companies.total! + UNKNOWN_KIND.length).toBe(COUNT);
    expect((await collect(load, 'ALL')).total).toBe(COUNT);
  });

  it('classifies only linked rows for LINKED and agrees with the page classification', async () => {
    const { load, calls } = setup();
    await load({ refresh: true });
    calls.identities = 0;
    const linked = await collect(load, 'LINKED', '', 1);
    expect(linked.ids).toEqual(ids(LINKED));
    expect(linked.rows.map((row) => row.decision).every((decision) => decision === 'IN_SYNC' || decision === 'REMOTE_CHANGED')).toBe(true);
    // One person and one company query for each chunk holding a linked row, every page.
    expect(calls.identities).toBeLessThanOrEqual(LINKED.length * 3 * 2);
    const missing = await load({ search: `مشتری ${LINKED_TARGET_MISSING}` });
    expect(missing.rows.find((row) => row.externalPartyId === id(LINKED_TARGET_MISSING))).toMatchObject({
      decision: 'AMBIGUOUS_CRM_MATCH', conflictCode: 'LINKED_TARGET_MISMATCH' });
  });

  it('classifies conflicts through the CRM within a search, matching the unfiltered pages', async () => {
    const { load } = setup();
    await load({ refresh: true });
    const conflicts = await collect(load, 'CONFLICT', 'مشتری 70');
    expect(conflicts).toMatchObject({ ids: [id(NAME_CLASH)], total: 1 });
    expect(conflicts.rows[0]).toMatchObject({ decision: 'AMBIGUOUS_CRM_MATCH', conflictCode: 'AMBIGUOUS_NAME' });
    const reference = await collect(load, 'ALL', 'مشتری 70', 25);
    expect(reference.rows.filter((row) => row.conflictCode != null).map((row) => row.externalPartyId)).toEqual(conflicts.ids);
    const needsPick = await collect(load, 'NEEDS_PICK', 'مشتری 70');
    expect(needsPick.total).toBe(reference.total);
    const empty = await load({ statusFilter: 'DUPLICATE', search: 'مشتری 70' });
    expect([empty.totalKnown, empty.rows, empty.hasNextPage]).toEqual([0, [], false]);
  });

  it('classifies the whole 2,500-customer snapshot with exact totals and bounded batches', async () => {
    const { load, calls } = setup();
    const first = await load({ refresh: true });
    const snapshotId = first.snapshot.snapshotId;
    calls.identities = 0;
    const conflicts = await collect(load, 'CONFLICT');
    const expectedConflicts = ids([...UNKNOWN_KIND, ...SHARED_ECONOMIC_CODE, ...SHARED_MOBILE, NAME_CLASH, LINKED_TARGET_MISSING]);
    expect(conflicts).toMatchObject({ ids: expectedConflicts, total: expectedConflicts.length });
    expect(calls.identities).toBeLessThanOrEqual(27);
    const expectedNeedsPick = ids(range.filter((index) => !LINKED.includes(index) && !SHARED_ECONOMIC_CODE.includes(index)));
    calls.identities = 0;
    const needsPick = await load({ statusFilter: 'NEEDS_PICK', pageSize: 100 });
    expect(needsPick.totalKnown).toBe(expectedNeedsPick.length);
    expect(needsPick.rows.map((row) => row.externalPartyId)).toEqual(expectedNeedsPick.slice(0, 100));
    expect(calls.identities).toBeLessThanOrEqual(27);
    const next = await load({ statusFilter: 'NEEDS_PICK', pageSize: 100, cursor: needsPick.nextCursor });
    expect(next.rows.map((row) => row.externalPartyId)).toEqual(expectedNeedsPick.slice(100, 200));
    const lastPage = Math.ceil(expectedNeedsPick.length / 100);
    const last = await load({ statusFilter: 'NEEDS_PICK', pageSize: 100, pageNumber: lastPage, snapshotId });
    expect(last.rows.map((row) => row.externalPartyId)).toEqual(expectedNeedsPick.slice((lastPage - 1) * 100));
    expect([last.pageNumber, last.totalKnown, last.hasNextPage]).toEqual([lastPage, expectedNeedsPick.length, false]);
  });

  it('does not introduce a second customer-count cutoff inside the 20,000-row snapshot ceiling', async () => {
    const { load, calls } = setup('REMOTE_UNPAGED', undefined, 20_000);
    const page = await load({ statusFilter: 'NEEDS_PICK', refresh: true, pageSize: 25 });
    expect(page.snapshot.syncStatus).toBe('COMPLETE');
    expect(page.totalKnown).toBe(20_000 - LINKED.length - SHARED_ECONOMIC_CODE.length);
    expect(page.rows).toHaveLength(25);
    expect(page.hasNextPage).toBe(true);
    expect(calls.identities).toBeLessThanOrEqual(202);
  });

  it('does not return a partial result when CRM pagination fails after the first 500 customers', async () => {
    const { load, calls } = setup('REMOTE_UNPAGED', 8);
    await expect(load({ statusFilter: 'CONFLICT', refresh: true })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(calls.identities).toBe(9);
  });

  it('numbers filtered pages and restarts a cursor from another filter or search', async () => {
    const { load } = setup();
    const first = await load({ refresh: true });
    const snapshotId = first.snapshot.snapshotId;
    const page2 = await load({ statusFilter: 'DUPLICATE', pageSize: 1, pageNumber: 2, snapshotId });
    expect([page2.pageNumber, page2.totalKnown, page2.hasNextPage, page2.rows.map((row) => row.externalPartyId)])
      .toEqual([2, 2, false, [id(SHARED_ECONOMIC_CODE[1])]]);
    const beyond = await load({ statusFilter: 'DUPLICATE', pageSize: 1, pageNumber: 9, snapshotId });
    expect([beyond.pageNumber, beyond.rows.map((row) => row.externalPartyId)]).toEqual([1, [id(SHARED_ECONOMIC_CODE[0])]]);
    const unfiltered = await load({ pageSize: 1 });
    const fromForeign = await load({ statusFilter: 'DUPLICATE', pageSize: 1, cursor: unfiltered.nextCursor });
    expect(fromForeign.rows.map((row) => row.externalPartyId)).toEqual([id(SHARED_ECONOMIC_CODE[0])]);
    const filtered = await load({ statusFilter: 'DUPLICATE', pageSize: 1 });
    const otherFilter = await load({ statusFilter: 'COMPANY', pageSize: 1, cursor: filtered.nextCursor });
    expect(otherFilter.rows.map((row) => row.externalPartyId)).toEqual([id(0)]);
  });

  it('refuses instead of filtering a partial or remotely paged list', async () => {
    const previous = process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT;
    process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT = '1000';
    try {
      const { load } = setup();
      const partial = await load({ refresh: true });
      expect(partial.snapshot.syncStatus).toBe('INCOMPLETE');
      await expect(load({ statusFilter: 'DUPLICATE' })).rejects.toMatchObject({ code: 'STATUS_FILTER_UNAVAILABLE' });
    } finally {
      if (previous === undefined) delete process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT;
      else process.env.ACCOUNTING_REMOTE_SNAPSHOT_LIMIT = previous;
    }
    const paged = setup('REMOTE_PAGED');
    await expect(paged.load({ statusFilter: 'PERSON' })).rejects.toMatchObject({ code: 'STATUS_FILTER_UNAVAILABLE' });
    expect((await paged.load({})).statusFilter).toBe('ALL');
  });
});
