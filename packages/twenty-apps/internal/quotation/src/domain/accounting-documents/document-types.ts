export const ACCOUNTING_DOCUMENT_TYPE_IDS = [
  'QUOTATION',
  'SALES_INVOICE',
  'SALES_RETURN',
  'PURCHASE_INVOICE',
  'PURCHASE_RETURN',
  'RECEIPT',
  'PAYMENT',
] as const;

export type AccountingDocumentTypeId =
  (typeof ACCOUNTING_DOCUMENT_TYPE_IDS)[number];

export type AccountingDocumentType = {
  id: AccountingDocumentTypeId;
  // Source copy for Lingui. The renderer wraps it with msg()/useTranslate().
  labelMessage: string;
  enabled: boolean;
};

// Only quotations exist in this app. Every other row is a declared future type:
// it stays addressable by id but cannot be filtered to, fetched or created.
export const ACCOUNTING_DOCUMENT_TYPES: readonly AccountingDocumentType[] = [
  { id: 'QUOTATION', labelMessage: 'پیش‌فاکتور', enabled: true },
  { id: 'SALES_INVOICE', labelMessage: 'فاکتور فروش', enabled: false },
  { id: 'SALES_RETURN', labelMessage: 'برگشت از فروش', enabled: false },
  { id: 'PURCHASE_INVOICE', labelMessage: 'فاکتور خرید', enabled: false },
  { id: 'PURCHASE_RETURN', labelMessage: 'برگشت از خرید', enabled: false },
  { id: 'RECEIPT', labelMessage: 'رسید دریافت', enabled: false },
  { id: 'PAYMENT', labelMessage: 'رسید پرداخت', enabled: false },
];

const TYPE_BY_ID = new Map<string, AccountingDocumentType>(
  ACCOUNTING_DOCUMENT_TYPES.map((type) => [type.id, type]),
);

export const isAccountingDocumentTypeId = (
  value: string,
): value is AccountingDocumentTypeId => TYPE_BY_ID.has(value);

export const findAccountingDocumentType = (
  id: string,
): AccountingDocumentType | undefined => TYPE_BY_ID.get(id);

export const enabledAccountingDocumentTypes = (): AccountingDocumentType[] =>
  ACCOUNTING_DOCUMENT_TYPES.filter((type) => type.enabled);
