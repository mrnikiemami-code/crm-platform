import { hasConflictingPriceMembership, normalizePriceListCode, normalizePriceListCurrency, normalizePriceValidity, priceValidityOverlaps } from 'src/modules/quotation/services/price-list-policy';

describe('T05 price list policy', () => {
  it('normalizes workspace codes and currency', () => {
    expect(normalizePriceListCode(' wholesale-01 ')).toBe('WHOLESALE-01');
    expect(normalizePriceListCode('ｗｈｏｌｅｓａｌｅ')).toBe('WHOLESALE');
    expect(normalizePriceListCode('۱۲۵۴۴')).toBe('12544');
    expect(normalizePriceListCode('١٢٥٤٤')).toBe('12544');
    expect(normalizePriceListCurrency(' usd ')).toBe('USD');
  });
  it.each(['', 'a b', '/bad', 'A'.repeat(65), null])('refuses invalid code %s', (code) => {
    expect(() => normalizePriceListCode(code)).toThrow('PRICE_LIST_CODE_INVALID');
  });
  it.each(['', 'US', '123', 'USDD', null])('refuses invalid currency syntax %s', (code) => {
    expect(() => normalizePriceListCurrency(code)).toThrow('PRICE_LIST_CURRENCY_INVALID');
  });
  it.each(['2026-02-29', '2026-13-01', '2026-01-32', '2026-1-1', '2026-01-01T00:00:00Z', '0000-01-01'])('refuses invalid calendar day %s', (date) => {
    expect(() => normalizePriceValidity(date, null)).toThrow('PRICE_VALIDITY_DATE_INVALID');
  });
  it('permits leap days and open endpoints but not reversed ranges', () => {
    expect(normalizePriceValidity('2028-02-29', null)).toEqual({ validFrom: '2028-02-29', validTo: null });
    expect(() => normalizePriceValidity('2026-12-02', '2026-12-01')).toThrow('PRICE_VALIDITY_RANGE_INVALID');
  });
  const jan = normalizePriceValidity('2026-01-01', '2026-01-31');
  it('treats shared boundary as overlapping and adjacent days as disjoint', () => {
    expect(priceValidityOverlaps(jan, normalizePriceValidity('2026-01-31', '2026-02-01'))).toBe(true);
    expect(priceValidityOverlaps(jan, normalizePriceValidity('2026-02-01', null))).toBe(false);
    expect(priceValidityOverlaps(jan, normalizePriceValidity(null, null))).toBe(true);
  });
  it('conflicts only within the same item/list; update excludes itself', () => {
    const row = { id: 'one', itemId: 'item', priceListId: 'list', ...jan };
    expect(hasConflictingPriceMembership({ ...row, id: 'two' }, [row])).toBe(true);
    expect(hasConflictingPriceMembership(row, [row])).toBe(false);
    expect(hasConflictingPriceMembership({ ...row, id: undefined, priceListId: 'other' }, [row])).toBe(false);
    expect(hasConflictingPriceMembership({ ...row, id: undefined, itemId: 'other' }, [row])).toBe(false);
    expect(hasConflictingPriceMembership({ ...row, id: undefined }, [row])).toBe(true);
  });
});
