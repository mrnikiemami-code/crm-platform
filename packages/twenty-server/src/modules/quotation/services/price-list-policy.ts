// T05 domain policy. No persistence or permission bypass here.
// Inclusive calendar-day intervals; null denotes an unbounded endpoint.
export type PriceValidity = { validFrom: string | null; validTo: string | null };

export const normalizePriceListCode = (value: unknown): string => {
  const code = typeof value === 'string' ? value.trim().normalize('NFKC').toUpperCase()
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))) : '';
  if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(code)) {
    throw new Error('PRICE_LIST_CODE_INVALID');
  }
  return code;
};

export const normalizePriceListCurrency = (value: unknown): string => {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(code)) throw new Error('PRICE_LIST_CURRENCY_INVALID');
  return code;
};

export const normalizePriceValidityDate = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('PRICE_VALIDITY_DATE_INVALID');
  }
  const date = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || value.startsWith('0000')) {
    throw new Error('PRICE_VALIDITY_DATE_INVALID');
  }
  return value;
};

export const normalizePriceValidity = (from: unknown, to: unknown): PriceValidity => {
  const validFrom = normalizePriceValidityDate(from);
  const validTo = normalizePriceValidityDate(to);
  if (validFrom !== null && validTo !== null && validFrom > validTo) {
    throw new Error('PRICE_VALIDITY_RANGE_INVALID');
  }
  return { validFrom, validTo };
};

export const priceValidityOverlaps = (left: PriceValidity, right: PriceValidity): boolean => {
  const a = normalizePriceValidity(left.validFrom, left.validTo);
  const b = normalizePriceValidity(right.validFrom, right.validTo);
  return (a.validTo === null || b.validFrom === null || a.validTo >= b.validFrom)
    && (b.validTo === null || a.validFrom === null || b.validTo >= a.validFrom);
};

export type PriceMembership = PriceValidity & { id?: string; itemId: string; priceListId: string };

// Compare only prices of the same item in the same list. Call with authoritative
// live rows, including staged rows in the same write; update excludes itself.
// This predicate is NOT a uniqueness/concurrency guarantee: the writer must
// serialize competing operations or enforce the invariant at persistence.
export const hasConflictingPriceMembership = (
  candidate: PriceMembership,
  existing: readonly PriceMembership[],
): boolean => {
  normalizePriceValidity(candidate.validFrom, candidate.validTo);
  return existing.some((row) =>
    (candidate.id === undefined || row.id !== candidate.id)
    && row.itemId === candidate.itemId
    && row.priceListId === candidate.priceListId
    && priceValidityOverlaps(candidate, row),
  );
};
