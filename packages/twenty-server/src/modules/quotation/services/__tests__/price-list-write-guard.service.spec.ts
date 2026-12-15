import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { PriceListWriteGuardService } from 'src/modules/quotation/services/price-list-write-guard.service';

const auth = { type: 'user', workspace: { id: 'workspace-one' } } as WorkspaceAuthContext;
const listId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';
const priceId = '33333333-3333-4333-8333-333333333333';
const list = { id: listId, code: 'WHOLESALE', name: 'عمده', currencyCode: 'IRR', isActive: true, isDefault: false, validFrom: null, validTo: null };
const price = { id: priceId, itemId, priceListId: listId, unitPriceExact: '25.000000', validFrom: '2026-01-01', validTo: '2026-01-31' };

const setup = () => {
  const lists = { findOne: jest.fn(async () => list), find: jest.fn(async (): Promise<{ id: string }[]> => []) };
  const prices = { findOne: jest.fn(async () => price), find: jest.fn(async (): Promise<(typeof price)[]> => []), count: jest.fn(async () => 0) };
  const currency = { find: jest.fn(async (): Promise<{ id: string }[]> => [{ id: 'currency' }]) };
  const items = { findOne: jest.fn(async () => ({ id: itemId, isActive: true })) };
  const repos = { priceList: lists, price: prices, quotationCurrency: currency, catalogItem: items };
  const orm = {
    executeInWorkspaceContext: jest.fn(async (work: () => unknown) => work()),
    getRepository: jest.fn((name: keyof typeof repos) => repos[name]),
  };
  const permissions = { resolveRoleId: jest.fn(async (): Promise<string | null> => 'role') };
  return { guard: new PriceListWriteGuardService(orm as never, permissions as never), lists, prices, currency, items, orm, permissions };
};
const listInput = () => ({ code: ' wholesale ', name: ' عمده ', currencyCode: 'irr' });
const priceInput = () => ({ itemId, priceListId: listId, unitPriceExact: '۰' });

