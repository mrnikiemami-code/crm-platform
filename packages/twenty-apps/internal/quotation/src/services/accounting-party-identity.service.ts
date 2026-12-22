import { createHash } from 'node:crypto';
import { type GraphqlValue, toGraphqlLiteral } from 'src/data/graphql-literal';
import { RecordApiError, executeRecordGraphql } from 'src/data/record-api';
import {
  normalizeIranMobile,
  normalizeNationalCode,
  normalizePartyName,
  normalizeEconomicCode,
  partyNationalIdentity,
  partyIdentityConflict,
  resolvePartyKind,
  partyDisplayName,
  type PartyIdentityAttributes,
  splitPartyPersonName,
} from 'src/domain/accounting/party-identity';
import { type PartyImportRow, type PartyMatchCandidate } from 'src/domain/accounting/import-plan';
import { isDuplicateRemoteParty } from 'src/domain/accounting/party-status-filter';

type Execute = (query: string) => Promise<Record<string, unknown>>;
type Kind = 'PERSON' | 'COMPANY';
type IdentityInput = PartyIdentityAttributes;
type Phones = {
  primaryPhoneNumber?: string;
  primaryPhoneCountryCode?: string;
  primaryPhoneCallingCode?: string;
  additionalPhones?: GraphqlValue;
};
export type CrmPartyIdentity = {
  id: string;
  partyType: Kind;
  name: string;
  nationalCode: string | null;
  updatedAt?: string | null;
  deletedAt?: string | null;
  economicCode?: string | null;
  profile?: Record<string, GraphqlValue>;
  mobile: string | null;
  phones: Phones | null;
};
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const jsonArray = (value: unknown): GraphqlValue[] => {
  if (value == null || value === '') return [];
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { throw new RecordApiError('INVALID_RESPONSE', 'Unreadable CRM contact collection'); }
  }
  if (!Array.isArray(parsed)) throw new RecordApiError('INVALID_RESPONSE', 'Unreadable CRM contact collection');
  return parsed as GraphqlValue[];
};
const unique = (values: string[]): string[] => [...new Set(values.filter(Boolean))];
const variants = (digits: string): string[] => [
  digits,
  digits.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]),
  digits.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]),
];
const mobileVariants = (mobile: string): string[] => [mobile, '0' + mobile, '+98' + mobile, '98' + mobile, '0098' + mobile].flatMap(variants);

