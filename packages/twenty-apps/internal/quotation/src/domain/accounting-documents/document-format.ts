import { toJalali } from 'src/domain/accounting/adapters/asan/jalali';
import {
  formatExactAmountWithCurrency,
  toPersianDigits,
} from 'src/domain/money/display-format';

const PERSIAN_LOCALE = /^fa(?:-|$)/;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const ISO_TIME = /T(\d{2}):(\d{2})/;
const DECIMAL_AMOUNT = /^(-)?(\d+)(?:\.(\d{1,6}))?$/;

export const isPersianLocale = (locale: string): boolean =>
  PERSIAN_LOCALE.test(locale);

// A stored amount may arrive as exact ASCII or already grouped by an upstream
// formatter. Normalising here keeps every consumer on the same decimal shape.
export const normalizeAmountText = (value: string): string =>
  value
    .trim()
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/\u066b/g, '.')
    .replace(/[\u066c,\u060c\s]/g, '');

const formatLatinDecimal = (exact: string): string => {
  const match = DECIMAL_AMOUNT.exec(normalizeAmountText(exact));

  if (match === null) {
    return normalizeAmountText(exact);
  }

  const negative = match[1] === '-';
  const integer = match[2].replace(/^0+(?=\d)/, '') || '0';
  const fraction = (match[3] ?? '').replace(/0+$/, '');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = negative ? '-' : '';

  return fraction === '' ? `${sign}${grouped}` : `${sign}${grouped}.${fraction}`;
};

export const amountToComparable = (exact: string): bigint => {
  const match = DECIMAL_AMOUNT.exec(normalizeAmountText(exact));

  if (match === null) {
    return 0n;
  }

  const fraction = (match[3] ?? '').padEnd(6, '0').slice(0, 6);
  const value = BigInt(`${match[2]}${fraction}`);

  return match[1] === '-' ? -value : value;
};

export const formatDocumentDate = (isoDate: string, locale: string): string => {
  const match = ISO_DAY.exec(isoDate.trim());

  if (match === null) {
    return isoDate.trim() === '' ? '—' : isoDate.trim();
  }

  const day = `${match[1]}-${match[2]}-${match[3]}`;

  if (!isPersianLocale(locale)) {
    return `${match[1]}/${match[2]}/${match[3]}`;
  }

  const jalali = toJalali(day);

  if (!jalali.ok) {
    return day;
  }

  const month = String(jalali.value.month).padStart(2, '0');
  const dayOfMonth = String(jalali.value.day).padStart(2, '0');

  return toPersianDigits(`${jalali.value.year}/${month}/${dayOfMonth}`);
};

export const formatDocumentDateTime = (
  isoDateTime: string,
  locale: string,
): string => {
  const date = formatDocumentDate(isoDateTime, locale);
  const time = ISO_TIME.exec(isoDateTime);

  if (time === null) {
    return date;
  }

  const clock = `${time[1]}:${time[2]}`;

  return `${date} ${isPersianLocale(locale) ? toPersianDigits(clock) : clock}`;
};

export const formatDocumentAmount = (
  exact: string,
  currencyCode: string,
  locale: string,
): string => {
  const normalized = normalizeAmountText(exact);

  if (normalized === '') {
    return '—';
  }

  if (isPersianLocale(locale)) {
    return formatExactAmountWithCurrency(normalized, currencyCode);
  }

  const code = currencyCode.trim() === '' ? 'IRR' : currencyCode.trim();

  return `${formatLatinDecimal(normalized)} ${code}`;
};
