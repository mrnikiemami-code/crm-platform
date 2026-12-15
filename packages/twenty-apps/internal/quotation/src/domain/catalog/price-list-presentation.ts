import { formatDocumentDate, isPersianLocale } from 'src/domain/accounting-documents/document-format';
import { formatExactDecimalForPeople } from 'src/domain/money/display-format';

// Direction follows the actual locale script, not a fixed FA/EN switch.
const RTL_SCRIPTS = new Set(['Arab', 'Hebr', 'Thaa', 'Nkoo', 'Adlm', 'Syrc', 'Samr', 'Mand', 'Rohg']);
export const priceListDirection = (locale: string): 'rtl' | 'ltr' => {
  try {
    return RTL_SCRIPTS.has(new Intl.Locale(locale.replace(/_/g, '-')).maximize().script ?? '') ? 'rtl' : 'ltr';
  } catch {
    return /^(fa|ar|he|ur|ps|dv|yi|sd|ug|ckb)(?:[-_]|$)/i.test(locale) ? 'rtl' : 'ltr';
  }
};

// Dates are display-only. The native host calendar edits Gregorian ISO dates;
// never convert a display string back to a stored value.
export const priceListDateText = (value: string | null, locale: string): string =>
  value === null ? '—' : formatDocumentDate(value, locale);

// Work with string digits only. Display retains all significant stored decimal
// places; currency code is rendered in its own bidi-isolated cell.
export type PriceVersionVisual = 'draft' | 'current' | 'scheduled' | 'ended';

export const priceVersionVisual = (
  version: { state: 'DRAFT' | 'PUBLISHED'; effectiveFrom: string | null; effectiveTo: string | null },
  today: string,
): PriceVersionVisual => {
  if (version.state === 'DRAFT') return 'draft';
  if (version.effectiveFrom !== null && version.effectiveFrom > today) return 'scheduled';
  if (version.effectiveTo !== null && version.effectiveTo < today) return 'ended';
  return 'current';
};

export const priceVersionPeriodText = (
  version: { state: 'DRAFT' | 'PUBLISHED'; effectiveFrom: string | null; effectiveTo: string | null },
  locale: string,
): string => {
  if (version.state === 'DRAFT' && version.effectiveFrom === null && version.effectiveTo === null) {
    return 'تاریخ اعتبار هنگام انتشار تعیین می‌شود';
  }
  const from = priceListDateText(version.effectiveFrom, locale);
  const to = version.effectiveTo === null ? 'بدون پایان' : priceListDateText(version.effectiveTo, locale);
  return `${from} تا ${to}`;
};

export const priceListAmountText = (exact: string, locale: string): string => {
  if (isPersianLocale(locale)) return formatExactDecimalForPeople(exact);
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(exact);
  if (!match) return exact;
  const integer = match[1].replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? grouped + '.' + fraction : grouped;
};
