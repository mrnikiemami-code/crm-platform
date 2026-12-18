import { describe, expect, it } from 'vitest';

import { MockAccountingAdapter } from 'src/domain/accounting/adapters/mock/mock-adapter';
import {
  loadMockDurableCatalog,
  type MockDurableCatalogClient,
} from 'src/domain/accounting/adapters/mock/mock-durable-catalog';

const memoryClient = (): MockDurableCatalogClient & {
  store: Map<string, unknown>;
} => {
  const store = new Map<string, unknown>();

  return {
    store,
    get: async (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
    },
  };
};

describe('durable mock catalog across independent adapters', () => {
  it('makes createItem visible to a later adapter sharing the same KV', async () => {
    const client = memoryClient();
    const first = new MockAccountingAdapter({
      items: [],
      durable: { connectionId: 'conn-durable', client },
    });

    const created = await first.createItem({
      externalItemId: '9001',
      code: '9001',
      name: 'کالای پایدار',
      secondaryName: null,
      sellPriceUnits: 125000,
      salesPriceUnits: [125000, 0, 0],
    });

    expect(created).toMatchObject({ ok: true });

    const second = new MockAccountingAdapter({
      items: [],
      durable: { connectionId: 'conn-durable', client },
    });
    const listed = await second.listItems();

    expect(listed).toMatchObject({ ok: true });
    expect(listed.ok && listed.value).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: '9001',
          name: 'کالای پایدار',
          sellPriceUnits: 125000,
        }),
      ]),
    );

    const stored = await loadMockDurableCatalog({
      client,
      connectionId: 'conn-durable',
    });
    expect(stored?.items.some((row) => row.code === '9001')).toBe(true);
  });

  it('isolates catalogs by connection id', async () => {
    const client = memoryClient();
    const writer = new MockAccountingAdapter({
      items: [],
      durable: { connectionId: 'conn-a', client },
    });
    await writer.createItem({
      externalItemId: '7001',
      code: '7001',
      name: 'A only',
      secondaryName: null,
      sellPriceUnits: 1,
      salesPriceUnits: [],
    });

    const other = new MockAccountingAdapter({
      items: [],
      durable: { connectionId: 'conn-b', client },
    });
    const listed = await other.listItems();
    expect(listed.ok && listed.value.some((row) => row.code === '7001')).toBe(
      false,
    );
  });
});

describe('vendor-side fixture faults', () => {
  const input = {
    externalItemId: '9101',
    code: '9101',
    name: 'کالای خطا',
    secondaryName: null,
    sellPriceUnits: 10,
    salesPriceUnits: [],
  };

  const seeded = (faults: Record<string, string>) => {
    const client = memoryClient();
    client.store.set('acct-mock-catalog:v1:conn-fault', {
      items: [],
      parties: [],
      nextDocumentNumber: 500,
      faults,
    });
    return client;
  };

  it('commits the write, loses the answer and fires only once', async () => {
    const client = seeded({ createItem: 'COMMIT_THEN_TIMEOUT' });
    const adapter = new MockAccountingAdapter({ durable: { connectionId: 'conn-fault', client } });

    expect(await adapter.createItem(input)).toMatchObject({ ok: false, refusal: { code: 'TIMEOUT' } });

    const stored = await loadMockDurableCatalog({ client, connectionId: 'conn-fault' });
    expect(stored?.items.map((row) => row.code)).toEqual(['9101']);
    expect(stored?.faults).toEqual({});
    expect(client.store.get('acct-mock-catalog:v1:conn-fault')).not.toHaveProperty('faults');
  });

  it('times out before committing without recording the write', async () => {
    const client = seeded({ createItem: 'TIMEOUT_BEFORE_COMMIT', updateParty: 'COMMIT_THEN_TIMEOUT' });
    const adapter = new MockAccountingAdapter({ durable: { connectionId: 'conn-fault', client } });

    expect(await adapter.createItem(input)).toMatchObject({ ok: false, refusal: { code: 'TIMEOUT' } });

    const stored = await loadMockDurableCatalog({ client, connectionId: 'conn-fault' });
    expect(stored?.items).toEqual([]);
    expect(stored?.faults).toEqual({ updateParty: 'COMMIT_THEN_TIMEOUT' });
  });

  it('ignores unknown fault names', async () => {
    const client = seeded({ createItem: 'DROP_DATABASE' });
    const adapter = new MockAccountingAdapter({ durable: { connectionId: 'conn-fault', client } });

    expect(await adapter.createItem(input)).toMatchObject({ ok: true });
  });
});
