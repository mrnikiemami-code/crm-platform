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


describe('Mock proforma registration and independent report', () => {
  const description = 'پیش‌فاکتور نمونه [CRM:operation-1]';
  const input = {
    description,
    payload: { CustomerID: 101, Description: description,
      FactorDetails: [{ ProductID: 1001, Count: 2, Price: 450000, StorageID: 90 }] },
  };
  const seed = (fault: 'COMMIT_THEN_TIMEOUT' | 'TIMEOUT_BEFORE_COMMIT') => {
    const client = memoryClient();
    client.store.set('acct-mock-catalog:v1:conn-document', {
      items: [], parties: [], nextDocumentNumber: 500, faults: { registerProforma: fault },
    });
    const adapter = () => new MockAccountingAdapter({ durable: { connectionId: 'conn-document', client } });
    return { client, adapter };
  };
  it('keeps the committed document and the counter even when the response is lost', async () => {
    const { client, adapter } = seed('COMMIT_THEN_TIMEOUT');
    expect(await adapter().registerProforma(input)).toMatchObject({ ok: false, refusal: { code: 'TIMEOUT' } });
    expect(await adapter().listRecentProformas(100)).toEqual({
      ok: true, value: [{ externalDocumentId: '500', customerExternalId: '101', description,
        rows: [{ externalItemId: '1001', quantity: 2, observedPrice: 450000, storageId: '90' }] }],
    });
    const stored = await loadMockDurableCatalog({ client, connectionId: 'conn-document' });
    expect(stored?.nextDocumentNumber).toBe(501);
    expect(stored?.faults).toEqual({});
    expect(await new MockAccountingAdapter({ durable: { connectionId: 'other', client } }).listRecentProformas(100))
      .toEqual({ ok: true, value: [] });
  });
  it('consumes a before-commit fault without recording a document or advancing the counter', async () => {
    const { client, adapter } = seed('TIMEOUT_BEFORE_COMMIT');
    expect(await adapter().registerProforma(input)).toMatchObject({ ok: false, refusal: { code: 'TIMEOUT' } });
    expect(await adapter().listRecentProformas(100)).toEqual({ ok: true, value: [] });
    expect((await loadMockDurableCatalog({ client, connectionId: 'conn-document' }))?.nextDocumentNumber).toBe(500);
    expect(await adapter().registerProforma(input)).toMatchObject({ ok: true, value: { documentNumber: '500' } });
  });
});
