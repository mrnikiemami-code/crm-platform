import { createHash } from 'node:crypto';
import { type AccountingAdapter, type RemoteParty, type RemotePartyInput } from 'src/domain/accounting/adapter-contract';
import { normalizeIranMobile, normalizeNationalCode, normalizePartyName, partyNationalIdentity, partyIdentityConflict } from 'src/domain/accounting/party-identity';
import { mergeSourcePartyProfile } from 'src/domain/accounting/party-profile';
import { accepted, refused, type Result } from 'src/domain/shared/result';

export type PartyPushCommand = {
  operationId: string;
  mode: 'CREATE' | 'UPDATE';
  expectedRemoteVersion: string | null;
  profile: RemotePartyInput;
  sourceProfile: string | null;
};
export type PartyPushReceipt = { externalPartyId: string; externalCode: string; remoteVersion: string; sourceProfile: string | null };
export type PartyPushFieldChange = { field: string; before: string | null; after: string | null };
export type PartyPushCandidate = { externalPartyId: string; code: string; fullName: string; matchedBy: ('NATIONAL_CODE' | 'MOBILE')[] };
export type PartyPushPreview = {
  mode: 'CREATE' | 'UPDATE';
  externalPartyId: string | null;
  // Set when the push must not run; the preview still explains why and what exists.
  blockedCode: string | null;
  changes: PartyPushFieldChange[];
  preserved: PartyPushFieldChange[];
  candidates: PartyPushCandidate[];
};

const matchedBy = (candidate: RemoteParty, input: RemotePartyInput): ('NATIONAL_CODE' | 'MOBILE')[] => {
  const national = partyNationalIdentity(input);
  const mobile = normalizeIranMobile(input.mobile);
  return [
    ...(national !== null && partyNationalIdentity(candidate) === national ? ['NATIONAL_CODE' as const] : []),
    ...(mobile !== null && normalizeIranMobile(candidate.mobile) === mobile ? ['MOBILE' as const] : []),
  ];
};
const matchesIdentity = (candidate: RemoteParty, input: RemotePartyInput): boolean => matchedBy(candidate, input).length > 0;
const receipt = (party: RemoteParty, previous: string | null): PartyPushReceipt => ({
  externalPartyId: party.externalPartyId, externalCode: party.code,
  remoteVersion: party.remoteVersion, sourceProfile: mergeSourcePartyProfile(party, previous),
});
const fieldText = (value: unknown): string | null => typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

// What a full-replacement write would do, field by field, over the vendor's writable
// contract: a CRM value replaces the vendor value; a missing CRM value keeps it.
const describeWrite = (adapter: AccountingAdapter, profile: RemotePartyInput, current: RemoteParty | null) => {
  const writable = adapter.capabilities.parties.fields?.writable ?? [];
  const source = profile as unknown as Record<string, unknown>;
  const remote = (current ?? {}) as unknown as Record<string, unknown>;
  const changes: PartyPushFieldChange[] = [];
  const preserved: PartyPushFieldChange[] = [];
  for (const field of writable) {
    const after = fieldText(source[field]);
    const before = fieldText(remote[field]);
    if (after !== null && after !== before) changes.push({ field, before, after });
    else if (after === null && before !== null) preserved.push({ field, before, after: before });
  }
  return { changes, preserved };
};

