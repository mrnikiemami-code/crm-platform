import { amountToComparable } from 'src/domain/accounting-documents/document-format';
import { type AccountingDocumentRow } from 'src/domain/accounting-documents/document-row';
import { type AccountingDocumentTypeId } from 'src/domain/accounting-documents/document-types';
import { type QuotationStatus } from 'src/domain/quotation/status';

export const ACCOUNTING_DOCUMENT_PAGE_SIZE = 8;

export type AccountingDocumentSort =
  | 'DATE_DESC'
  | 'DATE_ASC'
  | 'AMOUNT_DESC'
  | 'AMOUNT_ASC';

export type AccountingDocumentQuery = {
  search: string;
  status: QuotationStatus | 'ALL';
  typeId: AccountingDocumentTypeId | 'ALL';
  sort: AccountingDocumentSort;
  page: number;
  pageSize?: number;
};

export type AccountingDocumentQueryResult = {
  rows: AccountingDocumentRow[];
  total: number;
  page: number;
  pageCount: number;
};

const matchesSearch = (
  row: AccountingDocumentRow,
  needle: string,
): boolean =>
  needle === '' ||
  row.number.toLowerCase().includes(needle) ||
  row.customerLabel.toLowerCase().includes(needle);

const compareRows = (
  left: AccountingDocumentRow,
  right: AccountingDocumentRow,
  sort: AccountingDocumentSort,
): number => {
  const direction = sort.endsWith('_ASC') ? 1 : -1;

  if (sort.startsWith('AMOUNT')) {
    const leftAmount = amountToComparable(left.amountExact);
    const rightAmount = amountToComparable(right.amountExact);

    if (leftAmount === rightAmount) {
      return 0;
    }

    return leftAmount < rightAmount ? -direction : direction;
  }

  if (left.issueDateIso === right.issueDateIso) {
    return 0;
  }

  return left.issueDateIso < right.issueDateIso ? -direction : direction;
};

export const filterAndPageDocuments = (
  rows: readonly AccountingDocumentRow[],
  query: AccountingDocumentQuery,
): AccountingDocumentQueryResult => {
  const needle = query.search.trim().toLowerCase();

  const filtered = rows.filter(
    (row) =>
      matchesSearch(row, needle) &&
      (query.status === 'ALL' || row.status === query.status) &&
      (query.typeId === 'ALL' || row.typeId === query.typeId),
  );

  const sorted = [...filtered].sort((left, right) =>
    compareRows(left, right, query.sort),
  );
  const pageSize = Math.max(
    1,
    Math.floor(query.pageSize ?? ACCOUNTING_DOCUMENT_PAGE_SIZE),
  );
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(Math.max(1, Math.floor(query.page)), pageCount);
  const start = (page - 1) * pageSize;

  return {
    rows: sorted.slice(start, start + pageSize),
    total: sorted.length,
    page,
    pageCount,
  };
};
