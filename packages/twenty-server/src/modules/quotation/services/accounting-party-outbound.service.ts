import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { acquireAccountingConnectionWorkLock, acquireMockVendorStateLock } from 'src/modules/quotation/utils/accounting-connection-lock.util';

type PartyType = 'PERSON' | 'COMPANY';
type Request = { connectionId: string; partyType: PartyType; internalPartyId: string; expectedFingerprint?: string };
type Link = { id: string; connectionId: string; internalPartyId: string; partyType: PartyType; externalPartyId: string; externalCode: string | null; remoteVersion: string | null; sourceProfile: string | null; syncStatus: string; deletedAt?: string | Date | null };
type Operation = { id: string; connectionId: string; internalEntityId: string; kind: string; state: string; attempts: number; correlationId: string; payloadFingerprint: string; payloadSnapshot: string; externalDocumentId: string | null; errorCode?: string | null; deletedAt?: string | Date | null };
type Connection = { id: string; adapterId: string; adapterVersion: string; isActive: boolean; datasetBindingId: string | null };
type Profile = {
  partyType: PartyType; externalPartyId: string | null; fullName: string; mobile: string | null; nationalCode: string | null;
  legalNationalId: string | null; economicCode: string | null; firstPhone: string | null; secondPhone: string | null;
  fax: string | null; address: string | null; postalCode: string | null;
};
type Plan = { connectionId: string; partyType: PartyType; internalPartyId: string; adapterId: string; adapterVersion: string; datasetBindingId: string | null; mode: 'CREATE' | 'UPDATE'; operationId: string; expectedRemoteVersion: string | null; linkId: string | null; externalCode: string | null; fingerprint: string; snapshot: string; profile: Profile; sourceProfile: string | null; unsupportedFields: string[] };
type Worker = (action: 'preview-party-push' | 'execute-party-push', body: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
const obj = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const ascii = (value: string) => value.replace(/[۰-۹٠-٩]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.includes(d) ? '۰۱۲۳۴۵۶۷۸۹'.indexOf(d) : '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const nullable = (value: unknown) => text(value) || null;
const national = (value: unknown) => ascii(text(value)).replace(/[\s-]/g, '');
const mobile = (value: unknown) => /^(?:\+98|0098|98|0)?(9\d{9})$/.exec(ascii(text(value)).replace(/[\s()-]/g, ''))?.[1] ?? null;
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const stableId = (...values: string[]) => {
  const h = sha(JSON.stringify(values));
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32);
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VENDOR_CUSTOMER_ID = /^[1-9]\d*$/;
const OPEN_STATES = ['IN_FLIGHT', 'MANUAL_EXPORT_REQUIRED', 'FAILED_RETRYABLE'];
// Outcomes proven never to have reached the vendor; the same operation may be claimed again.
const NOT_SENT_STATES = ['FAILED_FINAL', 'CANCELLED'];
// Worker refusals raised before any vendor write (gates, preview checks, explicit vendor refusal).
const PRE_WRITE_REFUSALS = new Set(['OUTBOUND_DISABLED', 'ASAN_LIVE_WRITE_NOT_APPROVED', 'ASAN_CUSTOMER_ALREADY_EXISTS',
  'ASAN_CUSTOMER_LOOKUP_REQUIRED', 'CONFLICT_REMOTE_CHANGED', 'TARGET_NOT_LINKED', 'DUPLICATE_REMOTE_CODE',
  'LINKED_TARGET_MISMATCH', 'NATIONAL_CODE_CONFLICT', 'LEGAL_ID_CONFLICT', 'AMBIGUOUS_MOBILE', 'INVALID_INPUT', 'VENDOR_REFUSED']);
const fail = (code: string, message = 'عملیات ارسال مشتری انجام نشد.') => ({ success: false as const, code, message });
class Refusal extends Error { constructor(readonly code: string) { super(code); } }
const requireFact = (value: unknown, code: string): void => { if (!value) throw new Refusal(code); };

export const parsePartyOutboundRequest = (raw: unknown): Request | null => {
  const row = obj(raw);
  if (!row || !uuid.test(text(row.connectionId)) || !uuid.test(text(row.internalPartyId)) ||
      (row.partyType !== 'PERSON' && row.partyType !== 'COMPANY') ||
      (row.expectedFingerprint !== undefined && !/^[a-f0-9]{64}$/.test(text(row.expectedFingerprint)))) return null;
  return { connectionId: text(row.connectionId), partyType: row.partyType, internalPartyId: text(row.internalPartyId),
    ...(row.expectedFingerprint !== undefined ? { expectedFingerprint: text(row.expectedFingerprint) } : {}) };
};

// This maps existing native CRM fields; unsupported vendor-owned fields are
// never guessed, and empty CRM fields never authorize clearing a remote value.
export const partyOutboundProfileIssue = (kind: PartyType, row: Record<string, unknown>): string | null => {
  const name = obj(row.name);
  const fullName = kind === 'PERSON' ? [text(name?.firstName), text(name?.lastName)].filter(Boolean).join(' ') : text(row.name);
  if (!fullName) return 'ACCOUNTING_PARTY_NAME_MISSING';
  const code = national(row.nationalCode);
  if (code && !(kind === 'PERSON' ? /^\d{10}$/ : /^\d{11}$/).test(code)) return 'ACCOUNTING_PARTY_NATIONAL_ID_INVALID';
  const phone = mobile(kind === 'PERSON' ? obj(row.phones)?.primaryPhoneNumber : row.accountingMobile);
  return code || phone ? null : 'ACCOUNTING_PARTY_IDENTITY_MISSING';
};

export const buildPartyOutboundProfile = (kind: PartyType, row: Record<string, unknown>, externalPartyId: string | null): Profile | null => {
  if (partyOutboundProfileIssue(kind, row)) return null;
  const name = obj(row.name);
  const fullName = kind === 'PERSON' ? [text(name?.firstName), text(name?.lastName)].filter(Boolean).join(' ') : text(row.name);
  const rawNational = national(row.nationalCode);
  const phone = mobile(kind === 'PERSON' ? obj(row.phones)?.primaryPhoneNumber : row.accountingMobile);
  const address = obj(kind === 'PERSON' ? row.accountingAddress : row.address);
  const street = [text(address?.addressStreet1), text(address?.addressStreet2), text(address?.addressCity), text(address?.addressState)].filter(Boolean).join('، ');
  return { partyType: kind, externalPartyId, fullName, mobile: phone ? '0' + phone : null,
    nationalCode: rawNational || null, legalNationalId: kind === 'COMPANY' ? rawNational || null : null,
    economicCode: nullable(row.economicCode), firstPhone: nullable(row.accountingPhone),
    secondPhone: nullable(row.accountingSecondPhone), fax: nullable(row.accountingFax),
    address: street || null, postalCode: nullable(address?.addressPostcode) };
};

// CRM values the documented vendor customer contract cannot carry. They are shown in the
// preview so the user knows they stay in CRM; they are never sent or approximated.
export const unsupportedOutboundFields = (kind: PartyType, row: Record<string, unknown>): string[] => {
  const fields: string[] = ['partyType'];
  if (kind === 'PERSON') {
    fields.push('nameSplit');
    if (text(obj(row.emails)?.primaryEmail)) fields.push('email');
  } else {
    if (text(row.accountingEmail)) fields.push('email');
    if (text(row.registrationNumber)) fields.push('registrationNumber');
  }
  return fields;
};

@Injectable()
export class AccountingPartyOutboundService {
  constructor(private readonly orm: WorkspaceOrmManager, private readonly permissions: QuotationPermissionService) {}

  async run(request: Request, execute: boolean, authContext: WorkspaceAuthContext, worker: Worker) {
    if (authContext.type !== 'user' || await this.permissions.resolveSettingsAuthority(authContext, 'accountingConnection') === null) return fail('FORBIDDEN');
    const role = await this.permissions.resolveRoleId(authContext);
    if (!role) return fail('FORBIDDEN');
    if (execute && !request.expectedFingerprint) return fail('INVALID_INPUT', 'ابتدا پیش‌نمایش ارسال مشتری را تأیید کنید.');
    const actor = buildCreatedByFromFullNameMetadata({ fullNameMetadata: authContext.workspaceMember.name, workspaceMemberId: authContext.workspaceMemberId });
    try {
      return await this.orm.executeInWorkspaceContext(async () => {
        // This outer transaction holds the retire/settings and per-customer
        // locks. The separate short claim transaction commits before dispatch.
        // Do not use the outer scope to insert the claim.
        return this.orm.runInWorkspaceTransaction(async outer => {
          await acquireAccountingConnectionWorkLock(outer);
          await outer.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [JSON.stringify(['accounting-party-customer', outer.workspaceId, request.partyType, request.internalPartyId])]);
          const ledgerFor = (scope: WorkspaceTransactionScope) => scope.getRepository<Operation>('accountingSyncOperation', { shouldBypassPermissionChecks: true });
          const partyOperations = async (scope: WorkspaceTransactionScope) => {
            const rows = await ledgerFor(scope).find({ where: { connectionId: request.connectionId, internalEntityId: request.internalPartyId }, withDeleted: true, take: 1001 });
            requireFact(rows.length <= 1000, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
            return rows.filter(op => op.kind === 'PARTY_CREATE' || op.kind === 'PARTY_UPDATE');
          };
          // A confirmed preview that already completed is reported, not replayed, even
          // though the customer's current fingerprint has moved on since the link.
          if (execute) {
            const reviewed = (await partyOperations(outer)).filter(op => op.payloadFingerprint === request.expectedFingerprint);
            const done = reviewed.find(op => op.state === 'SUCCEEDED');
            if (done) return { success: true, alreadyCompleted: true, outcome: { operationId: done.id, externalPartyId: done.externalDocumentId } };
            if (reviewed.some(op => OPEN_STATES.includes(op.state))) return fail('ACCOUNTING_PARTY_REPLAY_BLOCKED');
          }
          const initial = await this.plan(outer, request, role);
          const identityKeys = ([['nationalCode', initial.profile.nationalCode], ['economicCode', initial.profile.economicCode]] as const).flatMap(([field, value]) => value ? [JSON.stringify(['accounting-party-identity', outer.workspaceId, field, value])] : []).sort();
          for (const key of identityKeys) await outer.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
          const plan = await this.plan(outer, request, role);
          requireFact(initial.fingerprint === plan.fingerprint, 'ACCOUNTING_PARTY_PREVIEW_STALE');
          const open = (await partyOperations(outer)).find(op => OPEN_STATES.includes(op.state)) ?? null;
          const command = { operationId: plan.operationId, mode: plan.mode,
            expectedRemoteVersion: plan.expectedRemoteVersion, profile: plan.profile, sourceProfile: plan.sourceProfile };
          const preview = await worker('preview-party-push', { connectionId: plan.connectionId, command });
          if (preview?.success !== true) return fail(text(preview?.code) || 'ACCOUNTING_RUNTIME_UNAVAILABLE');
          const remotePreview = obj(preview.preview) ?? {};
          const blockedCode = open ? 'ACCOUNTING_PARTY_REPLAY_BLOCKED' : text(remotePreview.blockedCode) || text(preview.blockedCode) ||
            (plan.adapterId !== 'mock' ? 'ASAN_LIVE_WRITE_NOT_APPROVED' : preview.canExecute !== true ? 'OUTBOUND_DISABLED' : '');
          if (!execute) {
            return { success: true, preview: {
              mode: plan.mode, partyType: plan.partyType, internalPartyId: plan.internalPartyId,
              connectionId: plan.connectionId, adapterId: plan.adapterId,
              externalPartyId: plan.profile.externalPartyId, externalCode: plan.externalCode,
              expectedRemoteVersion: plan.expectedRemoteVersion, fullName: plan.profile.fullName, fingerprint: plan.fingerprint,
              canExecute: blockedCode === '', blockedCode: blockedCode || null,
              changes: Array.isArray(remotePreview.changes) ? remotePreview.changes : [],
              preserved: Array.isArray(remotePreview.preserved) ? remotePreview.preserved : [],
              candidates: Array.isArray(remotePreview.candidates) ? remotePreview.candidates : [],
              unsupportedFields: plan.unsupportedFields,
              openOperation: open ? { id: open.id, kind: open.kind, state: open.state, errorCode: open.errorCode ?? null } : null,
            } };
          }
          if (request.expectedFingerprint !== plan.fingerprint) return fail('ACCOUNTING_PARTY_PREVIEW_STALE');
          if (blockedCode) return fail(blockedCode);
          // The mock vendor keeps its state as one document without compare-and-set. Every
          // mutating mock request serialises here so concurrent writes cannot lose updates.
          await acquireMockVendorStateLock(outer, plan.connectionId);
          let attempts = 1;
          await this.orm.runInWorkspaceTransaction(async claimScope => {
            const fresh = await this.plan(claimScope, request, role);
            requireFact(fresh.fingerprint === plan.fingerprint, 'ACCOUNTING_PARTY_PREVIEW_STALE');
            const ledger = ledgerFor(claimScope);
            const existing = await partyOperations(claimScope);
            requireFact(!existing.some(op => OPEN_STATES.includes(op.state)), 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
            const same = existing.find(op => op.id === plan.operationId);
            if (same) {
              requireFact(NOT_SENT_STATES.includes(same.state) && same.errorCode !== 'RECONCILED_BY_LINK' && !same.deletedAt, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
              attempts = same.attempts + 1;
              const reclaimed = await ledger.update({ id: plan.operationId, state: same.state, attempts: same.attempts },
                { state: 'IN_FLIGHT', attempts, payloadFingerprint: plan.fingerprint, payloadSnapshot: plan.snapshot,
                  externalDocumentId: null, errorCode: null, updatedBy: actor } as never);
              requireFact(reclaimed.affected === 1, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
              return;
            }
            const inserted = await ledger.insert({ id: plan.operationId, name: 'ارسال مشتری ' + plan.internalPartyId,
              connectionId: plan.connectionId, kind: plan.mode === 'CREATE' ? 'PARTY_CREATE' : 'PARTY_UPDATE',
              internalEntityId: plan.internalPartyId, internalRevision: null, attempts, state: 'IN_FLIGHT',
              correlationId: plan.operationId, payloadFingerprint: plan.fingerprint, payloadSnapshot: plan.snapshot,
              externalDocumentId: null, errorCode: null, createdBy: actor, updatedBy: actor } as never);
            requireFact(inserted.identifiers[0]?.id === plan.operationId, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
          });
          let result: Record<string, unknown> | null = null;
          let dispatched = false;
          try {
            // A second exact profile/link read after durable claim. A change found here
            // is recorded as not sent: the worker has not been called.
            const fresh = await this.plan(outer, request, role);
            requireFact(fresh.fingerprint === plan.fingerprint, 'ACCOUNTING_PARTY_PREVIEW_STALE');
            dispatched = true;
            result = await worker('execute-party-push', { connectionId: plan.connectionId, command });
            const refusedCode = result?.success === false ? text(result.code) : '';
            if (PRE_WRITE_REFUSALS.has(refusedCode)) { dispatched = false; throw new Refusal(refusedCode); }
            const outcome = obj(result?.outcome);
            requireFact(result?.success === true && outcome && VENDOR_CUSTOMER_ID.test(text(outcome.externalPartyId)) &&
              text(outcome.remoteVersion) && text(outcome.externalCode) &&
              (plan.mode === 'CREATE' || outcome.externalPartyId === plan.profile.externalPartyId), 'RECONCILIATION_REQUIRED');
            const externalId = text(outcome?.externalPartyId);
            await this.orm.runInWorkspaceTransaction(async finishScope => {
              const latest = await this.plan(finishScope, request, role);
              requireFact(latest.fingerprint === plan.fingerprint, 'RECONCILIATION_REQUIRED');
              // Match the inbound mapper's source-identity lock before checking
              // or writing the reverse link. The outer customer lock is still held.
              await finishScope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['accounting-party-source', finishScope.workspaceId, plan.connectionId, externalId])]);
              const links = finishScope.getRepository<Link>('accountingPartyLink', { shouldBypassPermissionChecks: true });
              const reverse = await links.find({ where: { connectionId: plan.connectionId, externalPartyId: externalId }, withDeleted: true, take: 2 });
              requireFact(plan.mode === 'CREATE' ? reverse.length === 0 : reverse.length === 1 && reverse[0].id === plan.linkId && !reverse[0].deletedAt, 'ACCOUNTING_PARTY_IDENTITY_CONFLICT');
              const data = { externalCode: text(outcome?.externalCode), remoteVersion: text(outcome?.remoteVersion),
                syncStatus: 'LINKED', lastSyncedAt: new Date().toISOString(),
                ...(typeof outcome?.sourceProfile === 'string' ? { sourceProfile: outcome.sourceProfile } : {}) };
              if (plan.linkId) {
                const updated = await links.update({ id: plan.linkId, remoteVersion: plan.expectedRemoteVersion }, { ...data, updatedBy: actor } as never);
                requireFact(updated.affected === 1, 'RECONCILIATION_REQUIRED');
              } else {
                const linkId = stableId('quotation/accounting-party-outbound-link', plan.connectionId, externalId);
                const inserted = await links.insert({ id: linkId, name: 'مشتری حسابداری ' + externalId,
                  connectionId: plan.connectionId, externalPartyId: externalId, internalPartyId: plan.internalPartyId,
                  partyType: plan.partyType, ...data, createdBy: actor, updatedBy: actor } as never);
                requireFact(inserted.identifiers[0]?.id === linkId, 'RECONCILIATION_REQUIRED');
              }
              await this.finish(finishScope, plan, attempts, 'SUCCEEDED', externalId, null);
            });
            return { success: true, outcome: { operationId: plan.operationId, externalPartyId: externalId, externalCode: text(outcome?.externalCode) } };
          } catch (error) {
            const code = error instanceof Refusal ? error.code : 'RECONCILIATION_REQUIRED';
            if (!dispatched) {
              try {
                await this.orm.runInWorkspaceTransaction(scope => this.finish(scope, plan, attempts, code === 'VENDOR_REFUSED' || code === 'ASAN_CUSTOMER_ALREADY_EXISTS' ? 'FAILED_FINAL' : 'CANCELLED', null, code));
              } catch { /* durable IN_FLIGHT still prohibits replay */ }
              return fail(code);
            }
            try {
              // Never allow a caller or a second attempt to overwrite success.
              await this.orm.runInWorkspaceTransaction(scope => this.finish(scope, plan, attempts, 'MANUAL_EXPORT_REQUIRED',
                text(obj(result?.outcome)?.externalPartyId) || null, code === 'ACCOUNTING_PARTY_IDENTITY_CONFLICT' ? code : 'RECONCILIATION_REQUIRED'));
            } catch { /* durable IN_FLIGHT still prohibits replay */ }
            return fail('ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED', 'نتیجه ثبت در حسابداری تأیید نشده است.');
          }
        });
      }, authContext);
    } catch (error) { return fail(error instanceof Refusal ? error.code : 'ACCOUNTING_RUNTIME_UNAVAILABLE'); }
  }

  private async plan(scope: WorkspaceTransactionScope, request: Request, role: string): Promise<Plan> {
    const connection = await scope.getRepository<Connection>('accountingConnection', { shouldBypassPermissionChecks: true })
      .findOne({ where: { id: request.connectionId }, select: { id: true, adapterId: true, adapterVersion: true, isActive: true, datasetBindingId: true } });
    requireFact(connection?.isActive === true && !!connection.adapterVersion, 'CONNECTION_INACTIVE');
    const kind = request.partyType;
    // The ORM selects composite fields by their sub-columns and hydrates them back into
    // objects; selecting `name`, `phones` or `address` directly throws.
    const address = (prefix: string) => Object.fromEntries(['Street1', 'Street2', 'City', 'State', 'Postcode'].map(part => [`${prefix}Address${part}`, true]));
    const fields = { id: true, nationalCode: true, economicCode: true, accountingPhone: true,
      accountingSecondPhone: true, accountingFax: true, updatedAt: true,
      ...(kind === 'PERSON'
        ? { nameFirstName: true, nameLastName: true, phonesPrimaryPhoneNumber: true, emailsPrimaryEmail: true, ...address('accountingAddress') }
        : { name: true, accountingMobile: true, accountingEmail: true, registrationNumber: true, ...address('address') }) };
    const customer = await scope.getRepository<Record<string, unknown>>(kind === 'PERSON' ? 'person' : 'company', { unionOf: [role] })
      .findOne({ where: { id: request.internalPartyId }, select: fields });
    requireFact(customer, 'FORBIDDEN');
    const links = await scope.getRepository<Link>('accountingPartyLink', { shouldBypassPermissionChecks: true })
      .find({ where: { connectionId: request.connectionId, internalPartyId: request.internalPartyId, partyType: kind }, withDeleted: true, take: 2 });
    requireFact(links.length <= 1 && (!links[0] || (!links[0].deletedAt && links[0].syncStatus === 'LINKED' && links[0].externalPartyId && links[0].remoteVersion)), 'ACCOUNTING_PARTY_IDENTITY_CONFLICT');
    const link = links[0] ?? null;
    // A vendor customer is addressed by its positive integer code. A link to any other
    // identity (a synthetic fixture id) is refused before the worker can touch the vendor.
    requireFact(!link || VENDOR_CUSTOMER_ID.test(link.externalPartyId), 'ACCOUNTING_PARTY_REMOTE_ID_INVALID');
    const profileIssue = partyOutboundProfileIssue(kind, customer!);
    if (profileIssue) throw new Refusal(profileIssue);
    const profile = buildPartyOutboundProfile(kind, customer!, link?.externalPartyId ?? null);
    requireFact(profile, 'ASAN_CUSTOMER_LOOKUP_REQUIRED');
    // Strong identity collisions include soft-deleted records; disclose only
    // a conflict code, never another customer's identity to this caller.
    if (profile?.nationalCode) {
      const code = profile.nationalCode;
      const variants = [...new Set([code, code.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]), code.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])])];
      for (const object of ['person', 'company']) {
        const rows = await scope.getRepository<{ id: string; nationalCode: string }>(object, { shouldBypassPermissionChecks: true })
          .find({ where: variants.map(nationalCode => ({ nationalCode })), withDeleted: true, take: 3, select: { id: true } });
        requireFact(rows.length < 3 && rows.every(candidate => candidate.id === request.internalPartyId && object === (kind === 'PERSON' ? 'person' : 'company')),
          kind === 'COMPANY' ? 'LEGAL_ID_CONFLICT' : 'NATIONAL_CODE_CONFLICT');
      }
    }
    const mode = link ? 'UPDATE' as const : 'CREATE' as const;
    // No personal profile data in the accounting ledger snapshot. The fingerprint binds the
    // workspace, connection, dataset, adapter contract, customer, mode, target and payload.
    const snapshot = JSON.stringify({ version: 2, workspaceId: scope.workspaceId, connectionId: request.connectionId,
      datasetBindingId: connection!.datasetBindingId ?? null, adapterId: connection!.adapterId,
      adapterVersion: connection!.adapterVersion, partyType: kind, internalPartyId: request.internalPartyId,
      mode, linkId: link?.id ?? null, externalPartyId: link?.externalPartyId ?? null, expectedRemoteVersion: link?.remoteVersion ?? null,
      profileDigest: sha(JSON.stringify(profile)), sourceProfileDigest: sha(link?.sourceProfile ?? '') });
    const fingerprint = sha(snapshot);
    const operationId = stableId('quotation/party-outbound-v1', request.connectionId, kind, request.internalPartyId, mode,
      mode === 'CREATE' ? 'once' : fingerprint);
    return { connectionId: request.connectionId, partyType: kind, internalPartyId: request.internalPartyId,
      adapterId: connection!.adapterId, adapterVersion: connection!.adapterVersion, datasetBindingId: connection!.datasetBindingId ?? null,
      mode, operationId, expectedRemoteVersion: link?.remoteVersion ?? null, linkId: link?.id ?? null, externalCode: link?.externalCode ?? null,
      fingerprint, snapshot, profile: profile!, sourceProfile: link?.sourceProfile ?? null,
      unsupportedFields: unsupportedOutboundFields(kind, customer!) };
  }

  private async finish(scope: WorkspaceTransactionScope, plan: Plan, attempts: number, state: 'SUCCEEDED' | 'MANUAL_EXPORT_REQUIRED' | 'FAILED_FINAL' | 'CANCELLED', externalDocumentId: string | null, errorCode: string | null) {
    const result = await scope.getRepository<Operation>('accountingSyncOperation', { shouldBypassPermissionChecks: true })
      .update({ id: plan.operationId, connectionId: plan.connectionId, state: 'IN_FLIGHT', attempts, payloadFingerprint: plan.fingerprint },
        { state, externalDocumentId, errorCode } as never);
    requireFact(result.affected === 1, 'RECONCILIATION_REQUIRED');
  }
}
