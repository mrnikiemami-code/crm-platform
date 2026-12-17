import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { PriceListVersionService } from 'src/modules/quotation/services/price-list-version.service';

const listId = '11111111-1111-4111-8111-111111111111';
const itemA = '22222222-2222-4222-8222-222222222222';
const itemB = '33333333-3333-4333-8333-333333333333';
const priceA = '44444444-4444-4444-8444-444444444444';
const priceB = '55555555-5555-4555-8555-555555555555';
const versionId = '66666666-6666-4666-8666-666666666666';
const draftId = '77777777-7777-4777-8777-777777777777';
const stamp = '2026-12-15T00:00:00.000Z';
const auth = { type: 'user', workspace: { id: 'ws' }, workspaceMember: { name: { firstName: 'Test', lastName: 'Actor' } }, workspaceMemberId: 'member' } as WorkspaceAuthContext;
const today = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.parse(`${today}T00:00:00.000Z`) - 86400000).toISOString().slice(0, 10);

type Row = Record<string, unknown> & { id?: string; deletedAt?: string };

const listed = (value: unknown): unknown[] | null =>
  value !== null && typeof value === 'object' && '_value' in value && Array.isArray((value as { _value: unknown })._value)
    ? (value as { _value: unknown[] })._value
    : null;

const matches = (row: Row, where: Record<string, unknown>) => Object.entries(where).every(([key, expected]) => {
  const many = listed(expected);
  return many ? many.includes(row[key]) : row[key] === expected;
});

const setup = (seed?: { versions?: Row[]; prices?: Row[] }) => {
  const versions: Row[] = seed?.versions ? [...seed.versions] : [];
  const prices: Row[] = seed?.prices ? [...seed.prices] : [
    { id: priceA, itemId: itemA, priceListId: listId, unitPriceExact: '10.000000', validFrom: null, validTo: null, updatedAt: stamp },
    { id: priceB, itemId: itemB, priceListId: listId, unitPriceExact: '20.000000', validFrom: '2026-11-29', validTo: '2026-11-29', updatedAt: stamp },
  ];
  const list = { id: listId, code: 'IRR-DEFAULT', name: 'پیش‌فرض', currencyCode: 'IRR', isActive: true, validFrom: null, validTo: null };
  const items = [{ id: itemA, name: 'الف', sku: null, kind: 'PRODUCT', isActive: true }, { id: itemB, name: 'ب', sku: null, kind: 'SERVICE', isActive: true }];
  const tables: Record<string, Row[]> = {
    priceListVersion: versions,
    price: prices,
    catalogItem: items as Row[],
    priceList: [list as Row],
  };
  const repository = (name: string) => {
    const table = tables[name] ?? [];
    return {
      find: jest.fn(async (options?: { where?: Record<string, unknown>; take?: number }) => table.filter((row) => !row.deletedAt && (!options?.where || matches(row, options.where))).slice(0, options?.take ?? table.length)),
      findOne: jest.fn(async (options?: { where?: Record<string, unknown> }) => table.find((row) => !row.deletedAt && (!options?.where || matches(row, options.where))) ?? null),
      insert: jest.fn(async (row: Row) => { table.push({ updatedAt: stamp, ...row }); return { identifiers: [{ id: row.id }] }; }),
      update: jest.fn(async (where: Record<string, unknown>, patch: Row) => {
        const hits = table.filter((row) => !row.deletedAt && matches(row, where));
        hits.forEach((row) => Object.assign(row, patch));
        return { affected: hits.length };
      }),
      softDelete: jest.fn(async (where: Record<string, unknown>) => {
        const hits = table.filter((row) => !row.deletedAt && matches(row, where));
        hits.forEach((row) => { row.deletedAt = stamp; });
        return { affected: hits.length };
      }),
      count: jest.fn(async (options?: { where?: Record<string, unknown> }) =>
        table.filter((row) => !row.deletedAt && (!options?.where || matches(row, options.where))).length),
    };
  };
  const scope = { workspaceId: 'ws', getRepository: jest.fn((name: string) => name === 'quotationCurrency' ? { find: jest.fn(async () => [{ name: 'ریال' }]) } : repository(name)), executeRawQuery: jest.fn(async () => []) };
  const orm = { executeInWorkspaceContext: jest.fn(async (work: () => unknown) => work()), runInWorkspaceTransaction: jest.fn(async (work: (value: typeof scope) => unknown) => work(scope)) };
  const permissions = { resolveRoleId: jest.fn(async () => 'role') };
  const guard = { assertScope: jest.fn(), normalizePrice: jest.fn(async () => undefined) };
  return { service: new PriceListVersionService(orm as never, permissions as never, guard as never), versions, prices, scope };
};

