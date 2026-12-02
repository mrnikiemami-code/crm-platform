import { describe, expect, it } from 'vitest';

import {
  ACCOUNTING_DOCUMENT_PAGE_SIZE,
  filterAndPageDocuments,
  type AccountingDocumentSort,
} from 'src/domain/accounting-documents/document-query';
import { type AccountingDocumentRow } from 'src/domain/accounting-documents/document-row';
import { type AccountingDocumentTypeId } from 'src/domain/accounting-documents/document-types';
import { type QuotationStatus } from 'src/domain/quotation/status';

const buildRow = (
  overrides: Partial<AccountingDocumentRow>,
): AccountingDocumentRow => ({
  id: 'row-1',
  number: '1404-0001',
  typeId: 'QUOTATION',
  status: 'DRAFT',
  customerLabel: 'شرکت الف',
  issueDateIso: '2025-12-22',
  expiryDateIso: '2026-01-21',
  issuerLabel: 'واحد فروش',
  amountExact: '100',
  currencyCode: 'IRR',
  version: null,
  isFixture: false,
  ...overrides,
});

const query = (
  rows: readonly AccountingDocumentRow[],
  overrides: Partial<{
    search: string;
    status: QuotationStatus | 'ALL';
    typeId: AccountingDocumentTypeId | 'ALL';
    sort: AccountingDocumentSort;
    page: number;
  }> = {},
) =>
  filterAndPageDocuments(rows, {
    search: '',
    status: 'ALL',
    typeId: 'ALL',
    sort: 'DATE_DESC',
    page: 1,
    ...overrides,
  });

describe('accounting document query', () => {
  const rows = [
    buildRow({ id: 'a', number: '1404-0001', customerLabel: 'شرکت الف' }),
    buildRow({
      id: 'b',
      number: '1404-0002',
      customerLabel: 'شرکت ب',
      status: 'SENT',
      issueDateIso: '2025-12-20',
      amountExact: '300',
    }),
    buildRow({
      id: 'c',
      number: '1404-0003',
      customerLabel: 'Beta Co',
      status: 'SENT',
      issueDateIso: '2025-12-21',
      amountExact: '200',
    }),
  ];

  it('matches the search against number and customer', () => {
    expect(query(rows, { search: '0002' }).rows.map((row) => row.id)).toEqual([
      'b',
    ]);
    expect(query(rows, { search: 'beta' }).rows.map((row) => row.id)).toEqual([
      'c',
    ]);
  });

  it('filters by status and type', () => {
    expect(query(rows, { status: 'SENT' }).total).toBe(2);
    expect(query(rows, { typeId: 'QUOTATION' }).total).toBe(3);
    expect(query(rows, { typeId: 'SALES_INVOICE' }).total).toBe(0);
  });

  it('sorts by date and amount in both directions', () => {
    expect(
      query(rows, { sort: 'DATE_ASC' }).rows.map((row) => row.id),
    ).toEqual(['b', 'c', 'a']);
    expect(
      query(rows, { sort: 'AMOUNT_ASC' }).rows.map((row) => row.id),
    ).toEqual(['a', 'c', 'b']);
    expect(
      query(rows, { sort: 'AMOUNT_DESC' }).rows.map((row) => row.id),
    ).toEqual(['b', 'c', 'a']);
  });

  it('pages a filtered result set', () => {
    const many = Array.from({ length: ACCOUNTING_DOCUMENT_PAGE_SIZE + 3 }, (_, index) =>
      buildRow({ id: `p-${index}`, number: `1404-${index}` }),
    );

    const first = query(many, { page: 1 });
    const second = query(many, { page: 2 });

    expect(first.rows).toHaveLength(ACCOUNTING_DOCUMENT_PAGE_SIZE);
    expect(first.pageCount).toBe(2);
    expect(second.rows).toHaveLength(3);
  });

  it('clamps an out-of-range page back into the result set', () => {
    const result = query(rows, { page: 99 });

    expect(result.page).toBe(1);
    expect(result.rows).toHaveLength(3);
  });

  it('reports an empty result without throwing', () => {
    const result = query(rows, { search: 'nothing-matches' });

    expect(result.total).toBe(0);
    expect(result.pageCount).toBe(1);
    expect(result.rows).toEqual([]);
  });
});