// A prior match is never permission to create or overwrite. Explicit linking
// is provided by the existing authorized inbound customer mapping workflow.
export const previewPartyPush = async (adapter: AccountingAdapter, command: PartyPushCommand): Promise<Result<PartyPushPreview>> => {
  const { mode, profile, expectedRemoteVersion } = command;
  if (!profile.fullName.trim() || partyIdentityConflict(profile) ||
      (!normalizeNationalCode(profile.nationalCode) && !normalizeIranMobile(profile.mobile))) {
    return refused('ASAN_CUSTOMER_LOOKUP_REQUIRED', 'customer name and national identity or mobile required');
  }
  if (mode === 'CREATE' ? !adapter.capabilities.parties.create : !adapter.capabilities.parties.update) {
    return refused('INVALID_INPUT', 'customer operation not supported');
  }
  const remote = await adapter.listParties();
  if (!remote.ok) return remote;
  const matching = remote.value.filter(row => matchesIdentity(row, profile));
  if (mode === 'CREATE') {
    if (profile.externalPartyId !== null) return refused('INVALID_INPUT', 'a create carries no vendor identity');
    // An existing vendor customer with the same identity is offered for explicit linking.
    const candidates = matching.slice(0, 10).map(row => ({ externalPartyId: row.externalPartyId, code: row.code, fullName: row.fullName, matchedBy: matchedBy(row, profile) }));
    return accepted({ mode, externalPartyId: null, blockedCode: matching.length ? 'ASAN_CUSTOMER_ALREADY_EXISTS' : null,
      ...describeWrite(adapter, profile, null), candidates });
  }
  const byId = remote.value.filter(row => row.externalPartyId === profile.externalPartyId);
  if (byId.length === 0) return refused('TARGET_NOT_LINKED', 'linked vendor customer no longer exists');
  if (byId.length > 1) return refused('DUPLICATE_REMOTE_CODE', 'vendor customer code is not unique');
  if (!expectedRemoteVersion || byId[0].remoteVersion !== expectedRemoteVersion) return refused('CONFLICT_REMOTE_CHANGED', 'vendor customer changed after the last synchronization');
  const others = matching.filter(row => row.externalPartyId !== profile.externalPartyId);
  if (others.length) {
    return refused(others.some(row => matchedBy(row, profile).includes('NATIONAL_CODE'))
      ? (profile.partyType === 'COMPANY' ? 'LEGAL_ID_CONFLICT' : 'NATIONAL_CODE_CONFLICT') : 'AMBIGUOUS_MOBILE', 'identity belongs to another vendor customer');
  }
  if (!matchesIdentity(byId[0], profile)) return refused('LINKED_TARGET_MISMATCH', 'CRM identity no longer matches the linked vendor customer');
  return accepted({ mode, externalPartyId: profile.externalPartyId, blockedCode: null, ...describeWrite(adapter, profile, byId[0]), candidates: [] });
};

export const executePartyPush = async (adapter: AccountingAdapter, command: PartyPushCommand, outboundEnabled: boolean): Promise<Result<PartyPushReceipt>> => {
  // G2 is not authorized. This is intentionally stricter than capability flags.
  if (!outboundEnabled) return refused('OUTBOUND_DISABLED', 'customer outbound is disabled for this workspace');
  if (adapter.isLive || adapter.writesEnabled === false) {
    return refused('ASAN_LIVE_WRITE_NOT_APPROVED', 'customer write is disabled for this destination');
  }
  const preview = await previewPartyPush(adapter, command);
  if (!preview.ok) return preview;
  if (preview.value.blockedCode !== null) return refused(preview.value.blockedCode, 'customer push is blocked');
  const profile = command.profile;
  // The mock is an ephemeral fixture, not a live dataset; provide a stable
  // numeric fixture identifier derived from the operation, never to Asan.
  const mockCode = String(1000000000 + (parseInt(createHash('sha256').update(command.operationId).digest('hex').slice(0, 7), 16)));
  const result = command.mode === 'CREATE'
    ? await adapter.createParty({ ...profile, externalPartyId: adapter.id === 'mock' ? mockCode : null })
    : await adapter.updateParty(profile);
  if (!result.ok) return result;
  const remote = result.value;
  if (!remote.externalPartyId || !remote.remoteVersion ||
      (command.mode === 'UPDATE' && remote.externalPartyId !== profile.externalPartyId) ||
      normalizePartyName(remote.fullName) !== normalizePartyName(profile.fullName) ||
      !matchesIdentity(remote, profile)) return refused('RECONCILIATION_REQUIRED', 'customer receipt does not match the intended identity');
  const after = await adapter.listParties();
  if (!after.ok) return after;
  const hits = after.value.filter(row => row.externalPartyId === remote.externalPartyId);
  if (hits.length !== 1 || hits[0].remoteVersion !== remote.remoteVersion ||
      normalizePartyName(hits[0].fullName) !== normalizePartyName(profile.fullName) ||
      !matchesIdentity(hits[0], profile)) return refused('RECONCILIATION_REQUIRED', 'unique customer readback not confirmed');
  return accepted(receipt(hits[0], command.sourceProfile));
};