// A bounded, targeted lookup. It never scans the CRM or assumes a name is an
// identifier. Name/phone-only candidates are surfaced as conflicts unless both
// independent values agree on a single identity with no conflicting national code.
export const loadCrmPartyIdentities = async (
  inputs: IdentityInput[],
  ids: string[] = [],
  execute: Execute = executeRecordGraphql,
  lookupMode: 'interactive' | 'snapshot-filter' = 'interactive',
): Promise<CrmPartyIdentity[]> => {
  const results = new Map<string, CrmPartyIdentity>();
  // Keep interactive/write-path lookups unchanged. Whole-snapshot filters amortize the
  // same targeted predicates over larger batches, with independent bounded ID batches.
  const batchSize = lookupMode === 'snapshot-filter' ? 100 : 25;
  const idBatchSize = lookupMode === 'snapshot-filter' ? 200 : 25;
  const distinctIds = unique(ids);
  const groups = Math.max(Math.ceil(inputs.length / batchSize), Math.ceil(distinctIds.length / idBatchSize));
  for (let group = 0; group < groups; group += 1) {
    const batch = inputs.slice(group * batchSize, (group + 1) * batchSize);
    const batchIds = distinctIds.slice(group * idBatchSize, (group + 1) * idBatchSize);
    const nationalCodes = unique(batch.flatMap((row) => {
      const code = partyNationalIdentity(row);
      return code === null ? [] : [...variants(code), row.nationalCode ?? '', row.legalNationalId ?? ''];
    }));
    const economics = unique(batch.flatMap((row) => { const code = normalizeEconomicCode(row.economicCode); return code === null ? [] : [...variants(code), row.economicCode ?? '']; }));
    const names = unique(batch.map(partyDisplayName));
    const mobiles = unique(batch.flatMap((row) => {
      const mobile = normalizeIranMobile(row.mobile);
      return mobile === null ? [] : mobileVariants(mobile);
    }));
    const queries: { kind: Kind; root: 'people' | 'companies'; fragment: (cursor: string | null) => string; cursor: string | null; seen: Set<string>; complete: boolean }[] = [];
    for (const kind of ['PERSON', 'COMPANY'] as const) {
      const root = kind === 'PERSON' ? 'people' : 'companies';
      const clauses: GraphqlValue[] = [];
      if (batchIds.length) clauses.push({ id: { in: batchIds } });
      if (nationalCodes.length) clauses.push({ nationalCode: { in: nationalCodes } });
      if (economics.length) clauses.push({ economicCode: { in: economics } });
      if (kind === 'PERSON') {
        for (const name of names) {
          const parts = splitPartyPersonName(name);
          clauses.push({ name: { firstName: { eq: parts.firstName }, lastName: { eq: parts.lastName } } });
        }
        // Preserve vendor-supplied multi-word given names instead of assuming
        // the first whitespace always separates the two CRM name components.
        for (const row of batch) {
          if (row.firstName?.trim() && row.lastName?.trim()) {
            clauses.push({ name: { firstName: { eq: row.firstName.trim() }, lastName: { eq: row.lastName.trim() } } });
          }
        }
        if (mobiles.length) clauses.push({ phones: { primaryPhoneNumber: { in: mobiles } } });
      } else {
        if (names.length) clauses.push({ name: { in: names } });
        if (mobiles.length) clauses.push({ accountingMobile: { in: mobiles } });
      }
      if (!clauses.length) continue;
      const addressFields = '{ addressStreet1 addressStreet2 addressCity addressState addressPostcode addressCountry addressLat addressLng }';
      const common = 'id updatedAt deletedAt nationalCode economicCode accountingPhone accountingSecondPhone accountingFax ' + (kind === 'PERSON' ? 'accountingAddress ' : 'address ') + addressFields;
      const fields = kind === 'PERSON'
        ? common + ' name { firstName lastName } phones { primaryPhoneNumber primaryPhoneCountryCode primaryPhoneCallingCode additionalPhones } emails { primaryEmail additionalEmails }'
        : common + ' name accountingMobile registrationNumber accountingEmail';
      queries.push({
        kind, root, cursor: null, seen: new Set<string>(), complete: false,
        fragment: (cursor) => {
          const after = cursor === null ? '' : `, after: ${toGraphqlLiteral(cursor)}`;
          return `${root}(first: 100, filter: {and: [${toGraphqlLiteral({ or: clauses })}, {or: [{deletedAt: {is: NULL}}, {deletedAt: {is: NOT_NULL}}]}]}${after}) {
            edges { node { ${fields} } }
            pageInfo { hasNextPage endCursor }
          }`;
        },
      });
    }
    for (;;) {
      const pending = queries.filter((query) => !query.complete);
      if (!pending.length) break;
      // Only combine roots for the large read-only filter. Each root advances its
      // own cursor; a short Person page must not end Company pagination (or vice versa).
      const active = lookupMode === 'snapshot-filter' ? pending : pending.slice(0, 1);
      const response = await execute(`query AccountingPartyIdentities {
        ${active.map((query) => query.fragment(query.cursor)).join('\n')}
      }`);
      for (const query of active) {
        const { kind, root, seen } = query;
        const connection = record(response[root]);
        if (connection === null || !Array.isArray(connection.edges)) {
          throw new RecordApiError('INVALID_RESPONSE', 'CRM identity lookup was incomplete');
        }
        for (const edge of connection.edges) {
          const node = record(record(edge)?.node);
          if (node === null || !text(node.id)) {
            if (lookupMode === 'snapshot-filter') throw new RecordApiError('INVALID_RESPONSE', 'CRM identity lookup returned an invalid record');
            continue;
          }
          const fullName = record(node.name);
          const phone = record(node.phones);
          const identity: CrmPartyIdentity = {
            id: text(node.id),
            partyType: kind,
            name: kind === 'PERSON' ? [text(fullName?.firstName), text(fullName?.lastName)].filter(Boolean).join(' ') : text(node.name),
            nationalCode: text(node.nationalCode) || null,
            updatedAt: text(node.updatedAt) || null,
            deletedAt: text(node.deletedAt) || null,
            economicCode: text(node.economicCode) || null,
            profile: Object.fromEntries(Object.entries(node).filter(([key]) => ['name','accountingPhone','accountingSecondPhone','accountingFax','registrationNumber','accountingEmail','address','accountingAddress','emails'].includes(key))) as Record<string, GraphqlValue>,
            mobile: kind === 'PERSON' ? text(phone?.primaryPhoneNumber) || null : text(node.accountingMobile) || null,
            phones: phone === null ? null : {
              primaryPhoneNumber: text(phone.primaryPhoneNumber),
              primaryPhoneCallingCode: text(phone.primaryPhoneCallingCode),
              primaryPhoneCountryCode: text(phone.primaryPhoneCountryCode),
              additionalPhones: jsonArray(phone.additionalPhones),
            },
          };
          results.set(kind + ':' + identity.id, identity);
        }
        const page = record(connection.pageInfo);
        if (page === null || typeof page.hasNextPage !== 'boolean') {
          if (lookupMode === 'snapshot-filter') throw new RecordApiError('INVALID_RESPONSE', 'CRM identity lookup has no complete pagination metadata');
          query.complete = true;
          continue;
        }
        if (!page.hasNextPage) {
          query.complete = true;
          continue;
        }
        const next = text(page.endCursor);
        if (!next || (lookupMode === 'snapshot-filter' && !connection.edges.length) || seen.has(next) || seen.size >= 100) {
          throw new RecordApiError('INVALID_RESPONSE', 'CRM identity lookup did not finish');
        }
        seen.add(next);
        query.cursor = next;
      }
    }
  }
  return [...results.values()];
};

