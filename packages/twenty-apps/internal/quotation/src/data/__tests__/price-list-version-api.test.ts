import { describe, expect, it } from 'vitest';

import { parsePriceListWorkspace } from 'src/data/price-list-version-api';

const listId = '11111111-1111-4111-8111-111111111111';
const versionId = '22222222-2222-4222-8222-222222222222';
const itemId = '33333333-3333-4333-8333-333333333333';
const priceId = '44444444-4444-4444-8444-444444444444';
const workspace = {
  success: true,
  today: '2026-12-15',
  pageSize: 20,
  list: { id: listId, name: 'پیش‌فرض', code: 'IRR-DEFAULT', currencyCode: 'IRR', currencyName: 'ریال', isActive: true },
  migrationReport: { status: 'COMPATIBLE_DISJOINT_LABELS', priceCount: 378, reason: null },
  currentVersionId: versionId,
  editable: false,
  counts: { total: 1, priced: 1, missing: 0 },
  versions: [{ id: versionId, versionNumber: 1, name: 'نسخه ۱', state: 'PUBLISHED', effectiveFrom: null, effectiveTo: null, updatedAt: '2026-12-15T00:00:00.000Z' }],
  rows: [{ id: priceId, itemId, item: { id: itemId, name: 'کالا', sku: null, kind: 'PRODUCT' }, unitPriceExact: '0.000000' }],
};

describe('price list workspace response', () => {
  it('keeps the migration report and an exact zero', () => {
    expect(parsePriceListWorkspace(workspace, listId)).toMatchObject({
      migrationReport: { status: 'COMPATIBLE_DISJOINT_LABELS', priceCount: 378 },
      rows: [{ unitPriceExact: '0.000000' }],
    });
  });

  it('rejects a partial page size that could hide rows from a replace-set save', () => {
    expect(() => parsePriceListWorkspace({ ...workspace, pageSize: 5000 }, listId)).toThrow();
    expect(() => parsePriceListWorkspace({ ...workspace, rows: [{ ...workspace.rows[0], unitPriceExact: '' }] }, listId)).toThrow();
  });
});
