import { describe, expect, it } from 'vitest';
import { priceListDirection, priceListDateText, priceListAmountText, priceVersionPeriodText, priceVersionVisual } from 'src/domain/catalog/price-list-presentation';

describe('T05 price-list bidi and exact display', () => {
  it.each(['fa-IR','ar-SA','he-IL','ur-PK','az-Arab','ckb-IQ'])('resolves RTL %s', locale => expect(priceListDirection(locale)).toBe('rtl'));
  it.each(['en-US','fr-FR','az-Latn','fa-Latn'])('resolves LTR %s', locale => expect(priceListDirection(locale)).toBe('ltr'));
  it('preserves exact significant decimals without rounding or numeric coercion', () => {
    expect(priceListAmountText('2500000.000000','fa-IR')).toBe('۲٬۵۰۰٬۰۰۰');
    expect(priceListAmountText('12.345678','fa-IR')).toBe('۱۲٫۳۴۵۶۷۸');
    expect(priceListAmountText('12345678901234567890.123456','en-US')).toBe('12,345,678,901,234,567,890.123456');
    expect(priceListAmountText('0.000000','fa-IR')).toBe('۰');
  });
  it('names a draft without dates and a published interval from the version, not the price', () => {
    const draft = { state: 'DRAFT' as const, effectiveFrom: null, effectiveTo: null };
    expect(priceVersionVisual(draft, '2026-12-15')).toBe('draft');
    expect(priceVersionPeriodText(draft, 'fa-IR')).toBe('تاریخ اعتبار هنگام انتشار تعیین می‌شود');
    expect(priceVersionVisual({ state: 'PUBLISHED', effectiveFrom: '2026-12-20', effectiveTo: null }, '2026-12-15')).toBe('scheduled');
    expect(priceVersionVisual({ state: 'PUBLISHED', effectiveFrom: '2026-12-01', effectiveTo: '2026-12-10' }, '2026-12-15')).toBe('ended');
  });
  it('formats the same ISO calendar day without mutating storage', () => {
    expect(priceListDateText('2026-03-21','fa-IR')).toBe('۱۴۰۵/۰۱/۰۱');
    expect(priceListDateText('2026-03-21','en-US')).toBe('2026/03/21');
    expect(priceListDateText(null,'fa-IR')).toBe('—');
  });
});