// A stable connection-scoped ID protects first-create retries even without national ID.
export const stableCustomerRecordId = (connectionId: string, externalPartyId: string): string => {
  const hex = createHash('sha256').update('quotation/accounting-customer:' + JSON.stringify([connectionId, externalPartyId])).digest('hex');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16) + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
};

// Stable reasons shared by preview, planner refusals and the UI. A conflict is a review
// request with a known cause, never permission to merge or relink automatically.
export type PartyConflictReason =
  | 'PARTY_TYPE_MISMATCH'
  | 'NATIONAL_CODE_CONFLICT'
  | 'LEGAL_ID_CONFLICT'
  | 'ECONOMIC_CODE_CONFLICT'
  | 'AMBIGUOUS_MOBILE'
  | 'AMBIGUOUS_NAME'
  | 'LINKED_TARGET_MISMATCH';

export type PartyIdentityDecision =
  | { kind: 'MATCH'; target: CrmPartyIdentity }
  | { kind: 'CREATE'; partyType: Kind; nationalCode: string | null }
  | { kind: 'CONFLICT'; reason: PartyConflictReason }
  | { kind: 'DELETED_CUSTOMER' }
  | { kind: 'MISSING_IDENTITY'; reason: 'PARTY_TYPE_UNKNOWN' | 'IDENTITY_MISSING' };

