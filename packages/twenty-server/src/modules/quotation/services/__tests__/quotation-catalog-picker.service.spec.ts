import { QuotationCatalogPickerService } from 'src/modules/quotation/services/quotation-catalog-picker.service';

const id = '00000000-0000-4000-8000-000000000001';
const listId = '00000000-0000-4000-8000-000000000002';
const priceId = '00000000-0000-4000-8000-000000000003';
const row = { id, name: 'Item', kind: 'PRODUCT', sku: null, unit: 'unit',
  unitRecordId: null, description: null, isActive: true, basePriceExact: '1000000.000000', basePriceCurrencyCode: 'IRR' };
const member = { id: priceId, itemId: id, priceListId: listId, unitPriceExact: '800000.000000', validFrom: null, validTo: null };

const visibleMember = { priceId, memberItem: id, memberList: listId, memberAmount: member.unitPriceExact, memberFrom: null, memberTo: null };
const setup = (rows = [row], members = [member], lists: Record<string, unknown>[] = []) => {
  const query = { select: jest.fn().mockReturnThis(), addSelect: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(), take: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue(rows) };
  const createQueryBuilder = jest.fn(() => query);
  const getRepository = jest.fn((name: string) => ({
    createQueryBuilder,
    findOne: jest.fn(async () => name === 'priceList' ? {
      id: listId, code: 'WHOLESALE', isActive: true, currencyCode: 'IRR', validFrom: null, validTo: null,
    } : null),
    find: jest.fn(async () => name === 'price' ? members : name === 'priceList' ? lists : []),
  }));
  const scope = { workspaceId: 'workspace', getRepository, executeRawQuery: jest.fn() };
  const orm = { executeInWorkspaceContext: jest.fn(async (work: () => unknown) => work()),
    runInWorkspaceTransaction: jest.fn(async (work: (s: typeof scope) => unknown) => work(scope)) };
  const permissions = { resolveRoleId: jest.fn(async () => 'role') };
  return { query, scope, orm, permissions, service: new QuotationCatalogPickerService(orm as never, permissions as never) };
};
const actor = { type: 'user' } as never;

describe('T06 native quotation catalog page', () => {
  it('reads only active catalog items for base mode; no default-list query', async () => {
    const { service, scope, query } = setup();
    expect(await service.page({ priceListId: null, pageSize: 10 }, actor)).toMatchObject({
      success: true, items: [{ id, unitPriceExact: '1000000.000000', selectedPriceId: null, priceAvailable: true }],
    });
    expect(scope.getRepository).toHaveBeenCalledWith('catalogItem', { unionOf: ['role'] });
    expect(scope.getRepository).not.toHaveBeenCalledWith('priceList', expect.anything());
    expect(query.andWhere).toHaveBeenCalledWith('item.isActive = :active', { active: true });
    expect(query.take).toHaveBeenCalledWith(11);
  });

  it('joins named list membership and filters validity/search before limiting', async () => {
    const { service, query } = setup([{ ...row, ...visibleMember } as typeof row]);
    expect(await service.page({ priceListId: listId, search: 'ITEM', pageSize: 10 }, actor)).toMatchObject({
      success: true, items: [{ id, unitPriceExact: '800000.000000', selectedPriceId: priceId }],
    });
    expect(query.innerJoin).toHaveBeenCalledWith('member.item', 'item');
    expect(query.where).toHaveBeenCalledWith('member.priceListId = :listId', { listId });
    expect(query.andWhere).toHaveBeenCalledWith(expect.stringContaining('member.validFrom'), expect.anything());
    expect(query.andWhere).toHaveBeenCalledWith(expect.stringContaining('strpos'), { term: 'item' });
    expect(query.andWhere.mock.invocationCallOrder[query.andWhere.mock.invocationCallOrder.length - 1]).toBeLessThan(query.take.mock.invocationCallOrder[0]);
  });

  it('fails closed on hidden or visible overlapping membership', async () => {
    const { service } = setup([{ ...row, ...visibleMember } as typeof row], [member, { ...member, id: 'other' }]);
    expect(await service.page({ priceListId: listId }, actor)).toMatchObject({ success: false, code: 'PRICE_LIST_UNAVAILABLE' });
  });

  it('distinguishes zero from absent base price', async () => {
    const { service } = setup([{ ...row, basePriceExact: '0.000000' }]);
    expect(await service.page({}, actor)).toMatchObject({ success: true, items: [{ priceAvailable: true, unitPriceExact: '0.000000' }] });
    const absent = setup([{ ...row, basePriceExact: null as unknown as string }]);
    expect(await absent.service.page({}, actor)).toMatchObject({ success: true, items: [{ priceAvailable: false, unitPriceExact: null }] });
  });

  it('rejects malformed input and application actors without reading rows', async () => {
    const { service, scope } = setup();
    expect(await service.page({ priceListId: 'invalid' }, actor)).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(await service.page({}, { type: 'application' } as never)).toMatchObject({ success: false, code: 'PERMISSION_MISSING' });
    expect(scope.getRepository).not.toHaveBeenCalled();
  });
});

