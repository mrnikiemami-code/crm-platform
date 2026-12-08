import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { CatalogBasePriceWriteGuardService, canonicalBasePrice } from 'src/modules/quotation/services/catalog-base-price-write-guard.service';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { CatalogBasePriceUpdateOneHook, CatalogAvailabilityDeleteOneHook, CatalogAvailabilityRestoreManyHook } from 'src/modules/quotation/query-hooks/catalog-base-price-write.pre-query.hook';

const auth = { type: 'user', workspace: { id: 'workspace-one' } } as WorkspaceAuthContext;

const setup = (row: Record<string, unknown> | null = null, active = true) => {
  const catalog = { findOne: jest.fn(async () => row) };
  const currency = { find: jest.fn(async () => active ? [{ id: 'currency-1' }] : []) };
  const scope = {
    workspaceId: 'workspace-one',
    getRepository: jest.fn((name: string) => name === 'catalogItem' ? catalog : currency),
  };
  return { guard: new CatalogBasePriceWriteGuardService(), catalog, currency, scope: scope as unknown as WorkspaceTransactionScope, getRepository: scope.getRepository };
};

describe('catalog base price guard', () => {
  it.each([
    ['۰', '0.000000'],
    ['۲٬۵۰۰٬۰۰۰', '2500000.000000'],
    ['250.50', '250.500000'],
    ['9007199254740993.123456', '9007199254740993.123456'],
    ['', null],
    [null, null],
  ])('canonicalizes %s exactly', (input, expected) => {
    expect(canonicalBasePrice(input)).toBe(expected);
  });

  it.each(['-1', '1e3', '1,00', '0.1234567', '1.2.3', 'NaN', 50])('rejects invalid price %s', (input) => {
    expect(() => canonicalBasePrice(input)).toThrow();
  });

  it('checks active workspace currency on create and preserves zero', async () => {
    const { guard, currency, scope } = setup();
    const patch = { basePriceExact: '۰', basePriceCurrencyCode: 'irr' };
    await guard.normalize(auth, patch, undefined, scope);
    expect(patch).toEqual({ basePriceExact: '0.000000', basePriceCurrencyCode: 'IRR' });
    expect(currency.find).toHaveBeenCalledWith({ where: { code: 'IRR', isActive: true }, select: { id: true } });
    expect(scope.getRepository).toHaveBeenCalledWith('quotationCurrency', { shouldBypassPermissionChecks: true });
  });

  it('rejects unconfigured or inactive currencies and does not mutate input', async () => {
    const { guard, scope } = setup(null, false);
    const patch = { basePriceExact: '2', basePriceCurrencyCode: 'USD' };
    await expect(guard.normalize(auth, patch, undefined, scope)).rejects.toThrow('BASE_PRICE_CURRENCY_INVALID');
    expect(patch.basePriceExact).toBe('2');
  });

  it('uses current currency when editing only the amount and permits clear', async () => {
    const { guard, currency, scope } = setup({ id: 'one', basePriceExact: '250.500000', basePriceCurrencyCode: 'USD' });
    const patch = { basePriceExact: '300.25' };
    await guard.normalize(auth, patch, 'one', scope);
    expect(patch.basePriceExact).toBe('300.250000');
    expect(currency.find).toHaveBeenCalledWith(expect.objectContaining({ where: { code: 'USD', isActive: true } }));
    const clear = { basePriceExact: '' };
    await guard.normalize(auth, clear, 'one', scope);
    expect(clear.basePriceExact).toBeNull();
  });

  it('refuses implicit currency reinterpretation, bulk price edits and priced merges', async () => {
    const { guard, scope } = setup({ id: 'one', basePriceExact: '100.000000', basePriceCurrencyCode: 'IRR' });
    await expect(guard.normalize(auth, { basePriceCurrencyCode: 'USD' }, 'one', scope)).rejects.toThrow('BASE_PRICE_CURRENCY_REQUIRES_AMOUNT');
    expect(() => guard.refuseBulk({ basePriceExact: '100' })).toThrow('BASE_PRICE_BULK_FORBIDDEN');
    await expect(guard.refusePricedMerge(auth, ['one'], scope)).rejects.toThrow('BASE_PRICE_MERGE_FORBIDDEN');
    expect(() => guard.refuseBulk({ name: 'unrelated' })).not.toThrow();
  });

  it('rejects application-only price writes and skips unrelated item updates', async () => {
    const { guard, scope, getRepository } = setup();
    await expect(guard.normalize({ ...auth, type: 'application' } as WorkspaceAuthContext, { basePriceExact: '5' }, undefined, scope)).rejects.toThrow('BASE_PRICE_ACTOR_REQUIRED');
    await guard.normalize(auth, { name: 'unrelated' }, 'one', scope);
    expect(getRepository).not.toHaveBeenCalled();
  });
});

describe('T06 catalog mutation transaction boundary', () => {
  it('requires the matching transaction before normalizing or changing availability', async () => {
    const { guard, scope, getRepository } = setup();
    const update = new CatalogBasePriceUpdateOneHook(guard);
    const remove = new CatalogAvailabilityDeleteOneHook(guard);
    const restore = new CatalogAvailabilityRestoreManyHook(guard);
    for (const hook of [update, remove, restore]) {
      expect(hook.transactionLockKeys).toEqual(['quotation-currency-catalog']);
    }
    await expect(update.execute(auth, 'catalogItem', { id: 'one', data: { isActive: false } })).rejects.toThrow('PRICE_TRANSACTION_REQUIRED');
    await expect(remove.execute(auth, 'catalogItem', { id: 'one' }, { ...scope, workspaceId: 'other' })).rejects.toThrow('PRICE_TRANSACTION_REQUIRED');
    await expect(update.execute(auth, 'catalogItem', { id: 'one', data: { isActive: false } }, scope)).resolves.toMatchObject({ data: { isActive: false } });
    await expect(remove.execute(auth, 'catalogItem', { id: 'one' }, scope)).resolves.toEqual({ id: 'one' });
    expect(getRepository).not.toHaveBeenCalled();
  });
});