export const resolvePartyIdentity = (
  remote: IdentityInput,
  crm: CrmPartyIdentity[],
  linkedId: string | null = null,
  linkedKind?: Kind,
): PartyIdentityDecision => {
  if (partyIdentityConflict(remote)) return { kind: 'CONFLICT', reason: 'PARTY_TYPE_MISMATCH' };
  const code = partyNationalIdentity(remote);
  const economic = normalizeEconomicCode(remote.economicCode);
  const kind = resolvePartyKind(remote);
  const nationalHits = crm.filter((entry) => code !== null && normalizeNationalCode(entry.nationalCode) === code);
  const economicHits = crm.filter((entry) => economic !== null && normalizeEconomicCode(entry.economicCode) === economic);
  const exact = [...new Map([...nationalHits, ...economicHits].map((entry) => [entry.partyType + ':' + entry.id, entry])).values()];
  const compatible = (target: CrmPartyIdentity): boolean =>
    (kind === null || target.partyType === kind) &&
    (code === null || !target.nationalCode || normalizeNationalCode(target.nationalCode) === code) &&
    (economic === null || !target.economicCode || normalizeEconomicCode(target.economicCode) === economic);
  const incompatibleReason = (target: CrmPartyIdentity): PartyConflictReason =>
    kind !== null && target.partyType !== kind ? 'PARTY_TYPE_MISMATCH' :
    code !== null && !!target.nationalCode && normalizeNationalCode(target.nationalCode) !== code
      ? (target.partyType === 'COMPANY' ? 'LEGAL_ID_CONFLICT' : 'NATIONAL_CODE_CONFLICT') :
    'ECONOMIC_CODE_CONFLICT';
  const nationalReason: PartyConflictReason = kind === 'COMPANY' ? 'LEGAL_ID_CONFLICT' : 'NATIONAL_CODE_CONFLICT';
  // Deleted records retain unique identity keys. Never silently restore,
  // reassign or create over them; require explicit recovery in CRM.
  if (exact.some((entry) => !!entry.deletedAt) ||
      (linkedId !== null && crm.some((entry) => entry.id === linkedId && !!entry.deletedAt))) return { kind: 'DELETED_CUSTOMER' };
  if (nationalHits.length > 1) return { kind: 'CONFLICT', reason: nationalReason };
  if (economicHits.length > 1) return { kind: 'CONFLICT', reason: 'ECONOMIC_CODE_CONFLICT' };
  if (exact.length > 1) return { kind: 'CONFLICT', reason: code !== null ? nationalReason : 'ECONOMIC_CODE_CONFLICT' };
  const incompatible = exact.find((entry) => !compatible(entry));
  if (incompatible) return { kind: 'CONFLICT', reason: incompatibleReason(incompatible) };
  if (linkedId !== null) {
    const targets = crm.filter((entry) => entry.id === linkedId && (linkedKind === undefined || entry.partyType === linkedKind));
    const target = targets[0];
    if (targets.length === 1 && !compatible(target)) return { kind: 'CONFLICT', reason: incompatibleReason(target) };
    if (targets.length !== 1 || exact.some((entry) => entry.id !== linkedId)) return { kind: 'CONFLICT', reason: 'LINKED_TARGET_MISMATCH' };
    return { kind: 'MATCH', target };
  }
  if (exact.length === 1) return { kind: 'MATCH', target: exact[0] };
  const name = normalizePartyName(partyDisplayName(remote));
  const mobile = normalizeIranMobile(remote.mobile);
  const byName = crm.filter((entry) => name !== '' && normalizePartyName(entry.name) === name);
  const byMobile = crm.filter((entry) => mobile !== null && normalizeIranMobile(entry.mobile) === mobile);
  const possible = [...new Map([...byName, ...byMobile].map((entry) => [entry.partyType + ':' + entry.id, entry])).values()];
  if (possible.length === 1) {
    const candidate = possible[0];
    if (compatible(candidate) && mobile !== null && normalizeIranMobile(candidate.mobile) === mobile &&
        name !== '' && normalizePartyName(candidate.name) === name) {
      return candidate.deletedAt ? { kind: 'DELETED_CUSTOMER' } : { kind: 'MATCH', target: candidate };
    }
  }
  if (possible.length > 0) return { kind: 'CONFLICT', reason: byMobile.length > 0 ? 'AMBIGUOUS_MOBILE' : 'AMBIGUOUS_NAME' };
  if (kind === null) return { kind: 'MISSING_IDENTITY', reason: 'PARTY_TYPE_UNKNOWN' };
  return name !== '' && (code !== null || economic !== null || !!remote.externalPartyId?.trim())
    ? { kind: 'CREATE', partyType: kind, nationalCode: code }
    : { kind: 'MISSING_IDENTITY', reason: 'IDENTITY_MISSING' };
};

