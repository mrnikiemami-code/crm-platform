import { classifyLegacyPriceIntervals, planPriceListPublication, validateBulkPriceRows } from 'src/modules/quotation/services/price-list-version-policy';

const itemA = '22222222-2222-4222-8222-222222222222';
const itemB = '33333333-3333-4333-8333-333333333333';

describe('price list version policy', () => {
  it('keeps disjoint legacy labels in one classification and refuses an item that appears twice', () => {
    expect(classifyLegacyPriceIntervals([
      { id: 'p1', itemId: itemA, validFrom: null, validTo: null },
      { id: 'p2', itemId: itemB, validFrom: '2026-11-29', validTo: '2026-11-29' },
    ])).toMatchObject({ status: 'COMPATIBLE_DISJOINT_LABELS', priceCount: 2, reason: null });
    expect(classifyLegacyPriceIntervals([
      { id: 'p1', itemId: itemA, validFrom: null, validTo: null },
      { id: 'p2', itemId: itemA, validFrom: '2026-11-29', validTo: '2026-11-29' },
    ])).toMatchObject({ status: 'CONFLICT', reason: 'ITEM_IN_MULTIPLE_INTERVALS' });
    expect(classifyLegacyPriceIntervals([
      { id: 'p1', itemId: itemA, validFrom: null, validTo: null },
      { id: 'p2', itemId: itemA, validFrom: null, validTo: null },
    ])).toMatchObject({ status: 'CONFLICT', reason: 'DUPLICATE_ITEM' });
  });

  it('closes one open prior, refuses other overlaps, and flags a gap', () => {
    const prior = { id: 'v1', versionNumber: 1, effectiveFrom: '2026-12-01', effectiveTo: null };
    expect(planPriceListPublication({ today: '2026-12-15', effectiveFrom: '2026-12-15', effectiveTo: null, published: [prior] })).toMatchObject({
      ok: true, closeVersionId: 'v1', closeEffectiveTo: '2026-12-14',
    });
    expect(planPriceListPublication({ today: '2026-12-15', effectiveFrom: '2026-12-15', effectiveTo: null, published: [{ ...prior, effectiveTo: '2026-12-20' }] })).toEqual({
      ok: false, code: 'PRICE_VERSION_OVERLAP',
    });
    expect(planPriceListPublication({ today: '2026-12-15', effectiveFrom: '2026-12-20', effectiveTo: '2026-12-25', published: [{ ...prior, effectiveTo: '2026-12-16' }] })).toMatchObject({
      ok: true, gapBefore: true, gapAfter: true,
    });
  });

  it('refuses an empty amount, a duplicate item and an unbounded replace set', () => {
    expect(validateBulkPriceRows([{ itemId: itemA, unitPriceExact: '' }])).toEqual({ ok: false, code: 'PRICE_AMOUNT_REQUIRED' });
    expect(validateBulkPriceRows([{ itemId: itemA, unitPriceExact: '0' }])).toMatchObject({ ok: true, rows: [{ unitPriceExact: '0.000000' }] });
    expect(validateBulkPriceRows([{ itemId: itemA, unitPriceExact: '1.000000' }, { itemId: itemA.toUpperCase(), unitPriceExact: '2.000000' }])).toEqual({
      ok: false, code: 'PRICE_VERSION_ITEM_DUPLICATE',
    });
    expect(validateBulkPriceRows(Array.from({ length: 2001 }, () => ({ itemId: itemA, unitPriceExact: '1.000000' })))).toEqual({
      ok: false, code: 'PRICE_VERSION_TOO_LARGE',
    });
  });
});
