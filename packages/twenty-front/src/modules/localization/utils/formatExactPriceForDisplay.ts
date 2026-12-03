// Display only. Never pass this result into an amount input, mutation or sort.
// Price amounts are exact decimal strings; converting the amount to Number
// would lose precision for large prices.
export const formatExactPriceForDisplay = (
  amount: string,
  currencyCode: unknown,
  locale: string,
): string => {
  const match = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(amount);
  if (!match) return amount;

  const [, sign, whole, rawFraction = ''] = match;
  const code = typeof currencyCode === 'string' ? currencyCode.trim().toUpperCase() : '';
  // Missing currency (for example a restricted relation) is not evidence of IRR.
  // Preserve every significant fractional digit in that case.
  let fractionDigits = rawFraction.replace(/0+$/, '').length;
  if (/^[A-Z]{3}$/.test(code)) {
    fractionDigits = ['IRR', 'IRT', 'TMN'].includes(code)
      ? 0
      : (new Intl.NumberFormat('en', { style: 'currency', currency: code })
          .resolvedOptions().maximumFractionDigits ?? 2);
  }

  const micros = BigInt(whole) * 1000000n + BigInt(rawFraction.padEnd(6, '0'));
  const scale = 10n ** BigInt(6 - fractionDigits);
  const rounded = (micros + scale / 2n) / scale;
  const divisor = 10n ** BigInt(fractionDigits);
  const integer = rounded / divisor;
  const fraction = (rounded % divisor).toString().padStart(fractionDigits, '0');
  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const signPrefix = sign === '-' && rounded !== 0n
    ? formatter.formatToParts(-1).filter(({ type }) => type === 'minusSign' || type === 'literal').map(({ value }) => value).join('')
    : '';
  const integerText = signPrefix + formatter.format(integer);

  if (fractionDigits === 0) return integerText;

  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1)
    .find(({ type }) => type === 'decimal')?.value ?? '.';
  const digitFormatter = new Intl.NumberFormat(locale, { useGrouping: false });
  return integerText + decimal + fraction.replace(/\d/g, (digit) =>
    digitFormatter.format(Number(digit)),
  );
};