export const crmPartyFields = (
  remote: IdentityInput,
  partyType: Kind,
  existing: CrmPartyIdentity | null,
): Record<string, GraphqlValue> => {
  const fields: Record<string, GraphqlValue> = {};
  const code = partyNationalIdentity(remote);
  if (code !== null && normalizeNationalCode(existing?.nationalCode) !== code) fields.nationalCode = code;
  const name = partyDisplayName(remote);
  if (partyType === 'PERSON' && (remote.firstName?.trim() || remote.lastName?.trim())) {
    const previous = record(existing?.profile?.name);
    const fallback = splitPartyPersonName(existing?.name || remote.fullName || '');
    const firstName = remote.firstName?.trim() || text(previous?.firstName) || fallback.firstName;
    const lastName = remote.lastName?.trim() || text(previous?.lastName) || fallback.lastName;
    if (existing === null || normalizePartyName(existing.name) !== normalizePartyName([firstName, lastName].filter(Boolean).join(' '))) {
      fields.name = { firstName, lastName };
    }
  } else if (name !== '' && (existing === null || normalizePartyName(existing.name) !== normalizePartyName(name))) {
    fields.name = partyType === 'PERSON' ? splitPartyPersonName(name) : name;
  }
  const economic = normalizeEconomicCode(remote.economicCode);
  if (economic !== null && normalizeEconomicCode(existing?.economicCode) !== economic) fields.economicCode = economic;
  const profile = existing?.profile ?? {};
  const setText = (key: string, value: string | null | undefined) => {
    const next = value?.trim();
    if (next && next !== text(profile[key])) fields[key] = next;
  };
  setText('accountingPhone', remote.firstPhone);
  setText('accountingSecondPhone', remote.secondPhone);
  setText('accountingFax', remote.fax);
  if (partyType === 'COMPANY') {
    setText('registrationNumber', remote.registrationNumber);
    setText('accountingEmail', remote.email);
  } else if (remote.email?.trim()) {
    const previous = record(profile.emails);
    const email = remote.email.trim();
    const primary = text(previous?.primaryEmail);
    const additional = jsonArray(previous?.additionalEmails).filter((value): value is string => typeof value === 'string');
    if (!primary) fields.emails = { primaryEmail: email, additionalEmails: additional };
    else if (primary.toLowerCase() !== email.toLowerCase() && !additional.some((value) => value.toLowerCase() === email.toLowerCase())) {
      fields.emails = { primaryEmail: primary, additionalEmails: [...additional, email] };
    }
  }
  const addressKey = partyType === 'PERSON' ? 'accountingAddress' : 'address';
  const currentAddress = record(profile[addressKey] ?? profile.address);
  const nextAddress: Record<string, GraphqlValue> = {};
  for (const key of ['addressStreet1','addressStreet2','addressCity','addressState','addressPostcode','addressCountry','addressLat','addressLng']) {
    const value = currentAddress?.[key];
    if (typeof value === 'string' || typeof value === 'number') nextAddress[key] = value;
  }
  let addressChanged = false;
  for (const [key, value] of Object.entries({ addressStreet1: remote.address, addressCity: remote.city, addressState: remote.state, addressPostcode: remote.postalCode, addressCountry: remote.country })) {
    const next = value?.trim();
    if (next && nextAddress[key] !== next) { nextAddress[key] = next; addressChanged = true; }
  }
  if (addressChanged) fields[addressKey] = nextAddress;
  const mobile = normalizeIranMobile(remote.mobile);
  if (mobile !== null && normalizeIranMobile(existing?.mobile) !== mobile) {
    if (partyType === 'COMPANY') {
      fields.accountingMobile = '0' + mobile;
    } else {
      // Keep existing additional phone entries and preserve the old primary
      // when a valid new primary arrives from accounting.
      const previous = existing?.phones;
      const additional = [...jsonArray(previous?.additionalPhones)];
      if (previous?.primaryPhoneNumber && previous.primaryPhoneCountryCode && previous.primaryPhoneCallingCode &&
          !additional.some((value) => record(value)?.number === previous.primaryPhoneNumber)) {
        additional.push({
          number: previous.primaryPhoneNumber,
          countryCode: previous.primaryPhoneCountryCode,
          callingCode: previous.primaryPhoneCallingCode,
        });
      }
      fields.phones = {
        primaryPhoneNumber: mobile,
        primaryPhoneCountryCode: 'IR',
        primaryPhoneCallingCode: '+98',
        additionalPhones: additional,
      };
    }
  }
  return fields;
};

