import { type AccountingAdapter } from 'src/domain/accounting/adapter-contract';

export const MAX_OBSERVED_STORES = 100;
export const INVENTORY_READ_BUDGET_MS = 25_000;
export type InventoryStoreObservation = {
  externalStorageId: string;
  storeName: string;
  quantity: number | null;
  state: 'OBSERVED' | 'UNAVAILABLE';
};
export type InventoryObservation = {
  version: '1';
  externalItemId: string;
  capturedAt: string;
  state: 'OBSERVED' | 'PARTIAL' | 'UNAVAILABLE' | 'UNSUPPORTED';
  stores: InventoryStoreObservation[];
};

// Invoke only after the existing server authority has authorized the connection
// and item. Never infer store identity from list order or a positional array.
// No persistence or vendor writes are performed here.
export async function observeVerifiedInventory(
  adapter: Pick<AccountingAdapter, 'listStores' | 'readStockByStore'>,
  externalItemId: string,
  now: () => Date = () => new Date(),
): Promise<InventoryObservation> {
  const result = (state: InventoryObservation['state'], stores: InventoryStoreObservation[] = []): InventoryObservation =>
    ({ version: '1', externalItemId, capturedAt: now().toISOString(), state, stores });
  if (!adapter.listStores || !adapter.readStockByStore) return result('UNSUPPORTED');
  if (!externalItemId.trim()) return result('UNAVAILABLE');
  const deadline = Date.now() + INVENTORY_READ_BUDGET_MS;
  try {
    const listed = await adapter.listStores();
    if (!listed.ok || !Array.isArray(listed.value) || listed.value.length === 0 || listed.value.length > MAX_OBSERVED_STORES) return result('UNAVAILABLE');
    const ids = new Set<string>();
    for (const store of listed.value) {
      if (!store || typeof store.externalStorageId !== 'string' || !store.externalStorageId.trim() ||
          store.externalStorageId !== store.externalStorageId.trim() || typeof store.name !== 'string' || !store.name.trim() ||
          ids.has(store.externalStorageId)) return result('UNAVAILABLE');
      ids.add(store.externalStorageId);
    }
    const stores: InventoryStoreObservation[] = [];
    for (const store of listed.value) {
      let quantity: number | null = null;
      try {
        if (Date.now() < deadline) {
          const read = await adapter.readStockByStore(externalItemId, store.externalStorageId);
          if (read.ok && typeof read.value === 'number' && Number.isFinite(read.value)) quantity = read.value;
        }
      } catch { /* unknown must stay unknown, never zero */ }
      stores.push({ externalStorageId: store.externalStorageId, storeName: store.name, quantity, state: quantity === null ? 'UNAVAILABLE' : 'OBSERVED' });
    }
    const known = stores.filter(store => store.state === 'OBSERVED').length;
    return result(known === stores.length ? 'OBSERVED' : known === 0 ? 'UNAVAILABLE' : 'PARTIAL', stores);
  } catch {
    return result('UNAVAILABLE');
  }
}
