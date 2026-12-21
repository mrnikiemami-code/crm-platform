import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { type UserWorkspaceAuthContext, type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { LogicFunctionExecutorService } from 'src/engine/core-modules/logic-function/logic-function-executor/logic-function-executor.service';
import { LogicFunctionExecutionStatus } from 'src/engine/metadata-modules/logic-function/dtos/logic-function-execution-result.dto';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { AccountingItemApplyService, parseAccountingItemSelections } from 'src/modules/quotation/services/accounting-item-apply.service';
import { AccountingCustomerFinanceService, parseCustomerFinanceRequest } from 'src/modules/quotation/services/accounting-customer-finance.service';
import { AccountingPartyOutboundService, parsePartyOutboundRequest } from 'src/modules/quotation/services/accounting-party-outbound.service';
import { AccountingPartyApplyService, parseAccountingPartySelections } from 'src/modules/quotation/services/accounting-party-apply.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { acquireAccountingConnectionWorkLock, acquireAccountingQuotationWorkLock, acquireMockVendorStateLock } from 'src/modules/quotation/utils/accounting-connection-lock.util';
import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { isQuotationApplication, QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER as QUOTATION_APPLICATION } from 'src/modules/quotation/utils/quotation-application.util';
// These are the installed Quotation application's existing, stable metadata identifiers.
// No caller chooses a function identifier, app, workspace, URL, or execution credentials.
const FUNCTIONS = {
  import: 'b257fa8c-38a4-5cec-ba65-0cf27634abf9',
  outbound: 'f55e7a5a-81af-562c-b96b-1f95fb102ec7',
} as const;

const OPERATIONS = {
  'accounting-internal-probe-connection': { function: 'import', action: 'probe-connection' },
  'accounting-import-linked-inventory-sources': { function: 'import', action: 'linked-inventory-sources' },
  'accounting-import-read-linked-inventory': { function: 'import', action: 'read-linked-inventory' },
  'accounting-import-preview-items-page': { function: 'import', action: 'preview-items-page' },
  'accounting-import-preview-parties-page': { function: 'import', action: 'preview-parties-page' },
  'accounting-import-search-party-candidates': { function: 'import', action: 'search-party-candidates' },
  'accounting-import-preview-items': { function: 'import', action: 'preview-items' },
  'accounting-import-apply-items': { function: 'import', action: 'apply-items' },
  'accounting-import-preview-price-transfer': { function: 'import', action: 'preview-price-transfer' },
  'accounting-import-preview-parties': { function: 'import', action: 'preview-parties' },
  'accounting-import-apply-parties': { function: 'import', action: 'apply-parties' },
  'accounting-import-party-record-status': { function: 'import', action: 'party-record-status' },
  'accounting-outbound-customer-finance': { function: 'outbound', action: 'customer-finance' },
  'accounting-outbound-preview-party-push': { function: 'outbound', action: 'preview-party-push' },
  'accounting-outbound-execute-party-push': { function: 'outbound', action: 'execute-party-push' },
  'accounting-outbound-operations': { function: 'outbound', action: 'operations' },
  'accounting-outbound-preview-item-push': { function: 'outbound', action: 'preview-item-push' },
  'accounting-outbound-execute-item-push': { function: 'outbound', action: 'execute-item-push' },
  'accounting-outbound-preview-quotation-export': { function: 'outbound', action: 'preview-quotation-export' },
  'accounting-outbound-reconcile-quotation': { function: 'outbound', action: 'reconcile-quotation' },
  'accounting-outbound-execute-quotation-export': { function: 'outbound', action: 'execute-quotation-export' },
  'accounting-outbound-list-exportable-quotations': { function: 'outbound', action: 'list-exportable-quotations' },
} as const;

// Connection tests enter through the existing settings authority, not an
// additional public controller action.
export const ACCOUNTING_OPERATION_ACTIONS = Object.keys(OPERATIONS)
  .filter((action) => action !== 'accounting-internal-probe-connection');

const failure = (code: string, message: string) => ({
  success: false as const,
  code,
  message,
});

const forbidden = () => failure('FORBIDDEN', 'برای این عملیات حسابداری دسترسی کافی ندارید.');
const unavailable = () => failure('ACCOUNTING_RUNTIME_UNAVAILABLE', 'اجرای عملیات حسابداری در دسترس نیست. دوباره بررسی کنید.');
const invalid = () => failure('INVALID_INPUT', 'اطلاعات عملیات حسابداری معتبر نیست.');

const readText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

type QuotationExportLedgerRow = { id: string; connectionId: string; state: string };
const QUOTATION_EXPORT_LEDGER_LIMIT = 200;

// A document claim is per destination, so a different or replacement connection would
// otherwise compute a fresh claim and register the same quotation again. Only a claim
// cancelled before dispatch proves no destination saw the document; retired connections
// and soft-deleted rows still count. Allowing a second destination needs an explicit
// policy, never an inference.
export const refuseQuotationExportElsewhere = (
  rows: QuotationExportLedgerRow[],
  connectionId: string,
) => {
  if (rows.length > QUOTATION_EXPORT_LEDGER_LIMIT) return unavailable();
  const elsewhere = rows.filter((row) => row.connectionId !== connectionId && row.state !== 'CANCELLED');
  if (elsewhere.length === 0) return null;
  return elsewhere.every((row) => row.state === 'SUCCEEDED')
    ? failure('QUOTATION_EXPORTED_ELSEWHERE', 'این پیش‌فاکتور قبلاً از اتصال حسابداری دیگری ثبت شده است؛ ارسال دوباره به مقصد دیگر انجام نمی‌شود.')
    : failure('QUOTATION_EXPORT_UNCERTAIN_ELSEWHERE', 'نتیجه ارسال قبلی این پیش‌فاکتور در اتصال حسابداری دیگری نامشخص است؛ پیش از هر ارسال دیگر، همان سند باید در حسابداری بررسی شود.');
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

// The mapping preview is a browser response, not the trusted apply plan.
// Allowlist source attributes so serials, positional warehouse amounts and future
// sensitive vendor fields cannot escape through the general mapping surface.
const previewObservationFields = [
  'version', 'parentId', 'primarySize', 'secondarySize', 'priceUnitsByPosition',
  'thirdSellPriceUnits', 'fourthSellPriceUnits', 'unitsPerCarton',
  'unitId', 'unitName', 'secondaryUnitName', 'unitCount', 'taxCode', 'stock',
] as const;

const projectItemPreview = (data: Record<string, unknown>, key: 'page' | 'preview') => {
  const payload = asRecord(data[key]);
  if (!payload || !Array.isArray(payload.rows)) return data;
  return {
    ...data,
    [key]: {
      ...payload,
      rows: payload.rows.map((entry: unknown) => {
        const row = asRecord(entry);
        if (!row) return entry;
        const source = asRecord(row.observation);
        if (!source) return row;
        const observation = Object.fromEntries(previewObservationFields
          .filter((field) => Object.prototype.hasOwnProperty.call(source, field))
          .map((field) => [field, source[field]]));
        return { ...row, observation };
      }),
    },
  };
};

// Customer preview rows carry identity, contact and review facts only. Credit, payment
// terms, ledger codes and raw vendor observations stay behind the finance authority.
const partyPreviewFields = [
  'externalPartyId', 'code', 'fullName', 'mobile', 'nationalCode', 'legalNationalId', 'economicCode',
  'remoteVersion', 'decision', 'existingLinkId', 'suggestedInternalPartyId', 'suggestedInternalPartyType', 'crmUpdatedAt',
  'warnings', 'autoEligible', 'resolvedPartyType', 'conflictCode', 'changeKind', 'profileChanges',
  'partyType', 'partyTypeEvidence', 'firstName', 'lastName', 'companyName', 'firstPhone', 'secondPhone',
  'fax', 'address', 'postalCode', 'city', 'state', 'country', 'accountGroup',
] as const;

const projectPartyPreview = (data: Record<string, unknown>, key: 'page' | 'preview') => {
  const payload = asRecord(data[key]);
  if (!payload || !Array.isArray(payload.rows)) return data;
  return {
    ...data,
    [key]: {
      ...payload,
      rows: payload.rows.flatMap((entry: unknown) => {
        const row = asRecord(entry);
        return row ? [Object.fromEntries(partyPreviewFields
          .filter((field) => Object.prototype.hasOwnProperty.call(row, field))
          .map((field) => [field, row[field]]))] : [];
      }),
    },
  };
};

const safeObservationText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 512) : null;
const positiveSafeInteger = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;

// Allowlist at both live and cached response boundaries. No arbitrary JSON or
// serial/purchase-price fields can be returned from the saved observation.
const projectVerifiedInventory = (value: unknown, externalItemId: string) => {
  const inventory = asRecord(value);
  if (!inventory || inventory.externalItemId !== externalItemId || inventory.version !== '1' ||
      !['OBSERVED', 'PARTIAL', 'UNAVAILABLE', 'UNSUPPORTED'].includes(String(inventory.state)) ||
      typeof inventory.capturedAt !== 'string' || !Number.isFinite(Date.parse(inventory.capturedAt)) ||
      Date.parse(inventory.capturedAt) > Date.now() + 60_000 ||
      !Array.isArray(inventory.stores) || inventory.stores.length > 100) return null;
  const stores: { externalStorageId: string; storeName: string; quantity: number | null; state: string }[] = [];
  const seen = new Set<string>();
  for (const entry of inventory.stores) {
    const row = asRecord(entry);
    if (!row || !readText(row.externalStorageId) || !readText(row.storeName) ||
        readText(row.externalStorageId).length > 512 || readText(row.storeName).length > 512 ||
        seen.has(readText(row.externalStorageId)) ||
        !(row.state === 'OBSERVED' && typeof row.quantity === 'number' && Number.isFinite(row.quantity) ||
          row.state === 'UNAVAILABLE' && row.quantity === null)) return null;
    const externalStorageId = readText(row.externalStorageId);
    seen.add(externalStorageId);
    stores.push({ externalStorageId, storeName: readText(row.storeName), quantity: row.quantity as number | null, state: row.state as string });
  }
  const known = stores.filter(store => store.state === 'OBSERVED').length;
  if ((inventory.state === 'OBSERVED' && (!known || known !== stores.length)) ||
      (inventory.state === 'PARTIAL' && (!known || known === stores.length)) ||
      (inventory.state === 'UNAVAILABLE' && known !== 0) ||
      (inventory.state === 'UNSUPPORTED' && stores.length !== 0)) return null;
  return { version: '1', externalItemId, capturedAt: inventory.capturedAt, state: String(inventory.state), stores };
};

@Injectable()
export class AccountingOperationDispatchService {
  constructor(
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly executor: LogicFunctionExecutorService,
    private readonly permissions: QuotationPermissionService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly partyApply: AccountingPartyApplyService,
    private readonly itemApply: AccountingItemApplyService,
    private readonly partyOutbound: AccountingPartyOutboundService,
    private readonly customerFinance: AccountingCustomerFinanceService,
  ) {}

  async dispatch(
    action: string,
    body: object,
    authContext: WorkspaceAuthContext,
  ): Promise<unknown> {
    if (!Object.prototype.hasOwnProperty.call(OPERATIONS, action)) {
      return invalid();
    }

    const input = asRecord(body);
    const operation = OPERATIONS[action as keyof typeof OPERATIONS];
    if (input === null || (operation.action !== 'linked-inventory-sources' && operation.action !== 'party-record-status' && readText(input.connectionId) === '')) {
      return invalid();
    }

    // The worker's app token can access the entire accounting catalog. Do not
    // let an ordinary workspace member use it to enumerate or mutate records.
    // Record-scoped preview/history instead use the caller's real quotation read gate.
    const isOwnerApp = isQuotationApplication(authContext);

    if (
      authContext.type !== 'user' &&
      authContext.type !== 'apiKey' &&
      !isOwnerApp
    ) {
      return forbidden();
    }

    // A customer write must always have a real workspace user. API keys and
    // unattended app tokens have no delegated CRM authority. A document send is
    // attributed to the person who approved it.
    if (['apply-parties', 'apply-items', 'preview-price-transfer', 'reconcile-quotation', 'execute-quotation-export', 'preview-party-push', 'execute-party-push', 'customer-finance', 'read-linked-inventory', 'linked-inventory-sources', 'party-record-status'].includes(operation.action) && authContext.type !== 'user') {
      return forbidden();
    }

    // A record page shows its accounting link to whoever may read the CRM record; actions
    // and operation history additionally need the accounting settings authority.
    if (operation.action === 'party-record-status') {
      return this.partyRecordStatus(input, authContext);
    }

    if (operation.action === 'reconcile-quotation' && !readText(input.operationId)) return invalid();
    // A document is only dispatched against the exact preview the operator reviewed.
    if (operation.action === 'execute-quotation-export' && !/^[0-9a-f]{64}$/.test(readText(input.expectedFingerprint))) {
      return failure('QUOTATION_EXPORT_PREVIEW_STALE', 'پیش‌نمایش سند بررسی نشده یا قدیمی است؛ هیچ سندی ارسال نشد. دوباره پیش‌نمایش بگیرید.');
    }
    const isCustomerFinance = operation.action === 'customer-finance';
    const financeRequest = isCustomerFinance ? parseCustomerFinanceRequest(input) : null;
    if (isCustomerFinance && !financeRequest) return invalid();
    const isPartyOutbound = operation.action === 'preview-party-push' || operation.action === 'execute-party-push';
    const partyRequest = isPartyOutbound ? parsePartyOutboundRequest(input) : null;
    if (isPartyOutbound && !partyRequest) return invalid();
    const partySelections = operation.action === 'apply-parties' ? parseAccountingPartySelections(input.selections) : null;
    if (operation.action === 'apply-parties' && partySelections === null) return invalid();
    const itemSelections = operation.action === 'apply-items' || operation.action === 'preview-price-transfer'
      ? parseAccountingItemSelections(input.selections)
      : null;
    if ((operation.action === 'apply-items' || operation.action === 'preview-price-transfer') && itemSelections === null) {
      return invalid();
    }

    try {
      const quotationId = readText(input.quotationId);
      const isRecordScoped =
        operation.action === 'preview-quotation-export' ||
        operation.action === 'execute-quotation-export' ||
        operation.action === 'reconcile-quotation' ||
        (operation.action === 'operations' && quotationId !== '');
      const isRecordRead =
        isRecordScoped && operation.action !== 'execute-quotation-export' && operation.action !== 'reconcile-quotation';

      if (
        !isOwnerApp &&
        !isRecordRead &&
        (await this.permissions.resolveSettingsAuthority(
          authContext,
          'accountingConnection',
        )) === null
      ) {
        return forbidden();
      }

      if (isRecordScoped) {
        if (quotationId === '') {
          return invalid();
        }

        // Never bypass workspace record permissions here. The executor's later
        // application-role reads do not authorize the original caller.
        if (!isOwnerApp) {
          const roleId = await this.permissions.resolveRoleId(authContext);
          if (!roleId) {
            return forbidden();
          }
          const visible = await this.workspaceOrmManager.executeInWorkspaceContext(
            () => this.workspaceOrmManager
              .getRepository<{ id: string }>('quotation', { unionOf: [roleId] })
              .findOne({ where: { id: quotationId }, select: { id: true } }),
            authContext,
          );
          if (!visible) {
            return forbidden();
          }
        }
      }

      if (operation.action === 'linked-inventory-sources') {
        const itemId = readText(input.itemId);
        if (!itemId) return invalid();
        const roleId = await this.permissions.resolveRoleId(authContext);
        if (!roleId) return forbidden();
        return await this.workspaceOrmManager.executeInWorkspaceContext(
          () => this.workspaceOrmManager.runInWorkspaceTransaction(async scope => {
            await acquireAccountingConnectionWorkLock(scope);
            const item = await scope.getRepository<{ id: string; kind: string }>('catalogItem', { unionOf: [roleId] })
              .findOne({ where: { id: itemId }, select: { id: true, kind: true } });
            if (!item) return forbidden();
            const links = await scope.getRepository<{ id: string; connectionId: string; externalItemId: string; remoteVersion: string | null; observationJson: string | null; observedAt: string | Date | null }>('accountingItemLink', { unionOf: [roleId] })
              .find({ where: { itemId, syncStatus: 'LINKED' }, take: 101 });
            if (links.length > 100) return unavailable();
            const connections = scope.getRepository<{ id: string; name: string; isActive: boolean }>('accountingConnection', { unionOf: [roleId] });
            const sources = [];
            for (const link of links) {
              const connection = await connections.findOne({ where: { id: link.connectionId }, select: { id: true, name: true, isActive: true } });
              if (!connection) continue;
              let saved: Record<string, unknown> | null = null;
              try { saved = asRecord(JSON.parse(link.observationJson ?? 'null')); } catch { /* malformed observations are unknown */ }
              const sameIdentity = saved?.externalItemId === link.externalItemId;
              const observation = sameIdentity ? asRecord(saved?.observation) : null;
              const attributes = {
                vendorUnitId: sameIdentity ? safeObservationText(saved?.vendorUnitId) : null,
                vendorUnitName: sameIdentity ? safeObservationText(saved?.vendorUnitName) : null,
                secondaryUnitName: safeObservationText(observation?.secondaryUnitName),
                unitCount: positiveSafeInteger(observation?.unitCount),
                parentId: safeObservationText(observation?.parentId),
                unitsPerCarton: positiveSafeInteger(observation?.unitsPerCarton),
                primarySize: safeObservationText(observation?.primarySize),
                secondarySize: safeObservationText(observation?.secondarySize),
                taxCode: safeObservationText(observation?.taxCode),
              };
              const snapshot = sameIdentity ? asRecord(saved?.verifiedInventory) : null;
              const cached = snapshot?.connectionId === link.connectionId && snapshot?.externalItemId === link.externalItemId &&
                snapshot?.remoteVersion === link.remoteVersion ? projectVerifiedInventory(snapshot.inventory, link.externalItemId) : null;
              const capturedAt = sameIdentity && typeof saved?.capturedAt === 'string' && Number.isFinite(Date.parse(saved.capturedAt)) ? saved.capturedAt : null;
              sources.push({ connectionId: connection.id, connectionName: connection.name, active: connection.isActive,
                externalItemId: link.externalItemId, attributes, capturedAt,
                cached: cached?.state === 'OBSERVED' ? cached : null });
            }
            return { success: true, itemId, kind: item.kind, sources };
          }), authContext);
      }

      const workspaceId = authContext.workspace.id;
      const { flatLogicFunctionMaps, flatApplicationMaps } =
        await this.workspaceCacheService.getOrRecompute(workspaceId, [
          'flatLogicFunctionMaps',
          'flatApplicationMaps',
        ]);
      const fn = flatLogicFunctionMaps.byUniversalIdentifier[FUNCTIONS[operation.function]];
      const app = fn?.applicationId
        ? flatApplicationMaps.byId[fn.applicationId]
        : undefined;

      // Require the private-function installation. Old versions still expose an
      // alternate HTTP path, so don't claim the migration is complete with those.
      if (
        !fn || fn.deletedAt || fn.httpRouteTriggerSettings ||
        app?.universalIdentifier !== QUOTATION_APPLICATION
      ) {
        return unavailable();
      }

      if (operation.action === 'read-linked-inventory') {
        const itemId = readText(input.itemId);
        const connectionId = readText(input.connectionId);
        if (!itemId) return invalid();
        const roleId = await this.permissions.resolveRoleId(authContext);
        if (!roleId) return forbidden();
        return await this.workspaceOrmManager.executeInWorkspaceContext(
          () => this.workspaceOrmManager.runInWorkspaceTransaction(async scope => {
            await acquireAccountingConnectionWorkLock(scope);
            const item = await scope.getRepository<{ id: string; kind: string }>('catalogItem', { unionOf: [roleId] })
              .findOne({ where: { id: itemId }, select: { id: true, kind: true } });
            if (!item) return forbidden();
            const connection = await scope.getRepository<{ id: string; isActive: boolean }>('accountingConnection', { shouldBypassPermissionChecks: true })
              .findOne({ where: { id: connectionId, isActive: true }, select: { id: true, isActive: true } });
            if (!connection?.isActive) return forbidden();
            const links = scope.getRepository<{ id: string; itemId: string; connectionId: string; externalItemId: string; remoteVersion: string | null; syncStatus: string; observationJson: string | null }>('accountingItemLink', { unionOf: [roleId] });
            const matches = await links.find({ where: { itemId, connectionId, syncStatus: 'LINKED' }, take: 2 });
            const link = matches[0];
            if (matches.length !== 1 || !readText(link?.externalItemId)) return forbidden();
            if (item.kind !== 'PRODUCT' && item.kind !== 'SERVICE') return invalid();
            await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
              JSON.stringify(['accounting-item-source', scope.workspaceId, connectionId, link.externalItemId]),
            ]);
            const locked = await links.findOne({ where: { id: link.id, itemId, connectionId, syncStatus: 'LINKED' } });
            if (!locked || locked.externalItemId !== link.externalItemId || locked.remoteVersion !== link.remoteVersion) return unavailable();
            const result = await this.executor.execute({
              logicFunctionId: fn.id, workspaceId,
              payload: {
                body: { action: 'read-linked-inventory', connectionId, externalItemId: link.externalItemId, kind: item.kind },
                headers: {}, pathParameters: {}, queryStringParameters: {}, isBase64Encoded: false,
                requestContext: { http: { method: 'POST', path: '/rest/quotation/actions' } },
                userWorkspaceId: null,
              },
            });
            const data = asRecord(result.data);
            if (result.status !== LogicFunctionExecutionStatus.SUCCESS || result.error || data?.success !== true) return unavailable();
            // Recheck the live link identity before returning any source facts.
            const current = await links.findOne({ where: { id: link.id, itemId, connectionId, syncStatus: 'LINKED' } });
            if (!current || current.externalItemId !== link.externalItemId || current.remoteVersion !== link.remoteVersion) return unavailable();
            if (data.state === 'NOT_APPLICABLE' || (data.state === 'UNSUPPORTED' && data.inventory === null)) {
              return { success: true, itemId, connectionId, state: data.state, inventory: null };
            }
            const inventory = projectVerifiedInventory(data.inventory, link.externalItemId);
            if (!inventory || inventory.state !== data.state) return unavailable();
            // Keep last successful full observation separate from the legacy
            // source fields. A partial/failed read never erases last-known facts
            // or updates their timestamp. This is a cache, not an inventory ledger.
            if (inventory.state === 'OBSERVED') {
              const rawObservation = current.observationJson;
              // Linked Mock rows can have a null snapshot; persist still needs source identity.
              const emptyObservation = rawObservation == null || rawObservation.trim() === '';
              let previous: Record<string, unknown> | null = emptyObservation
                ? { externalItemId: link.externalItemId }
                : null;
              if (!emptyObservation) {
                try { previous = asRecord(JSON.parse(rawObservation)); } catch { /* preserve malformed legacy data */ }
              }
              if (previous?.externalItemId === link.externalItemId) {
                const older = asRecord(previous.verifiedInventory);
                const prior = projectVerifiedInventory(older?.inventory, link.externalItemId);
                if (!prior || Date.parse(prior.capturedAt) <= Date.parse(inventory.capturedAt)) {
                  const observationJson = JSON.stringify({ ...previous, verifiedInventory: {
                    connectionId, externalItemId: link.externalItemId, remoteVersion: link.remoteVersion, inventory,
                  } });
                  if (observationJson.length > 200000) return unavailable();
                  const writer = scope.getRepository<{ id: string; observationJson: string | null }>('accountingItemLink', { shouldBypassPermissionChecks: true });
                  // Equality on SQL NULL does not match; the source advisory lock already serializes this row.
                  const updated = emptyObservation
                    ? await writer.update({ id: link.id }, { observationJson })
                    : await writer.update({ id: link.id, observationJson: rawObservation }, { observationJson });
                  if (updated.affected !== 1) return unavailable();
                }
              }
            }
            return { success: true, itemId, connectionId, state: inventory.state, inventory };
          }),
          authContext,
        );
      }

      if (isCustomerFinance && financeRequest) {
        return this.customerFinance.read(financeRequest, authContext, async command => {
          const result = await this.executor.execute({
            logicFunctionId: fn.id, workspaceId,
            payload: {
              body: { ...command, action: 'customer-finance' }, headers: {}, pathParameters: {},
              queryStringParameters: {}, isBase64Encoded: false,
              requestContext: { http: { method: 'POST', path: '/rest/quotation/actions' } },
              userWorkspaceId: null,
            },
          });
          const data = asRecord(result.data);
          return result.status === LogicFunctionExecutionStatus.SUCCESS && !result.error && typeof data?.success === 'boolean' ? data : null;
        });
      }

      if (operation.action === 'reconcile-quotation') {
        return this.customerFinance.reconcile({
          connectionId: readText(input.connectionId), quotationId, operationId: readText(input.operationId),
        }, authContext, async command => {
          const result = await this.executor.execute({
            logicFunctionId: fn.id, workspaceId,
            payload: {
              body: { ...command, action: 'reconcile-quotation' }, headers: {}, pathParameters: {},
              queryStringParameters: {}, isBase64Encoded: false,
              requestContext: { http: { method: 'POST', path: '/rest/quotation/actions' } },
              userWorkspaceId: null,
            },
          });
          const data = asRecord(result.data);
          return result.status === LogicFunctionExecutionStatus.SUCCESS && !result.error && typeof data?.success === 'boolean' ? data : null;
        });
      }

      if (isPartyOutbound && partyRequest) {
        // Only the server-built command reaches the private worker. The
        // browser cannot inject a customer profile, destination URL or receipt.
        return this.partyOutbound.run(partyRequest, operation.action === 'execute-party-push', authContext, async (workerAction, commandBody) => {
          const result = await this.executor.execute({
            logicFunctionId: fn.id, workspaceId,
            payload: {
              body: { ...commandBody, action: workerAction }, headers: {}, pathParameters: {},
              queryStringParameters: {}, isBase64Encoded: false,
              requestContext: { http: { method: 'POST', path: '/rest/quotation/actions' } },
              userWorkspaceId: null,
            },
          });
          const data = asRecord(result.data);
          return result.status === LogicFunctionExecutionStatus.SUCCESS && !result.error && typeof data?.success === 'boolean' ? data : null;
        });
      }

      const execute = async () => {
      const result = await this.executor.execute({
        logicFunctionId: fn.id,
        workspaceId,
        ...(authContext.type === 'user' && operation.action !== 'apply-parties'
          ? { userId: authContext.user.id, userWorkspaceId: authContext.userWorkspaceId }
          : {}),
        payload: {
          body: operation.action === 'apply-parties'
            ? { connectionId: readText(input.connectionId), selections: partySelections, allowRemoteVersionUpdate: input.allowRemoteVersionUpdate === true, action: 'prepare-parties' }
            : operation.action === 'apply-items' || operation.action === 'preview-price-transfer'
              ? {
                  connectionId: readText(input.connectionId),
                  selections: itemSelections,
                  applyPrices: operation.action === 'preview-price-transfer' ? true : input.applyPrices === true,
                  allowRemoteVersionUpdate: input.allowRemoteVersionUpdate === true,
                  action: 'prepare-items',
                }
              : { ...input, action: operation.action },
          headers: {},
          pathParameters: {},
          queryStringParameters: {},
          isBase64Encoded: false,
          requestContext: { http: { method: 'POST', path: '/rest/quotation/actions' } },
          userWorkspaceId: authContext.type === 'user' && operation.action !== 'apply-parties' ? authContext.userWorkspaceId : null,
        },
      });

      const data = asRecord(result.data);
      if (result.status !== LogicFunctionExecutionStatus.SUCCESS || result.error || data === null || typeof data.success !== 'boolean') {
        return unavailable();
      }
      if (operation.action === 'apply-parties' && data.success === true) {
        if (!app || !partySelections) return unavailable();
        return await this.partyApply.apply({ connectionId: readText(input.connectionId), selections: partySelections,
          allowUpdate: input.allowRemoteVersionUpdate === true, plan: data.plan, authContext, app });
      }
      if (operation.action === 'apply-items' && data.success === true) {
        if (!itemSelections) return invalid();
        return this.itemApply.apply({
          connectionId: readText(input.connectionId),
          selections: itemSelections,
          applyPrices: input.applyPrices === true,
          allowUpdate: input.allowRemoteVersionUpdate === true,
          plan: data.plan,
          draftPriceTransferRequest: input.draftPriceTransferRequest,
          authContext,
        });
      }
      if (operation.action === 'preview-price-transfer' && data.success === true) {
        if (!itemSelections) return invalid();
        return this.itemApply.previewPriceTransfer({
          connectionId: readText(input.connectionId),
          selections: itemSelections,
          allowUpdate: input.allowRemoteVersionUpdate === true,
          plan: data.plan,
          draftPriceTransferRequest: input.draftPriceTransferRequest,
          authContext,
        });
      }
      if (data.success === true && operation.action === 'preview-items-page') return projectItemPreview(data, 'page');
      if (data.success === true && operation.action === 'preview-items') return projectItemPreview(data, 'preview');
      if (data.success === true && operation.action === 'preview-parties-page') return projectPartyPreview(data, 'page');
      if (data.success === true && operation.action === 'preview-parties') return projectPartyPreview(data, 'preview');
      return data;
      };

      if (operation.action === 'preview-quotation-export') {
        const elsewhere = await this.workspaceOrmManager.executeInWorkspaceContext(
          async () => refuseQuotationExportElsewhere(await this.readQuotationExportLedger(
            this.workspaceOrmManager.getRepository<QuotationExportLedgerRow>('accountingSyncOperation', { shouldBypassPermissionChecks: true }),
            quotationId,
          ), readText(input.connectionId)),
          authContext,
        );
        if (elsewhere) return elsewhere;
      }

      // Keep lifecycle mutations out of the window from dispatch to durable apply.
      // The worker still rechecks active state, and each operation owns its own claim.
      if (['apply-items', 'apply-parties', 'execute-item-push', 'execute-quotation-export'].includes(operation.action)) {
        return await this.workspaceOrmManager.executeInWorkspaceContext(
          () => this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
            await acquireAccountingConnectionWorkLock(scope);
            if (operation.action === 'execute-quotation-export') {
              await acquireAccountingQuotationWorkLock(scope, quotationId);
              const elsewhere = refuseQuotationExportElsewhere(await this.readQuotationExportLedger(
                scope.getRepository<QuotationExportLedgerRow>('accountingSyncOperation', { shouldBypassPermissionChecks: true }),
                quotationId,
              ), readText(input.connectionId));
              if (elsewhere) return elsewhere;
            }
            if (operation.action === 'execute-item-push' || operation.action === 'execute-quotation-export') {
              await acquireMockVendorStateLock(scope, readText(input.connectionId));
            }
            if (operation.action === 'execute-quotation-export') {
              if (authContext.type !== 'user') return forbidden();
              return this.executeAuditedQuotationExport(execute, authContext, readText(input.connectionId), quotationId);
            }
            return execute();
          }),
          authContext,
        );
      }
      return await execute();
    } catch {
      // Never disclose worker stack traces, application tokens or vendor credentials.
      return unavailable();
    }
  }

  private async readQuotationExportLedger(
    ledger: { find: (options: object) => Promise<QuotationExportLedgerRow[]> },
    quotationId: string,
  ): Promise<QuotationExportLedgerRow[]> {
    return ledger.find({
      where: { internalEntityId: quotationId, kind: 'QUOTATION_REVISION_PUSH' },
      withDeleted: true,
      select: { id: true, connectionId: true, state: true },
      take: QUOTATION_EXPORT_LEDGER_LIMIT + 1,
    });
  }

  // Intent is durable before dispatch: without the REQUESTED event nothing is sent.
  // Completion is appended separately so a lost audit write never hides a sent document.
  private async executeAuditedQuotationExport(
    execute: () => Promise<unknown>,
    authContext: UserWorkspaceAuthContext,
    connectionId: string,
    quotationId: string,
  ): Promise<unknown> {
    const requestId = randomUUID();
    const actor = buildCreatedByFromFullNameMetadata({
      fullNameMetadata: authContext.workspaceMember.name,
      workspaceMemberId: authContext.workspaceMemberId,
    });
    const subject = { connectionId, subjectType: 'QUOTATION', subjectId: quotationId, report: 'DOCUMENT_EXPORT' };
    await this.customerFinance.appendAccessEvent(requestId, authContext.userWorkspaceId, actor, subject, 'REQUESTED', 'AUTHORIZED');
    let response: unknown;
    try {
      response = await execute();
    } catch {
      response = unavailable();
    }
    const reply = asRecord(response);
    const outcome = asRecord(reply?.outcome);
    const operationId = readText(outcome?.operationId);
    try {
      await this.customerFinance.appendAccessEvent(requestId, authContext.userWorkspaceId, actor,
        { ...subject, ...(operationId ? { operationId } : {}) }, 'COMPLETED',
        reply?.success === true ? 'DOCUMENT_REGISTERED' : readText(reply?.code) || 'ACCOUNTING_RUNTIME_UNAVAILABLE',
        reply?.success === true ? JSON.stringify({ operationId, externalDocumentId: readText(outcome?.externalDocumentId) }) : undefined);
    } catch { /* the REQUESTED event and the ledger claim remain the evidence */ }
    return response;
  }

  private async partyRecordStatus(input: Record<string, unknown>, authContext: WorkspaceAuthContext) {
    const partyType = input.partyType === 'PERSON' || input.partyType === 'COMPANY' ? input.partyType : null;
    const internalPartyId = readText(input.internalPartyId);
    if (!partyType || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(internalPartyId)) return invalid();
    try {
      const roleId = await this.permissions.resolveRoleId(authContext);
      if (!roleId) return forbidden();
      const canManage = await this.permissions.resolveSettingsAuthority(authContext, 'accountingConnection') !== null;
      return await this.workspaceOrmManager.executeInWorkspaceContext(async () => {
        const customer = await this.workspaceOrmManager
          .getRepository<{ id: string; updatedAt: string | Date }>(partyType === 'PERSON' ? 'person' : 'company', { unionOf: [roleId] })
          .findOne({ where: { id: internalPartyId }, select: { id: true, updatedAt: true } });
        if (!customer) return forbidden();
        // Link metadata is read with the caller's own role; a role without access to the
        // accounting objects sees that a link is not visible rather than its contents.
        let links: { id: string; connectionId: string; externalPartyId: string; externalCode: string | null; syncStatus: string; remoteVersion: string | null; lastSyncedAt: string | Date | null }[] = [];
        let linksVisible = true;
        try {
          links = await this.workspaceOrmManager
            .getRepository<(typeof links)[number]>('accountingPartyLink', { unionOf: [roleId] })
            .find({ where: { internalPartyId, partyType }, take: 20,
              select: { id: true, connectionId: true, externalPartyId: true, externalCode: true, syncStatus: true, remoteVersion: true, lastSyncedAt: true } });
        } catch { linksVisible = false; }
        const connections = canManage ? await this.workspaceOrmManager
          .getRepository<{ id: string; name: string; adapterId: string; isActive: boolean; isDefault: boolean }>('accountingConnection', { shouldBypassPermissionChecks: true })
          .find({ where: { isActive: true }, take: 50, select: { id: true, name: true, adapterId: true, isActive: true, isDefault: true } }) : [];
        const operations = canManage ? (await this.workspaceOrmManager
          .getRepository<{ id: string; connectionId: string; kind: string; state: string; errorCode: string | null; attempts: number; externalDocumentId: string | null; createdAt: string | Date; updatedAt: string | Date }>('accountingSyncOperation', { shouldBypassPermissionChecks: true })
          .find({ where: { internalEntityId: internalPartyId }, order: { createdAt: 'DESC' }, take: 50,
            select: { id: true, connectionId: true, kind: true, state: true, errorCode: true, attempts: true, externalDocumentId: true, createdAt: true, updatedAt: true } }))
          .filter((operation) => operation.kind === 'PARTY_CREATE' || operation.kind === 'PARTY_UPDATE').slice(0, 10) : [];
        const names = new Map(connections.map((connection) => [connection.id, connection.name]));
        return {
          success: true, partyType, internalPartyId, canManage, linksVisible,
          customerUpdatedAt: customer.updatedAt instanceof Date ? customer.updatedAt.toISOString() : String(customer.updatedAt),
          links: links.map((link) => ({ ...link, connectionName: names.get(link.connectionId) ?? null })),
          connections: connections.map((connection) => ({ id: connection.id, name: connection.name, adapterId: connection.adapterId, isDefault: connection.isDefault })),
          operations,
        };
      }, authContext);
    } catch {
      return unavailable();
    }
  }
}