export type PartyFieldChange = { field: string; before: string | null; after: string | null };

const displayValue = (value: GraphqlValue | undefined): string | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((entry) => displayValue(entry)).filter(Boolean).join('، ') || null;
  const composite = value as Record<string, GraphqlValue>;
  if ('firstName' in composite || 'lastName' in composite) return [displayValue(composite.firstName), displayValue(composite.lastName)].filter(Boolean).join(' ') || null;
  if ('primaryPhoneNumber' in composite) return displayValue(composite.primaryPhoneNumber);
  if ('primaryEmail' in composite) return [displayValue(composite.primaryEmail), displayValue(composite.additionalEmails)].filter(Boolean).join('، ') || null;
  return ['addressStreet1', 'addressStreet2', 'addressCity', 'addressState', 'addressPostcode', 'addressCountry']
    .map((key) => displayValue(composite[key])).filter(Boolean).join('، ') || null;
};

// Before/after of each CRM-owned field the accounting record would change. Applying it
// requires an explicit profile-update authorization; linking or refreshing never does.
export const partyProfileChanges = (remote: IdentityInput, target: CrmPartyIdentity): PartyFieldChange[] =>
  Object.entries(crmPartyFields(remote, target.partyType, target)).map(([field, after]) => {
    const before: GraphqlValue | undefined =
      field === 'name' ? target.name :
      field === 'nationalCode' ? target.nationalCode :
      field === 'economicCode' ? target.economicCode :
      field === 'phones' || field === 'accountingMobile' ? target.mobile :
      target.profile?.[field];
    return { field, before: displayValue(before), after: displayValue(after) };
  });

type PartyLinkIndex = { externalPartyId: string | null; internalPartyId: string | null; partyType?: Kind }[];

// Live links on this connection that already point at one of the suggested CRM records.
// A missed reverse link would offer a CRM record that is already mapped, so every page is read
// and a short or stalled answer is refused.
const REVERSE_LINK_IDS_PER_QUERY = 100;
const loadReverseLinks = async (connectionId: string, internalIds: string[], execute: Execute): Promise<PartyLinkIndex> => {
  const ids = unique(internalIds);
  const links: PartyLinkIndex = [];
  for (let offset = 0; offset < ids.length; offset += REVERSE_LINK_IDS_PER_QUERY) {
    const chunk = ids.slice(offset, offset + REVERSE_LINK_IDS_PER_QUERY);
    const seenCursors = new Set<string>();
    let after = '';
    for (;;) {
      const response = await execute(`query AccountingPartyReverseLinks {
        accountingPartyLinks(first: 100, filter: ${toGraphqlLiteral({ connectionId: { eq: connectionId }, internalPartyId: { in: chunk } })}${after}) {
          edges { node { externalPartyId internalPartyId partyType } }
          pageInfo { hasNextPage endCursor }
        }
      }`);
      const connection = record(response.accountingPartyLinks);
      const pageInfo = record(connection?.pageInfo);
      if (connection === null || !Array.isArray(connection.edges) || pageInfo === null || typeof pageInfo.hasNextPage !== 'boolean') {
        throw new RecordApiError('INVALID_RESPONSE', 'Accounting party links could not be read');
      }
      for (const edge of connection.edges) {
        const node = record(record(edge)?.node);
        const internalPartyId = text(node?.internalPartyId);
        if (node === null || !chunk.includes(internalPartyId)) throw new RecordApiError('INVALID_RESPONSE', 'Unexpected accounting party link');
        const partyType = text(node.partyType);
        links.push({ externalPartyId: text(node.externalPartyId) || null, internalPartyId,
          ...(partyType === 'PERSON' || partyType === 'COMPANY' ? { partyType } : {}) });
      }
      if (!pageInfo.hasNextPage) break;
      const cursor = text(pageInfo.endCursor);
      if (!cursor || !connection.edges.length || seenCursors.has(cursor) || seenCursors.size >= 1000) {
        throw new RecordApiError('INVALID_RESPONSE', 'Accounting party links could not be read completely');
      }
      seenCursors.add(cursor);
      after = `, after: ${toGraphqlLiteral(cursor)}`;
    }
  }
  return links;
};

