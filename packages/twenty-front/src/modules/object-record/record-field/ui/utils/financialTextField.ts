// The financial columns are deliberately TEXT: never parse their amounts as Number.
export type FinancialTextFieldKind = 'amount-optional' | 'amount-required' | 'currency';

export const getFinancialTextFieldKind = ({
  objectMetadataNameSingular,
  fieldName,
}: {
  objectMetadataNameSingular?: string;
  fieldName: string;
}): FinancialTextFieldKind | undefined => {
  if (objectMetadataNameSingular === 'catalogItem') {
    if (fieldName === 'basePriceExact') return 'amount-optional';
    if (fieldName === 'basePriceCurrencyCode') return 'currency';
  }
  if (objectMetadataNameSingular === 'priceList' && fieldName === 'currencyCode') {
    return 'currency';
  }
  if (objectMetadataNameSingular === 'price' && fieldName === 'unitPriceExact') {
    return 'amount-required';
  }
  return undefined;
};

export const asciiAmountText = (value: string): string =>
  value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');

export const localizeAmountDigits = (value: string, locale: string): string =>
  /^fa(?:-|$)/i.test(locale)
    ? value.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])
        .replace(/\./g, '٫').replace(/,/g, '٬')
    : value;

export const parseExactAmountInput = (
  value: string,
  required: boolean,
): { valid: true; value: string | null } | { valid: false } => {
  const text = asciiAmountText(value.trim());
  if (text === '') return required ? { valid: false } : { valid: true, value: null };
  if (text.length > 128) return { valid: false };
  const match = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,6}))?$/.exec(text);
  if (!match) return { valid: false };
  const whole = match[1].replace(/,/g, '').replace(/^0+(?=\d)/, '');
  if (whole.length > 20) return { valid: false };
  return { valid: true, value: whole + '.' + (match[2] ?? '').padEnd(6, '0') };
};

// Display all significant digits, not the currency-rounded table display.
export const formatExactAmountInput = (
  value: string,
  locale: string,
  grouping = true,
): string => {
  const parsed = parseExactAmountInput(value, false);
  if (!parsed.valid || parsed.value === null) return value;
  const [whole, fraction] = parsed.value.split('.');
  const integral = grouping ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole;
  const significantFraction = fraction.replace(/0+$/, '');
  return localizeAmountDigits(
    integral + (significantFraction ? '.' + significantFraction : ''),
    locale,
  );
};