describe('price list version service', () => {
  it('migrates disjoint labels into one published version and leaves legacy dates untouched', async () => {
    const { service, versions, prices } = setup();
    const result = await service.dispatch('price-list-workspace', { priceListId: listId }, auth);
    expect(result).toMatchObject({ success: true, migrationReport: { status: 'COMPATIBLE_DISJOINT_LABELS', priceCount: 2 }, editable: false });
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ state: 'PUBLISHED', versionNumber: 1, name: 'نسخه ۱', effectiveFrom: null, effectiveTo: null });
    expect(prices.map((row) => row.priceListVersionId)).toEqual([versions[0]?.id, versions[0]?.id]);
    expect(prices.map((row) => [row.validFrom, row.validTo])).toEqual([[null, null], ['2026-11-29', '2026-11-29']]);
  });

  it('does not write a version when the same item has two legacy intervals', async () => {
    const { service, versions, prices } = setup({ prices: [
      { id: priceA, itemId: itemA, priceListId: listId, validFrom: null, validTo: null },
      { id: priceB, itemId: itemA, priceListId: listId, validFrom: '2026-11-29', validTo: '2026-11-29' },
    ] });
    await expect(service.dispatch('price-list-workspace', { priceListId: listId }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_VERSION_MIGRATION_CONFLICT' });
    expect(versions).toHaveLength(0);
    expect(prices.every((row) => row.priceListVersionId === undefined)).toBe(true);
  });

  it('refuses a second open draft', async () => {
    const { service, versions } = setup({ versions: [
      { id: versionId, priceListId: listId, versionNumber: 1, state: 'PUBLISHED', name: 'نسخه ۱', effectiveFrom: null, effectiveTo: null, updatedAt: stamp },
      { id: draftId, priceListId: listId, versionNumber: 2, state: 'DRAFT', name: 'نسخه ۲', effectiveFrom: null, effectiveTo: null, updatedAt: stamp },
    ], prices: [] });
    await expect(service.dispatch('price-list-version-create', { priceListId: listId, mode: 'empty', copyFromVersionId: null }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_VERSION_DRAFT_EXISTS' });
    expect(versions).toHaveLength(2);
  });

  it('replaces a draft set and refuses an empty amount before writing', async () => {
    const { service, prices } = setup({
      versions: [{ id: draftId, priceListId: listId, versionNumber: 1, state: 'DRAFT', name: 'نسخه ۱', effectiveFrom: null, effectiveTo: null, updatedAt: stamp }],
      prices: [
        { id: priceA, itemId: itemA, priceListId: listId, priceListVersionId: draftId, unitPriceExact: '10.000000', validFrom: '2026-11-29', validTo: null, updatedAt: stamp },
        { id: priceB, itemId: itemB, priceListId: listId, priceListVersionId: draftId, unitPriceExact: '20.000000', validFrom: null, validTo: null, updatedAt: stamp },
      ],
    });
    await expect(service.dispatch('price-list-version-save', { priceListId: listId, versionId: draftId, expectedUpdatedAt: stamp, rows: [{ itemId: itemA, unitPriceExact: '' }] }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_AMOUNT_REQUIRED' });
    await expect(service.dispatch('price-list-version-save', { priceListId: listId, versionId: draftId, expectedUpdatedAt: stamp, rows: [{ itemId: itemA, unitPriceExact: '0.000000' }] }, auth)).resolves.toMatchObject({ success: true, versionId: draftId });
    expect(prices.find((row) => row.id === priceA)).toMatchObject({ unitPriceExact: '0.000000', validFrom: '2026-11-29' });
    expect(prices.find((row) => row.id === priceA)?.deletedAt).toBeUndefined();
    expect(prices.find((row) => row.id === priceB)?.deletedAt).toBe(stamp);
  });

  it('publishes only with confirmation when the prior open version must close', async () => {
    const { service, versions } = setup({
      versions: [
        { id: versionId, priceListId: listId, versionNumber: 1, state: 'PUBLISHED', name: 'نسخه ۱', effectiveFrom: yesterday, effectiveTo: null, updatedAt: stamp },
        { id: draftId, priceListId: listId, versionNumber: 2, state: 'DRAFT', name: 'نسخه ۲', effectiveFrom: null, effectiveTo: null, updatedAt: stamp },
      ],
      prices: [{ id: priceA, itemId: itemA, priceListId: listId, priceListVersionId: draftId, unitPriceExact: '1.000000', validFrom: null, validTo: null }],
    });
    const body = { priceListId: listId, versionId: draftId, expectedUpdatedAt: stamp, effectiveFrom: today, effectiveTo: null };
    await expect(service.dispatch('price-list-version-publish', { ...body, expectedUpdatedAt: '2026-12-14T00:00:00.000Z', confirmTransition: true }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_VERSION_STALE' });
    expect(versions.find((row) => row.id === draftId)?.state).toBe('DRAFT');
    expect(versions.find((row) => row.id === versionId)?.effectiveTo).toBeNull();
    await expect(service.dispatch('price-list-version-publish', { ...body, confirmTransition: false }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_VERSION_TRANSITION_CONFIRM' });
    expect(versions.find((row) => row.id === versionId)?.effectiveTo).toBeNull();
    await expect(service.dispatch('price-list-version-publish', { ...body, confirmTransition: true }, auth)).resolves.toMatchObject({ success: true, effectiveFrom: today });
    expect(versions.find((row) => row.id === draftId)?.state).toBe('PUBLISHED');
    expect(versions.find((row) => row.id === versionId)?.effectiveTo).not.toBeNull();
  });

  it('refuses a patch aimed outside the explicitly reviewed draft before writing', async () => {
    const { service, prices, scope } = setup({
      versions: [
        { id: draftId, priceListId: listId, state: 'DRAFT', updatedAt: stamp },
        { id: versionId, priceListId: listId, state: 'PUBLISHED', updatedAt: stamp },
      ],
      prices: [{ id: priceA, itemId: itemA, priceListId: listId,
        priceListVersionId: versionId, unitPriceExact: '10.000000' }],
    });
    const before = JSON.stringify(prices);
    await expect(service.applyAccountingDraftPatchesInScope({
      scope: scope as never, permission: { unionOf: ['role'] }, actor: {} as never,
      versionExpectations: [{ versionId: draftId, priceListId: listId, expectedUpdatedAt: stamp }],
      patches: [{ versionId, priceListId: listId, itemId: itemA, unitPriceExact: '99.000000' }],
    })).rejects.toThrow('PRICE_VERSION_ROWS_INVALID');
    expect(JSON.stringify(prices)).toBe(before);
  });

  it('rejects duplicate item patches and invisible catalog targets before writing', async () => {
    const { service, prices, scope } = setup({
      versions: [{ id: draftId, priceListId: listId, state: 'DRAFT', updatedAt: stamp }],
      prices: [],
    });
    const patch = { versionId: draftId, priceListId: listId, itemId: itemA, unitPriceExact: '99.000000' };
    const input = { scope: scope as never, permission: { unionOf: ['role'] }, actor: {} as never,
      versionExpectations: [{ versionId: draftId, priceListId: listId, expectedUpdatedAt: stamp }] };
    await expect(service.applyAccountingDraftPatchesInScope({ ...input, patches: [patch, patch] }))
      .rejects.toThrow('PRICE_VERSION_ITEM_DUPLICATE');
    await expect(service.applyAccountingDraftPatchesInScope({
      ...input, patches: [{ ...patch, itemId: '88888888-8888-4888-8888-888888888888' }],
    })).rejects.toThrow('PRICE_ITEM_UNAVAILABLE');
    expect(prices).toHaveLength(0);
  });

});