// Each row's candidates come from the already-targeted CRM lookup, not a global
// picker query or another row's identities. Ranking is display-only; it never
// changes resolvePartyIdentity or grants permission to link a record.
const MATCH_CANDIDATES_PER_KIND = 50;
export const collectPartyMatchCandidates = (row: PartyImportRow, crm: CrmPartyIdentity[]): {
  matchCandidates: PartyMatchCandidate[];
  matchCandidatesTruncated: boolean;
} => {
  const national = partyNationalIdentity(row);
  const economic = normalizeEconomicCode(row.economicCode);
  const mobile = normalizeIranMobile(row.mobile);
  const name = normalizePartyName(partyDisplayName(row));
  const candidates = crm.flatMap((entry) => {
    if (entry.deletedAt || !entry.id || !entry.name.trim()) return [];
    const matchedBy: PartyMatchCandidate['matchedBy'] = [];
    if (national !== null && normalizeNationalCode(entry.nationalCode) === national) matchedBy.push('NATIONAL_ID');
    if (economic !== null && normalizeEconomicCode(entry.economicCode) === economic) matchedBy.push('ECONOMIC_CODE');
    if (mobile !== null && normalizeIranMobile(entry.mobile) === mobile) matchedBy.push('MOBILE');
    if (name !== '' && normalizePartyName(entry.name) === name) matchedBy.push('NAME');
    return matchedBy.length ? [{ id: entry.id, label: entry.name, partyType: entry.partyType, matchedBy }] : [];
  });
  const score = (candidate: PartyMatchCandidate) =>
    candidate.matchedBy.reduce((total, key) => total + ({ NATIONAL_ID: 8, ECONOMIC_CODE: 4, MOBILE: 2, NAME: 1 })[key], 0);
  const ranked = candidates.sort((a, b) => score(b) - score(a) || a.label.localeCompare(b.label, 'fa') || a.id.localeCompare(b.id));
  const matchCandidates = (['PERSON', 'COMPANY'] as const).flatMap((kind) =>
    ranked.filter((entry) => entry.partyType === kind).slice(0, MATCH_CANDIDATES_PER_KIND),
  );
  return { matchCandidates, matchCandidatesTruncated: ranked.length > matchCandidates.length };
};

export const enrichPartyRows = async (
  rows: PartyImportRow[],
  execute: Execute = executeRecordGraphql,
  connectionId?: string,
  knownLinks?: PartyLinkIndex,
  includeMatchCandidates = false,
  lookupMode: 'interactive' | 'snapshot-filter' = 'interactive',
): Promise<PartyImportRow[]> => {
  const eligible = rows.filter((row) => row.decision !== 'DUPLICATE_REMOTE_CODE' &&
    (row.existingLinkId !== null || resolvePartyKind(row) !== null || partyNationalIdentity(row) !== null || normalizeEconomicCode(row.economicCode) !== null || normalizeIranMobile(row.mobile) !== null));
  const crm = await loadCrmPartyIdentities(eligible, eligible.flatMap((row) => [
    ...(row.suggestedInternalPartyId ? [row.suggestedInternalPartyId] : []),
    ...(connectionId && row.externalPartyId ? [stableCustomerRecordId(connectionId, row.externalPartyId)] : []),
  ]), execute, lookupMode);
  const classify = (links: PartyLinkIndex) => rows.map((row) => {
    const classified = classifyPartyRow(row, crm, connectionId, links);
    return includeMatchCandidates && (classified.decision === 'AMBIGUOUS_CRM_MATCH' || classified.decision === 'NEEDS_CRM_RECORD')
      ? { ...classified, ...collectPartyMatchCandidates(row, crm) }
      : classified;
  });
  const firstPass = classify(knownLinks ?? []);
  if (knownLinks !== undefined || !connectionId) return firstPass;
  const suggested = firstPass.filter((row) => row.decision === 'LINK_SUGGESTED' && row.suggestedInternalPartyId)
    .map((row) => row.suggestedInternalPartyId as string);
  return suggested.length ? classify(await loadReverseLinks(connectionId, suggested, execute)) : firstPass;
};