describe('T05 workspace invariant validation', () => {
  it('uses only the transaction repository when a scope is supplied', async () => {
    const { guard, orm } = setup();
    const scope = { workspaceId: 'workspace-one', getRepository: jest.fn(orm.getRepository) } as unknown as WorkspaceTransactionScope;
    await guard.normalizeList(auth, listInput(), undefined, scope);
    expect(scope.getRepository).toHaveBeenCalledWith('priceList', { shouldBypassPermissionChecks: true });
    expect(orm.executeInWorkspaceContext).not.toHaveBeenCalled();
  });
  it('refuses native relationship writes without a readable actor role', async () => {
    const { guard, orm, permissions } = setup();
    const scope = { workspaceId: 'workspace-one', getRepository: jest.fn(orm.getRepository) } as unknown as WorkspaceTransactionScope;
    permissions.resolveRoleId.mockResolvedValue(null);
    await expect(guard.normalizePrice(auth, priceInput(), undefined, scope)).rejects.toThrow('PRICE_REFERENCE_FORBIDDEN');
    expect(scope.getRepository).not.toHaveBeenCalled();
  });
  it('rejects missing or mismatched transaction scopes for native hooks', () => {
    const { guard } = setup();
    expect(() => guard.assertScope(auth)).toThrow('PRICE_TRANSACTION_REQUIRED');
    expect(() => guard.assertScope(auth, { workspaceId: 'other' } as WorkspaceTransactionScope)).toThrow('PRICE_TRANSACTION_REQUIRED');
  });
  it('normalizes list code and validates active currency in workspace', async () => {
    const { guard, currency, orm } = setup();
    const patch = listInput();
    await guard.normalizeList(auth, patch);
    expect(patch).toMatchObject({ code: 'WHOLESALE', name: 'عمده', currencyCode: 'IRR' });
    expect(currency.find).toHaveBeenCalledWith({ where: { code: 'IRR', isActive: true }, select: { id: true }, take: 2 });
    expect(orm.executeInWorkspaceContext).toHaveBeenCalledWith(expect.any(Function), auth);
  });
  it.each([undefined, null, '', '   '])('refuses missing list code %s distinctly', async (code) => {
    const { guard, lists } = setup();
    await expect(guard.normalizeList(auth, { ...listInput(), code })).rejects.toThrow('PRICE_LIST_CODE_REQUIRED');
    expect(lists.find).not.toHaveBeenCalled();
  });
  it('distinguishes malformed code and reversed dates from duplicate code', async () => {
    const { guard } = setup();
    await expect(guard.normalizeList(auth, { ...listInput(), code: 'bad code' })).rejects.toThrow('PRICE_LIST_CODE_INVALID');
    await expect(guard.normalizeList(auth, { ...listInput(), validFrom: '2026-12-20', validTo: '2026-12-19' })).rejects.toThrow('PRICE_VALIDITY_RANGE_INVALID');
  });
  it('refuses direct price management and independent list validity changes', async () => {
    const { guard } = setup();
    expect(() => guard.refuseDirectPriceWrite()).toThrow('PRICE_WORKSPACE_REQUIRED');
    await expect(guard.normalizeList(auth, { ...listInput(), validFrom: '2026-12-20' })).rejects.toThrow('PRICE_WORKSPACE_REQUIRED');
    await expect(guard.normalizeList(auth, { validTo: '2026-12-20' }, listId)).rejects.toThrow('PRICE_WORKSPACE_REQUIRED');
  });
  it('rejects reused code including removed lists', async () => {
    const { guard, lists } = setup();
    lists.find.mockResolvedValue([{ id: listId }]);
    await expect(guard.normalizeList(auth, listInput())).rejects.toThrow('PRICE_LIST_CODE_DUPLICATE');
    expect(lists.find).toHaveBeenCalledWith({ where: { code: 'WHOLESALE' }, withDeleted: true, select: { id: true }, take: 2 });
  });
  it('rejects inactive currency and preserves legacy default', async () => {
    const { guard, currency } = setup();
    currency.find.mockResolvedValue([]);
    await expect(guard.normalizeList(auth, listInput())).rejects.toThrow('PRICE_LIST_CURRENCY_INVALID');
    await expect(guard.normalizeList(auth, { ...listInput(), isDefault: true })).rejects.toThrow('PRICE_LIST_DEFAULT_IMMUTABLE');
  });
  it('refuses currency reinterpretation after any membership history', async () => {
    const { guard, prices } = setup();
    prices.count.mockResolvedValue(1);
    await expect(guard.normalizeList(auth, { currencyCode: 'USD' }, listId)).rejects.toThrow('PRICE_LIST_CURRENCY_IN_USE');
    expect(prices.count).toHaveBeenCalledWith({ where: { priceListId: listId }, withDeleted: true });
  });
  it('preserves explicit zero and refuses blank price', async () => {
    const { guard } = setup();
    const patch = priceInput();
    await guard.normalizePrice(auth, patch);
    expect(patch.unitPriceExact).toBe('0.000000');
    await expect(guard.normalizePrice(auth, { ...priceInput(), unitPriceExact: '' })).rejects.toThrow('PRICE_AMOUNT_REQUIRED');
  });
  it('refuses overlapping membership but permits adjacent interval and self update', async () => {
    const { guard, prices } = setup();
    prices.find.mockResolvedValue([price]);
    await expect(guard.normalizePrice(auth, { ...priceInput(), validFrom: '2026-01-31' })).rejects.toThrow('PRICE_VALIDITY_OVERLAP');
    await expect(guard.normalizePrice(auth, { ...priceInput(), validFrom: '2026-02-01' })).resolves.toBeUndefined();
    await expect(guard.normalizePrice(auth, { unitPriceExact: '30' }, priceId)).resolves.toBeUndefined();
  });
  it('refuses moving existing price to another membership and application-only mutation', async () => {
    const { guard, orm } = setup();
    await expect(guard.normalizePrice(auth, { itemId: listId }, priceId)).rejects.toThrow('PRICE_MEMBERSHIP_IMMUTABLE');
    orm.getRepository.mockClear();
    await expect(guard.normalizeList({ type: 'application' } as WorkspaceAuthContext, listInput())).rejects.toThrow('PRICE_ACTOR_REQUIRED');
    expect(orm.getRepository).not.toHaveBeenCalled();
  });
});
