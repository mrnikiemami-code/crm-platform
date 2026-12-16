import { describe, expect, it, vi } from 'vitest';
import { observeVerifiedInventory } from 'src/domain/accounting/verified-inventory-observation';
import { accepted, refused } from 'src/domain/shared/result';

describe('T08-B verified store observation', () => {
  const now = () => new Date('2026-12-16T00:00:00Z');
  const stores = [{ externalStorageId: '90', name: 'انبار مرکزی' }, { externalStorageId: '7', name: 'انبار دوم' }];
  it('uses explicit store identity and preserves zero vs unavailable', async () => {
    const readStockByStore = vi.fn(async (_item: string, store: string) => store === '90' ? accepted(0) : refused('UNAVAILABLE', 'unavailable'));
    const result = await observeVerifiedInventory({ listStores: async () => accepted(stores), readStockByStore }, '123', now);
    expect(readStockByStore.mock.calls).toEqual([['123', '90'], ['123', '7']]);
    expect(result).toMatchObject({ state: 'PARTIAL', capturedAt: '2026-12-16T00:00:00.000Z', stores: [
      { externalStorageId: '90', quantity: 0, state: 'OBSERVED' },
      { externalStorageId: '7', quantity: null, state: 'UNAVAILABLE' },
    ] });
  });
  it('refuses duplicate stores before any stock read', async () => {
    const readStockByStore = vi.fn(async () => accepted(1));
    const result = await observeVerifiedInventory({ listStores: async () => accepted([stores[0], stores[0]]), readStockByStore }, '123', now);
    expect(result.state).toBe('UNAVAILABLE');
    expect(readStockByStore).not.toHaveBeenCalled();
  });
  it('does not infer unsupported capability or silently replace exceptions with zero', async () => {
    expect((await observeVerifiedInventory({}, '123', now)).state).toBe('UNSUPPORTED');
    const result = await observeVerifiedInventory({ listStores: async () => accepted(stores), readStockByStore: async () => { throw Error('offline'); } }, '123', now);
    expect(result.state).toBe('UNAVAILABLE');
    expect(result.stores.map(store => store.quantity)).toEqual([null, null]);
  });
});
