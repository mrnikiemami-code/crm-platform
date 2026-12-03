import { formatExactPriceForDisplay } from '@/localization/utils/formatExactPriceForDisplay';

describe('formatExactPriceForDisplay', () => {
  it.each([
    ['2500000.000000', 'IRR', 'fa-IR', '۲٬۵۰۰٬۰۰۰'],
    ['2500000.000000', 'IRR', 'en-US', '2,500,000'],
    ['250.500000', 'USD', 'en-US', '250.50'],
    ['250.500000', 'EUR', 'fa-IR', '۲۵۰٫۵۰'],
    ['250.500000', 'KWD', 'en-US', '250.500'],
    ['1.999999', 'USD', 'en-US', '2.00'],
    ['9007199254740993.000000', 'IRR', 'en-US', '9,007,199,254,740,993'],
    ['1.123456', null, 'en-US', '1.123456'],
    ['250.500000', null, 'en-US', '250.5'],
    ['2500000.000000', undefined, 'fa-IR', '۲٬۵۰۰٬۰۰۰'],
    ['invalid', 'USD', 'en-US', 'invalid'],
  ] as const)('formats %s with currency %s in %s', (amount, currency, locale, expected) => {
    expect(formatExactPriceForDisplay(amount, currency, locale)).toBe(expected);
  });
});
