// Presentation only: the original wire keys remain unchanged in the mapping contract.
export const accountingPriceLabel = (kind: string, position: number | null): string => {
  const number = position === null ? '—' : position.toLocaleString('fa-IR');
  switch (kind) {
    case 'SellPrice': return 'قیمت فروش اصلی';
    case 'SalesPrice': return 'قیمت فروش تکمیلی ' + number;
    case 'SalesPrice10': return 'قیمت فروش از فهرست ده‌گانه ' + number;
    default: return 'قیمت شناسایی‌نشده';
  }
};

// Format exact decimal text without Number conversion or loss of precision.
export const displayAccountingPrice = (value: string | null): string => {
  if (value === null || !/^\d+(?:\.\d+)?$/.test(value)) return '—';
  const [whole, fraction] = value.split('.');
  const decimals = fraction?.replace(/0+$/, '') ?? '';
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '٬') + (decimals ? '٫' + decimals : '');
  return grouped.replace(/\d/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
};