describe('T06 native list options', () => {
  const valid = { id: listId, name: 'Wholesale', code: 'W', currencyCode: 'IRR', isActive: true, isDefault: true, validFrom: null, validTo: null };
  it('returns only actor-visible, active, coded, currently valid IRR choices', async () => {
    const { service, scope } = setup([], [], [
      valid,
      { ...valid, id: 'inactive', isActive: false },
      { ...valid, id: 'uncoded', code: ' ' },
      { ...valid, id: 'usd', currencyCode: 'USD' },
      { ...valid, id: 'expired', validTo: '2000-01-01' },
      { ...valid, id: 'future', validFrom: '2999-01-01' },
    ]);
    expect(await service.listOptions({ currencyCode: 'IRR' }, actor)).toMatchObject({
      success: true, options: [{ id: listId, name: 'Wholesale', isDefault: true }],
    });
    expect(scope.getRepository).toHaveBeenCalledWith('priceList', { unionOf: ['role'] });
    expect(scope.getRepository).toHaveBeenCalledWith('priceListVersion', { shouldBypassPermissionChecks: true });
  });

  it('refuses application actors, missing roles, unsupported currency and overflow', async () => {
    const { service, scope, permissions } = setup([], [], Array.from({ length: 1001 }, () => valid));
    expect(await service.listOptions({}, { type: 'application' } as never)).toMatchObject({ success: false, code: 'PERMISSION_MISSING' });
    expect(await service.listOptions({ currencyCode: 'USD' }, actor)).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    permissions.resolveRoleId.mockResolvedValueOnce(null as never);
    expect(await service.listOptions({}, actor)).toMatchObject({ success: false, code: 'PERMISSION_MISSING' });
    expect(scope.getRepository).not.toHaveBeenCalled();
    expect(await service.listOptions({}, actor)).toMatchObject({ success: false, code: 'PRICE_LIST_LIMIT' });
  });
});

describe('T06 transition price preview', () => {
  it('supports a full 200-line draft without expanding normal catalog pagination', async () => {
    const ids = Array.from({ length: 200 }, (_, index) =>
      '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'));
    const { service, query } = setup([]);
    expect(await service.transitionPreview({ itemIds: ids, currencyCode: 'IRR' }, actor)).toMatchObject({ success: true, items: [] });
    expect(query.take).toHaveBeenCalledWith(201);
    expect(await service.transitionPreview({ itemIds: [...ids, '00000000-0000-4000-8000-000000000201'], currencyCode: 'IRR' }, actor)).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(await service.page({ pageSize: 200 }, actor)).toMatchObject({ success: false, code: 'INVALID_INPUT' });
  });

  it('filters exact IDs before the limit', async () => {
    const { service, query } = setup([{ ...row, ...visibleMember } as typeof row]);
    expect(await service.transitionPreview({ itemIds: [id], priceListId: listId, currencyCode: 'IRR' }, actor)).toMatchObject({
      success: true, priceListId: listId, items: [{ id, unitPriceExact: '800000.000000' }],
    });
    expect(query.andWhere).toHaveBeenCalledWith('item.id IN (:...exactIds)', { exactIds: [id] });
    expect(query.andWhere.mock.invocationCallOrder[query.andWhere.mock.invocationCallOrder.length - 1]).toBeLessThan(query.take.mock.invocationCallOrder[0]);
  });
  it('omits missing IDs and rejects duplicates and application actors', async () => {
    const { service } = setup([]);
    expect(await service.transitionPreview({ itemIds: [id], currencyCode: 'IRR' }, actor)).toMatchObject({ success: true, items: [] });
    expect(await service.transitionPreview({ itemIds: [id, id], currencyCode: 'IRR' }, actor)).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(await service.transitionPreview({ itemIds: [id], currencyCode: 'IRR' }, { type: 'application' } as never)).toMatchObject({ success: false, code: 'PERMISSION_MISSING' });
  });
  it('refuses actor-visible amount disagreement', async () => {
    const { service } = setup([{ ...row, ...visibleMember, memberAmount: '1.000000' } as typeof row]);
    expect(await service.transitionPreview({ itemIds: [id], priceListId: listId, currencyCode: 'IRR' }, actor)).toMatchObject({ success: false, code: 'PRICE_LIST_UNAVAILABLE' });
  });
});
