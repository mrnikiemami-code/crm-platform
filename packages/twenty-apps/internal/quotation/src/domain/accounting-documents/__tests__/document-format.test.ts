import { describe, expect, it } from 'vitest';

import {
  amountToComparable,
  formatDocumentAmount,
  formatDocumentDate,
  formatDocumentDateTime,
  isPersianLocale,
  normalizeAmountText,
} from 'src/domain/accounting-documents/document-format';

const PERSIAN_THOUSANDS = '\u066c';
const PERSIAN_DECIMAL = '\u066b';

describe('accounting document formatting', () => {
  it('detects the Persian locale by prefix', () => {
    expect(isPersianLocale('fa-IR')).toBe(true);
    expect(isPersianLocale('fa')).toBe(true);
    expect(isPersianLocale('en')).toBe(false);
  });

  it('normalizes Persian digits and separators to a comparable decimal', () => {
    expect(normalizeAmountText(' ۱٬۲۳۴٫۵ ')).toBe('1234.5');
    expect(normalizeAmountText('1,234.5')).toBe('1234.5');
    expect(normalizeAmountText('')).toBe('');
  });

  it('compares exact amounts without floating point drift', () => {
    expect(amountToComparable('100')).toBe(100000000n);
    expect(amountToComparable('100.5')).toBe(100500000n);
    expect(amountToComparable('-1')).toBe(-1000000n);
  });

  it('formats dates in the Jalali calendar for Persian and Gregorian otherwise', () => {
    expect(formatDocumentDate('2025-10-07', 'fa-IR')).toBe('۱۴۰۴/۰۷/۱۵');
    expect(formatDocumentDate('2025-12-22', 'fa-IR')).toBe('۱۴۰۴/۱۰/۰۱');
    expect(formatDocumentDate('2025-10-07', 'en')).toBe('2025/10/07');
  });

  it('keeps an unparseable date visible instead of hiding it', () => {
    expect(formatDocumentDate('not-a-date', 'fa-IR')).toBe('not-a-date');
    expect(formatDocumentDate('', 'fa-IR')).toBe('—');
  });

  it('formats date-time values with a local time', () => {
    expect(formatDocumentDateTime('2025-12-22T13:45:00Z', 'fa-IR')).toBe(
      '۱۴۰۴/۱۰/۰۱ ۱۳:۴۵',
    );
    expect(formatDocumentDateTime('2025-12-22T13:45:00Z', 'en')).toBe(
      '2025/12/22 13:45',
    );
    expect(formatDocumentDateTime('2025-12-22', 'en')).toBe('2025/12/22');
  });

  it('formats exact amounts with grouping and currency', () => {
    expect(formatDocumentAmount('120000000', 'IRR', 'fa-IR')).toBe(
      `۱۲۰${PERSIAN_THOUSANDS}۰۰۰${PERSIAN_THOUSANDS}۰۰۰ ریال`,
    );
    expect(formatDocumentAmount('1234.500000', 'IRR', 'fa-IR')).toBe(
      `۱${PERSIAN_THOUSANDS}۲۳۴${PERSIAN_DECIMAL}۵ ریال`,
    );
    expect(formatDocumentAmount('120000000', 'IRR', 'en')).toBe(
      '120,000,000 IRR',
    );
    expect(formatDocumentAmount('1234.500000', 'IRR', 'en')).toBe(
      '1,234.5 IRR',
    );
  });

  it('renders a placeholder for a missing amount', () => {
    expect(formatDocumentAmount('', 'IRR', 'en')).toBe('—');
  });
});
