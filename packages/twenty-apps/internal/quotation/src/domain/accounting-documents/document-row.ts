import {
  isAccountingDocumentTypeId,
  type AccountingDocumentTypeId,
} from 'src/domain/accounting-documents/document-types';
import { normalizeAmountText } from 'src/domain/accounting-documents/document-format';
import {
  isQuotationStatus,
  type QuotationStatus,
} from 'src/domain/quotation/status';

export type AccountingDocumentRow = {
  id: string;
  number: string;
  typeId: AccountingDocumentTypeId;
  status: QuotationStatus;
  customerLabel: string;
  issueDateIso: string;
  expiryDateIso: string;
  issuerLabel: string;
  amountExact: string;
  currencyCode: string;
  version: number | null;
  isFixture: boolean;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readText = (
  record: Record<string, unknown>,
  keys: readonly string[],
): string => {
  for (const key of keys) {
    const value = record[key];

    if (typeof value === 'string' && value.trim() !== '') {
      return value.trim();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  return '';
};

const readVersion = (record: Record<string, unknown>): number | null => {
  const value = record.version;

  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);

    return Number.isInteger(parsed) ? parsed : null;
  }

  return null;
};

// The list route is read defensively. A row without an id or a known lifecycle
// status is dropped instead of being given a fabricated identity that a later
// action would send to the server. A missing number stays empty: the renderer
// owns the draft label, so no synthetic "#1" can be mistaken for a real one.
export const mapAccountingDocumentRecord = (
  value: unknown,
): AccountingDocumentRow | null => {
  const record = asRecord(value);

  if (record === null) {
    return null;
  }

  const id = readText(record, ['id', 'recordId', 'quotationId']);

  if (id === '') {
    return null;
  }

  const statusText = readText(record, ['status']);

  if (!isQuotationStatus(statusText)) {
    return null;
  }

  const typeText = readText(record, ['typeId', 'type', 'documentType']);
  const typeId =
    typeText === ''
      ? 'QUOTATION'
      : isAccountingDocumentTypeId(typeText)
        ? typeText
        : null;

  if (typeId === null) {
    return null;
  }

  const number = readText(record, [
    'number',
    'quotationNumber',
    'quotationNumberLabel',
    'documentNumber',
  ]);
  const customerLabel = readText(record, [
    'customerLabel',
    'customerName',
    'partyName',
  ]);
  const issueDateIso = readText(record, [
    'issueDate',
    'date',
    'issuedAt',
    'createdAt',
    'sentAt',
  ]);
  const expiryDateIso = readText(record, [
    'expiresAt',
    'expiryDate',
    'validUntil',
    'paymentDueDate',
  ]);
  const issuerLabel = readText(record, [
    'issuerLegalName',
    'issuerName',
    'issuerLabel',
  ]);
  const amountExact = normalizeAmountText(
    readText(record, ['amountExact', 'totalExact', 'amount', 'total']),
  );
  const currencyCode =
    readText(record, ['currencyCode', 'currency']) || 'IRR';

  return {
    id,
    number,
    typeId,
    status: statusText,
    customerLabel,
    issueDateIso,
    expiryDateIso,
    issuerLabel,
    amountExact,
    currencyCode,
    version: readVersion(record),
    isFixture: false,
  };
};
