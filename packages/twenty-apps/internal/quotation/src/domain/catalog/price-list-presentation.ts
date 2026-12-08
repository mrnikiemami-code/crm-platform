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
export const priceListAmountText = (exact: string, locale: string): string => {
  if (isPersianLocale(locale)) return formatExactDecimalForPeople(exact);
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(exact);
  if (!match) return exact;
  const integer = match[1].replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? grouped + '.' + fraction : grouped;
};
