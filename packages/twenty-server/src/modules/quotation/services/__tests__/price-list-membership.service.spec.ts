import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { PriceListMembershipService } from 'src/modules/quotation/services/price-list-membership.service';

const listId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';
const priceId = '33333333-3333-4333-8333-333333333333';
const updatedAt = '2026-12-08T00:00:00.000Z';
const auth = { type: 'user', workspace: { id: 'ws' }, workspaceMember: { name: { firstName: 'Test', lastName: 'Actor' } }, workspaceMemberId: 'member' } as WorkspaceAuthContext;
const list = { id: listId, code: 'WHOLESALE', name: 'عمده', currencyCode: 'USD', isActive: true };
const item = { id: itemId, name: 'Service', sku: 'S1', kind: 'SERVICE', isActive: true };
const price = { id: priceId, priceListId: listId, itemId, unitPriceExact: '12.345678', validFrom: null, validTo: null, updatedAt };
const setup = () => {
  const lists = { findOne: jest.fn(async (): Promise<typeof list | null> => list) };
  const items = { count: jest.fn(async () => 43), find: jest.fn(async () => [item]), findOne: jest.fn(async () => item) };
  const prices = { count: jest.fn(async () => 1), find: jest.fn(async () => [price]), findOne: jest.fn(async (): Promise<typeof price | null> => price), insert: jest.fn(async (row: { id: string }) => ({ identifiers: [{ id: row.id }] })), update: jest.fn(async () => ({ affected: 1 })), softDelete: jest.fn(async () => ({ affected: 1 })) };
  const repositories = { priceList: lists, catalogItem: items, price: prices };
  const getRepository = jest.fn((name: keyof typeof repositories, _permissions: unknown) => repositories[name]);
  const scope = { workspaceId: 'ws', getRepository, executeRawQuery: jest.fn(async () => []) };
  const orm = { getRepository, executeInWorkspaceContext: jest.fn(async (work: () => unknown) => work()), runInWorkspaceTransaction: jest.fn(async (work: (arg: typeof scope) => unknown) => work(scope)) };
  const permissions = { resolveRoleId: jest.fn(async (): Promise<string | null> => 'role') };
  const guard = { assertScope: jest.fn(), normalizePrice: jest.fn(async () => undefined) };
  return { service: new PriceListMembershipService(orm as never, permissions as never, guard as never), orm, permissions, guard, scope, lists, items, prices };
};
const save = { priceListId: listId, itemId, unitPriceExact: '12.345678', validFrom: null, validTo: null };
describe('T05 scoped membership actions', () => {
  it('requires signed-in actor and real role, no repository read on refusal', async () => {
    const { service, permissions, orm } = setup();
    await expect(service.dispatch('price-list-members-page', { priceListId: listId }, { type: 'application' } as WorkspaceAuthContext)).resolves.toMatchObject({ success: false, code: 'PERMISSION_MISSING' });
    permissions.resolveRoleId.mockResolvedValue(null);
    await expect(service.dispatch('price-list-members-page', { priceListId: listId }, auth)).resolves.toMatchObject({ success: false, code: 'PERMISSION_MISSING' });
    expect(orm.getRepository).not.toHaveBeenCalled();
  });
  it('queries server-side candidate pages with fixed bounded page size and role', async () => {
    const { service, items, orm } = setup();
    await expect(service.dispatch('price-list-candidates-page', { priceListId: listId, page: 2, search: 'S1' }, auth)).resolves.toMatchObject({ success: true, page: 2, total: 43, pageSize: 20 });
    expect(items.find).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 20, where: expect.arrayContaining([expect.objectContaining({ isActive: true })]) }));
    expect(orm.getRepository).toHaveBeenCalledWith('catalogItem', { unionOf: ['role'] });
  });
  it('binds every member query to list and labels only its returned page', async () => {
    const { service, prices, items } = setup();
    await expect(service.dispatch('price-list-members-page', { priceListId: listId }, auth)).resolves.toMatchObject({ success: true, rows: [{ id: priceId, item, version: updatedAt }] });
    expect(prices.find).toHaveBeenCalledWith(expect.objectContaining({ where: { priceListId: listId }, take: 20 }));
    expect(items.find).toHaveBeenCalledTimes(1);
  });
  it('normalizes and writes using the same transaction and original actor role', async () => {
    const { service, scope, guard, prices } = setup();
    await expect(service.dispatch('price-list-member-save', save, auth)).resolves.toMatchObject({ success: true });
    expect(scope.executeRawQuery).toHaveBeenNthCalledWith(1, expect.stringContaining('pg_advisory_xact_lock'), ['quotation-currency-catalog:ws']);
    expect(scope.executeRawQuery).toHaveBeenNthCalledWith(2, expect.stringContaining('pg_advisory_xact_lock'), ['quotation-price-list-catalog:ws']);
    expect(guard.normalizePrice).toHaveBeenCalledWith(auth, expect.objectContaining({ itemId, priceListId: listId, unitPriceExact: '12.345678' }), undefined, scope);
    expect(scope.getRepository).toHaveBeenCalledWith('price', { unionOf: ['role'] });
    expect(prices.insert).toHaveBeenCalledTimes(1);
  });
  it('refuses stale or wrong-list edits, and only soft-deletes the scoped price', async () => {
    const { service, prices } = setup();
    await expect(service.dispatch('price-list-member-save', { ...save, priceId, expectedVersion: '2026-01-01T00:00:00.000Z' }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_MEMBER_STALE' });
    expect(prices.update).not.toHaveBeenCalled();
    await expect(service.dispatch('price-list-member-remove', { priceListId: listId, priceId, expectedVersion: updatedAt }, auth)).resolves.toMatchObject({ success: true, priceId });
    expect(prices.softDelete).toHaveBeenCalledWith({ id: priceId, priceListId: listId });
    expect(prices.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: priceId, priceListId: listId } }));
    prices.findOne.mockResolvedValue(null);
    await expect(service.dispatch('price-list-member-remove', { priceListId: listId, priceId, expectedVersion: updatedAt }, auth)).resolves.toMatchObject({ success: false, code: 'PRICE_MEMBER_STALE' });
    expect(prices.softDelete).toHaveBeenCalledTimes(1);
  });
});
