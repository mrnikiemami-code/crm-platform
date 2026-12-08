import { normalizePriceValidity, normalizePriceValidityDate } from 'src/modules/quotation/services/price-list-policy';

export type QuotationPricingContext = {
  currencyCode: string;
  priceListId: string | null;
  pricingDay: string;
};
type DateValue = string | Date | null;
export type QuotationPricingItem = { id: string; isActive: boolean; basePriceExact: string | null; basePriceCurrencyCode: string | null };
export type QuotationPricingList = { id: string; code: string | null; isActive: boolean; currencyCode: string; validFrom: DateValue; validTo: DateValue };
export type QuotationPricingMember = { id: string; itemId: string; priceListId: string; unitPriceExact: string; validFrom: DateValue; validTo: DateValue };
export type QuotationPriceResolution =
  | { kind: 'BASE'; itemId: string; currencyCode: string; pricingDay: string; unitPriceExact: string; priceListId: null; priceId: null; validFrom: null }
  | { kind: 'LIST'; itemId: string; currencyCode: string; pricingDay: string; unitPriceExact: string; priceListId: string; priceId: string; validFrom: string | null }
  | { kind: 'UNAVAILABLE'; reason: 'ITEM_INACTIVE' | 'BASE_MISSING' | 'CURRENCY_MISMATCH' | 'LIST_UNAVAILABLE' | 'MEMBERSHIP_MISSING' | 'MEMBERSHIP_AMBIGUOUS' | 'INVALID_DATA' };

const unavailable = (reason: Extract<QuotationPriceResolution, { kind: 'UNAVAILABLE' }>['reason']): QuotationPriceResolution => ({ kind: 'UNAVAILABLE', reason });
const dayStamp = (value: DateValue): string | null =>
  normalizePriceValidityDate(value instanceof Date ? value.toISOString().slice(0, 10) : value);
const current = (from: DateValue, to: DateValue, day: string): boolean => {
  const range = normalizePriceValidity(dayStamp(from), dayStamp(to));
  return (range.validFrom === null || range.validFrom <= day) && (range.validTo === null || range.validTo >= day);
};

// Exact stored decimals only; never use Number, rounding, FX, or blank-as-zero.
export const canonicalQuotationPrice = (value: string | null): string | null => {
  if (typeof value !== 'string') return null;
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value);
  if (!match) return null;
  const whole = match[1].replace(/^0+(?=\d)/, '');
  return whole.length <= 20 ? whole + '.' + (match[2] ?? '').padEnd(6, '0') : null;
};

// Pure server policy. Callers must supply authoritative, complete live rows
// for the exact item/list pair under the appropriate permissions and locks.
// No list means BASE only, never legacy isDefault or another list.
// A selected list admits only its single valid member; ambiguity fails closed.
export const resolveQuotationCatalogPrice = (
  context: QuotationPricingContext,
  item: QuotationPricingItem,
  list: QuotationPricingList | null,
  members: readonly QuotationPricingMember[],
): QuotationPriceResolution => {
  try {
    const day = normalizePriceValidityDate(context.pricingDay);
    if (!day || !/^[A-Z]{3}$/.test(context.currencyCode)) return unavailable('INVALID_DATA');
    if (!item.isActive) return unavailable('ITEM_INACTIVE');
    if (context.priceListId === null) {
      if (item.basePriceExact === null) return unavailable('BASE_MISSING');
      if (item.basePriceCurrencyCode !== context.currencyCode) return unavailable('CURRENCY_MISMATCH');
      const amount = canonicalQuotationPrice(item.basePriceExact);
      if (amount === null) return unavailable('INVALID_DATA');
      return { kind: 'BASE', itemId: item.id, currencyCode: context.currencyCode, pricingDay: day, unitPriceExact: amount, priceListId: null, priceId: null, validFrom: null };
    }
    if (!list || list.id !== context.priceListId || !list.isActive || !list.code?.trim() || !current(list.validFrom, list.validTo, day)) return unavailable('LIST_UNAVAILABLE');
    if (list.currencyCode !== context.currencyCode) return unavailable('CURRENCY_MISMATCH');
    const valid = members.filter(row => row.itemId === item.id && row.priceListId === list.id && current(row.validFrom, row.validTo, day));
    if (!valid.length) return unavailable('MEMBERSHIP_MISSING');
    if (valid.length !== 1) return unavailable('MEMBERSHIP_AMBIGUOUS');
    const chosen = valid[0];
    const amount = canonicalQuotationPrice(chosen.unitPriceExact);
    if (amount === null || !chosen.id) return unavailable('INVALID_DATA');
    return { kind: 'LIST', itemId: item.id, currencyCode: context.currencyCode, pricingDay: day, unitPriceExact: amount, priceListId: list.id, priceId: chosen.id, validFrom: dayStamp(chosen.validFrom) };
  } catch {
    return unavailable('INVALID_DATA');
  }
};
