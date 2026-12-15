import { resolveQuotationCatalogPrice, canonicalQuotationPrice, type QuotationPricingContext, type QuotationPricingItem, type QuotationPricingList, type QuotationPricingMember } from 'src/modules/quotation/services/quotation-price-resolution.policy';

const ctx: QuotationPricingContext = { currencyCode: 'IRR', priceListId: null, pricingDay: '2026-12-08' };
const item: QuotationPricingItem = { id: 'item', isActive: true, basePriceExact: '1000000.000000', basePriceCurrencyCode: 'IRR' };
const list: QuotationPricingList = { id: 'wh', code: 'WHOLESALE', isActive: true, currencyCode: 'IRR', validFrom: null, validTo: null };
const row: QuotationPricingMember = { id: 'p1', itemId: item.id, priceListId: list.id, unitPriceExact: '800000.000000', validFrom: '2026-12-08', validTo: '2026-12-08' };
const selected = { ...ctx, priceListId: list.id };

describe('T06 authoritative catalog price policy', () => {
  it('uses base price only when no list selected, even if a list row exists', () => {
    expect(resolveQuotationCatalogPrice(ctx, item, list, [row])).toMatchObject({ kind: 'BASE', unitPriceExact: '1000000.000000', priceListId: null, priceId: null });
  });
  it('distinguishes zero from missing; no implicit FX or list fallback', () => {
    expect(resolveQuotationCatalogPrice(ctx, { ...item, basePriceExact: '0.000000' }, list, [row])).toMatchObject({ kind: 'BASE', unitPriceExact: '0.000000' });
    expect(resolveQuotationCatalogPrice(ctx, { ...item, basePriceExact: null }, list, [row])).toEqual({ kind: 'UNAVAILABLE', reason: 'BASE_MISSING' });
    expect(resolveQuotationCatalogPrice(ctx, { ...item, basePriceCurrencyCode: 'USD' }, list, [row])).toEqual({ kind: 'UNAVAILABLE', reason: 'CURRENCY_MISMATCH' });
  });
  it('uses selected list only and honors inclusive validity', () => {
    expect(resolveQuotationCatalogPrice(selected, item, list, [row])).toMatchObject({ kind: 'LIST', unitPriceExact: '800000.000000', priceId: 'p1', priceListId: 'wh' });
    expect(resolveQuotationCatalogPrice({ ...selected, pricingDay: '2026-12-09' }, item, list, [row])).toEqual({ kind: 'UNAVAILABLE', reason: 'MEMBERSHIP_MISSING' });
    expect(resolveQuotationCatalogPrice(selected, item, list, [{ ...row, priceListId: 'other' }])).toEqual({ kind: 'UNAVAILABLE', reason: 'MEMBERSHIP_MISSING' });
  });
  it('rejects multiple simultaneously valid prices rather than ranking by latest start', () => {
    expect(resolveQuotationCatalogPrice(selected, item, list, [row, { ...row, id: 'p2', validFrom: null }])).toEqual({ kind: 'UNAVAILABLE', reason: 'MEMBERSHIP_AMBIGUOUS' });
  });
  it('rejects unavailable list, inactive item and wrong currency', () => {
    for (const invalid of [{ ...list, isActive: false }, { ...list, code: null }, { ...list, validTo: '2026-12-07' }, { ...list, id: 'other' }]) {
      expect(resolveQuotationCatalogPrice(selected, item, invalid, [row])).toEqual({ kind: 'UNAVAILABLE', reason: 'LIST_UNAVAILABLE' });
    }
    expect(resolveQuotationCatalogPrice(selected, { ...item, isActive: false }, list, [row])).toEqual({ kind: 'UNAVAILABLE', reason: 'ITEM_INACTIVE' });
    expect(resolveQuotationCatalogPrice(selected, item, { ...list, currencyCode: 'USD' }, [row])).toEqual({ kind: 'UNAVAILABLE', reason: 'CURRENCY_MISMATCH' });
  });
  it('sells the one published version that covers the day and ignores drafts and list dates', () => {
    const version = { id: 'v1', priceListId: list.id, state: 'PUBLISHED', effectiveFrom: '2026-12-01', effectiveTo: null };
    const draft = { id: 'v2', priceListId: list.id, state: 'DRAFT', effectiveFrom: null, effectiveTo: null };
    const member = { ...row, validFrom: null, validTo: null, priceListVersionId: 'v1', unitPriceExact: '0.000000' };
    expect(resolveQuotationCatalogPrice(selected, item, { ...list, validTo: '2000-01-01' }, [member], [version, draft])).toMatchObject({
      kind: 'LIST', unitPriceExact: '0.000000', priceId: 'p1', priceListVersionId: 'v1', validFrom: null,
    });
    expect(resolveQuotationCatalogPrice({ ...selected, pricingDay: '2026-11-01' }, item, list, [member], [version])).toEqual({ kind: 'UNAVAILABLE', reason: 'MEMBERSHIP_MISSING' });
    expect(resolveQuotationCatalogPrice(selected, item, list, [member], [version, { ...version, id: 'v3' }])).toEqual({ kind: 'UNAVAILABLE', reason: 'MEMBERSHIP_AMBIGUOUS' });
    expect(resolveQuotationCatalogPrice(selected, item, list, [row])).toMatchObject({ kind: 'LIST', priceId: 'p1' });
  });
  it('preserves exact large amounts and rejects malformed data', () => {
    expect(canonicalQuotationPrice('00012345678901234567890.123456')).toBe('12345678901234567890.123456');
    for (const invalid of ['', '-1', '1e3', '1.0000001', '1,000', '123456789012345678901']) expect(canonicalQuotationPrice(invalid)).toBeNull();
    expect(resolveQuotationCatalogPrice(selected, item, list, [{ ...row, validFrom: '2026-02-30' }])).toEqual({ kind: 'UNAVAILABLE', reason: 'INVALID_DATA' });
  });
});
