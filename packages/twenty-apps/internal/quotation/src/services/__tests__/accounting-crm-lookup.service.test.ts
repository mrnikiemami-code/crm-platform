import { describe, expect, it, vi } from 'vitest';

import { loadCrmItemIndex } from 'src/services/accounting-crm-lookup.service';

const node = (index: number, sku = 'sku-' + index) => ({
  id: 'item-' + index, name: 'item ' + index, sku,
});
const page = (rows: Record<string, unknown>[], next: string | null = null) => ({
  catalogItems: {
    edges: rows.map((entry) => ({ node: entry })),
    pageInfo: { hasNextPage: next !== null, endCursor: next },
  },
});

describe('bounded CRM mapping lookup', () => {
  it('reads all identities in the union of 100 SKU keys and 100 linked IDs, including later duplicate SKU matches', async () => {
    const skus = Array.from({ length: 100 }, (_, i) => 'sku-' + i);
    const ids = Array.from({ length: 100 }, (_, i) => 'item-' + (100 + i));
    const first = Array.from({ length: 100 }, (_, i) => node(i));
    const second = Array.from({ length: 99 }, (_, i) => node(i + 100));
    second.push(node(199, 'sku-0'));
    const execute = vi.fn(async (query: string) =>
      query.includes('after:') ? page(second) : page(first, 'page-2'));
    const index = await loadCrmItemIndex({ skus, ids }, { execute });
    expect(index.byId.size).toBe(200);
    expect(index.bySku.get('sku-0')?.map((item) => item.id)).toEqual(['item-0', 'item-199']);
    expect(index.byId.get('item-199')?.sku).toBe('sku-0');
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[1][0]).toContain('after: "page-2"');
  });

  it('refuses missing pagination metadata, repeated records and stalled cursors rather than suggesting creation from partial results', async () => {
    const keys = { skus: ['sku-0'], ids: [] };
    await expect(loadCrmItemIndex(keys, {
      execute: async () => ({ catalogItems: { edges: [] } }),
    })).rejects.toThrow('Incomplete CRM item matching page');
    await expect(loadCrmItemIndex(keys, {
      execute: async () => page([node(0)], 'same'),
    })).rejects.toThrow('Unexpected or repeated CRM item match');
    let count = 0;
    await expect(loadCrmItemIndex(keys, {
      execute: async () => page([node(count++, 'sku-0')], 'same'),
    })).rejects.toThrow('Incomplete CRM item matching history');
    expect(count).toBe(2);
  });

  it('does not show a known price from an incomplete nested price history', async () => {
    const index = await loadCrmItemIndex({ skus: ['sku-0'], ids: [] }, {
      execute: async () => ({
        ...page([{
          ...node(0),
          prices: {
            edges: [{ node: { unitPriceExact: '100', priceList: { id: 'default' } } }],
            pageInfo: { hasNextPage: true, endCursor: 'more' },
          },
        }]),
        priceLists: { edges: [{ node: { id: 'default' } }] },
      }),
    });
    expect(index.byId.get('item-0')?.priceMicros).toBeNull();
  });
});