const classifyPartyRow = (row: PartyImportRow, crm: CrmPartyIdentity[], connectionId: string | undefined, links: PartyLinkIndex): PartyImportRow => {
  const kind = resolvePartyKind(row);
  const base = { ...row, resolvedPartyType: kind ?? 'UNKNOWN' as const, conflictCode: null, changeKind: null, profileChanges: [] };
  if (isDuplicateRemoteParty(row)) {
    return { ...base, autoEligible: false, decision: 'DUPLICATE_REMOTE_CODE', suggestedInternalPartyId: null,
      conflictCode: row.warnings.includes('DUPLICATE_REMOTE_NATIONAL_CODE') ? (kind === 'COMPANY' ? 'LEGAL_ID_CONFLICT' : 'NATIONAL_CODE_CONFLICT') :
        row.warnings.includes('DUPLICATE_REMOTE_ECONOMIC_CODE') ? 'ECONOMIC_CODE_CONFLICT' : 'DUPLICATE_REMOTE_CODE' };
  }
  if (row.warnings.includes('DUPLICATE_REMOTE_MOBILE')) return { ...base, autoEligible: false, decision: 'AMBIGUOUS_CRM_MATCH', suggestedInternalPartyId: null, conflictCode: 'AMBIGUOUS_MOBILE' };
  const stableId = connectionId ? stableCustomerRecordId(connectionId, row.externalPartyId) : null;
  const recovered = stableId !== null && crm.some((entry) => entry.id === stableId) ? stableId : null;
  const linkedId = row.existingLinkId !== null ? row.suggestedInternalPartyId : recovered;
  if (row.existingLinkId !== null && linkedId === null) return { ...base, autoEligible: false, decision: 'AMBIGUOUS_CRM_MATCH', suggestedInternalPartyId: null, conflictCode: 'LINKED_TARGET_MISMATCH' };
  const decision = resolvePartyIdentity(row, crm, linkedId);
  if (decision.kind === 'DELETED_CUSTOMER') return { ...base, autoEligible: false, decision: 'AMBIGUOUS_CRM_MATCH', suggestedInternalPartyId: null, warnings: [...row.warnings, 'CRM_CUSTOMER_DELETED'], conflictCode: 'CRM_CUSTOMER_DELETED' };
  if (decision.kind === 'CONFLICT') return { ...base, autoEligible: false, decision: 'AMBIGUOUS_CRM_MATCH', suggestedInternalPartyId: null, conflictCode: decision.reason };
  if (decision.kind === 'MISSING_IDENTITY') return { ...base, autoEligible: false, decision: 'NEEDS_CRM_RECORD', suggestedInternalPartyId: null, conflictCode: decision.reason };
  if (decision.kind === 'CREATE') return { ...base, autoEligible: true, decision: 'NEEDS_CRM_RECORD', suggestedInternalPartyId: null };
  const target = decision.target;
  // A CRM record already mapped to a different vendor customer on this connection is a
  // reverse-mapping conflict; suggesting it would ask the server to break a live link.
  if (row.existingLinkId === null && links.some((link) => link.externalPartyId !== row.externalPartyId &&
      link.internalPartyId === target.id && (!link.partyType || link.partyType === target.partyType))) {
    return { ...base, autoEligible: false, decision: 'AMBIGUOUS_CRM_MATCH', suggestedInternalPartyId: null, conflictCode: 'REVERSE_LINK_CONFLICT' };
  }
  const profileChanges = partyProfileChanges(row, target);
  const remoteChanged = row.existingLinkId !== null && row.decision === 'REMOTE_CHANGED';
  const status = row.existingLinkId === null ? 'LINK_SUGGESTED' :
    remoteChanged || profileChanges.length > 0 ? 'REMOTE_CHANGED' : 'IN_SYNC';
  return { ...base, autoEligible: status !== 'IN_SYNC', decision: status, suggestedInternalPartyId: target.id,
    suggestedInternalPartyType: target.partyType, crmUpdatedAt: target.updatedAt ?? null, profileChanges,
    changeKind: row.existingLinkId === null ? null : remoteChanged ? 'REMOTE_VERSION' : profileChanges.length > 0 ? 'PROFILE_DIFFERS' : null };
};
