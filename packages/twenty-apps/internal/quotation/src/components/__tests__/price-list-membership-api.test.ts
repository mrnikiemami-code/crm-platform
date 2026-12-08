import { describe, expect, it } from 'vitest';
import { isMember, isCandidate, parsePricePage } from 'src/data/price-list-membership-api';
const list = { id: 'list-1', name: 'Wholesale', code: 'W', currencyCode: 'USD', isActive: true };
const item = { id: 'item-1', name: 'Service', sku: 'S1', kind: 'SERVICE' };
const price = { id: 'price-1', itemId: 'item-1', item, unitPriceExact: '12.345678', validFrom: null, validTo: null, version: '2026-12-08T00:00:00.000Z' };
const page = { success: true, list, rows: [price], page: 1, total: 1, pageSize: 20 };
describe('T05 price membership response validation', () => {
  it('preserves six exact decimal places and foreign currency', () => {
    expect(parsePricePage(page, list.id, isMember)).toMatchObject({ rows: [price], list });
  });
  it('rejects another list, malformed data or an unbounded page', () => {
    expect(() => parsePricePage(page, 'other', isMember)).toThrow();
    expect(() => parsePricePage({ ...page, pageSize: 100 }, list.id, isMember)).toThrow();
    expect(() => parsePricePage({ ...page, success: false }, list.id, isMember)).toThrow();
    expect(() => parsePricePage({ ...page, rows: [{ ...price, item: { ...item, id: 'other' } }] }, list.id, isMember)).toThrow();
    expect(() => parsePricePage({ ...page, rows: [{ ...price, unitPriceExact: 12.345678 }] }, list.id, isMember)).toThrow();
  });
  it('accepts bounded catalog candidates but never unknown item kinds', () => {
    expect(parsePricePage({ ...page, rows: [item] }, list.id, isCandidate).rows).toEqual([item]);
    expect(isCandidate({ ...item, kind: 'UNKNOWN' })).toBe(false);
  });
});
