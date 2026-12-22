import { type PartyImportRow } from 'src/domain/accounting/import-plan';
import { resolvePartyKind } from 'src/domain/accounting/party-identity';

// The filter buttons of the accounting customer grid. Like the item filter, the server applies
// them to the whole classified result (after search and CRM identity matching) before cutting
// a page, so the pager counts the filtered customers rather than the rows of one page.
export type PartyStatusFilter = 'ALL' | 'PERSON' | 'COMPANY' | 'NEEDS_PICK' | 'CONFLICT' | 'DUPLICATE' | 'LINKED';

export const PARTY_STATUS_FILTERS: readonly PartyStatusFilter[] = ['ALL', 'PERSON', 'COMPANY', 'NEEDS_PICK', 'CONFLICT', 'DUPLICATE', 'LINKED'];

export const isPartyStatusFilter = (value: unknown): value is PartyStatusFilter =>
  typeof value === 'string' && (PARTY_STATUS_FILTERS as readonly string[]).includes(value);

// For a row already classified against the CRM; the person/company kind is the one the grid shows.
export const matchesPartyStatusFilter = (
  row: Pick<PartyImportRow, 'resolvedPartyType' | 'decision' | 'conflictCode'>,
  filter: PartyStatusFilter,
): boolean => {
  if (filter === 'ALL') return true;
  if (filter === 'PERSON' || filter === 'COMPANY') return row.resolvedPartyType === filter;
  if (filter === 'CONFLICT') return (row.conflictCode ?? null) !== null;
  if (filter === 'DUPLICATE') return row.decision === 'DUPLICATE_REMOTE_CODE';
  if (filter === 'LINKED') return row.decision === 'IN_SYNC' || row.decision === 'REMOTE_CHANGED';
  return row.decision === 'NEEDS_CRM_RECORD' || row.decision === 'AMBIGUOUS_CRM_MATCH' || row.decision === 'LINK_SUGGESTED';
};

// A duplicated national or economic code is a duplicate whatever the CRM holds.
export const isDuplicateRemoteParty = (row: Pick<PartyImportRow, 'decision' | 'warnings'>): boolean =>
  row.decision === 'DUPLICATE_REMOTE_CODE' ||
  row.warnings.includes('DUPLICATE_REMOTE_NATIONAL_CODE') ||
  row.warnings.includes('DUPLICATE_REMOTE_ECONOMIC_CODE');

// The filter outcome the snapshot alone decides, or null when only the CRM identity
// classification can. Must agree with that classification: the kind comes from the row itself,
// duplicates and shared mobiles are settled before any CRM lookup, and a row without a link
// can never come back linked.
export const partyStatusFilterFromSnapshot = (row: PartyImportRow, filter: PartyStatusFilter): boolean | null => {
  if (filter === 'ALL') return true;
  if (filter === 'PERSON' || filter === 'COMPANY') return resolvePartyKind(row) === filter;
  if (isDuplicateRemoteParty(row)) return filter === 'DUPLICATE' || filter === 'CONFLICT';
  if (filter === 'DUPLICATE') return false;
  if (row.warnings.includes('DUPLICATE_REMOTE_MOBILE')) return filter === 'CONFLICT' || filter === 'NEEDS_PICK';
  if (filter === 'LINKED' && row.existingLinkId === null) return false;
  return null;
};
