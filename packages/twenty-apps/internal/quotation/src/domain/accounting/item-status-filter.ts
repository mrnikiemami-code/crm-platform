import { type ItemImportDecision, type ItemImportRow } from 'src/domain/accounting/import-plan';

// The status buttons of the accounting catalog grid. The server applies them to the whole
// classified result (after search and CRM matching) before cutting a page, so a status that
// only occurs on page 41 is still found and the pager counts the filtered rows.
export type ItemStatusFilter = 'ALL' | 'NEEDS_ACTION' | 'UNLINKED' | 'DUPLICATE';

export const ITEM_STATUS_FILTERS: readonly ItemStatusFilter[] = ['ALL', 'NEEDS_ACTION', 'UNLINKED', 'DUPLICATE'];

export const isItemStatusFilter = (value: unknown): value is ItemStatusFilter =>
  typeof value === 'string' && (ITEM_STATUS_FILTERS as readonly string[]).includes(value);

export const matchesItemStatusFilter = (decision: ItemImportDecision, filter: ItemStatusFilter): boolean => {
  if (filter === 'ALL') return true;
  if (filter === 'DUPLICATE') return decision === 'DUPLICATE_REMOTE_CODE';
  if (filter === 'UNLINKED') return decision !== 'IN_SYNC';
  return decision === 'DUPLICATE_REMOTE_CODE' || decision === 'LINK_AMBIGUOUS' || decision === 'REMOTE_CHANGED';
};

// Whether a snapshot row needs the CRM lookup before the filter can decide on it. A duplicate
// code is settled by the snapshot alone, and a row without a link can never become IN_SYNC;
// skipping those keeps a filtered request inside the application API budget.
export const itemStatusFilterNeedsCrm = (
  row: Pick<ItemImportRow, 'decision' | 'existingLinkId'>,
  filter: ItemStatusFilter,
): boolean => {
  if (filter === 'ALL' || filter === 'DUPLICATE' || row.decision === 'DUPLICATE_REMOTE_CODE') return false;
  if (filter === 'UNLINKED') return row.existingLinkId !== null;
  return true;
};
