import {
  formatExactAmountInput,
  getFinancialTextFieldKind,
  parseExactAmountInput,
} from '@/object-record/record-field/ui/utils/financialTextField';

describe('exact financial input', () => {
  it('round trips Persian grouping and all six decimal places without floating point', () => {
    const raw = '۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۳٫۱۲۳۴۵۶';
    const result = parseExactAmountInput(raw, true);
    expect(result).toEqual({ valid: true, value: '9007199254740993.123456' });
    if (result.valid && result.value !== null) {
      expect(formatExactAmountInput(result.value, 'fa-IR')).toBe(raw);
    }
    expect(formatExactAmountInput('250000.000000', 'fa-IR')).toBe('۲۵۰٬۰۰۰');
  });

  it('preserves zero, optional blanks and rejects incomplete or malformed required amounts', () => {
    expect(parseExactAmountInput('۰', true)).toEqual({ valid: true, value: '0.000000' });
    expect(parseExactAmountInput('', false)).toEqual({ valid: true, value: null });
    for (const value of ['', '۱٬۲', '-1', '1.0000001', '1e3', '1.']) {
      expect(parseExactAmountInput(value, true)).toEqual({ valid: false });
    }
  });

  it('does not override ordinary text fields', () => {
    expect(getFinancialTextFieldKind({ objectMetadataNameSingular: 'price', fieldName: 'unitPriceExact' })).toBe('amount-required');
    expect(getFinancialTextFieldKind({ objectMetadataNameSingular: 'catalogItem', fieldName: 'basePriceCurrencyCode' })).toBe('currency');
    expect(getFinancialTextFieldKind({ objectMetadataNameSingular: 'company', fieldName: 'currencyCode' })).toBeUndefined();
  });
});
