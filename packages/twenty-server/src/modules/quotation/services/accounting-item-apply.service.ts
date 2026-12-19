import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Equal, In, IsNull, Or } from 'typeorm';
import { canonicalQuotationPrice } from 'src/modules/quotation/services/quotation-price-resolution.policy';
import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import {
  parseDraftPriceTransferRequest,
  planDraftPricePatches,
  planBasePricePatches,
  resolveDraftPriceTargets,
  type DraftPriceTransferRequest,
  type PreparedTierPrice,
} from 'src/modules/quotation/services/accounting-price-draft-target.policy';
import { PriceListVersionService } from 'src/modules/quotation/services/price-list-version.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { QuotationQueryValidationException } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { acquireCurrencyCatalogReadLock } from 'src/modules/quotation/utils/quotation-currency-lock.util';
import { acquireQuotationUnitCatalogReadLock } from 'src/modules/quotation/utils/quotation-unit-lock.util';

type Selection = { externalItemId: string; expectedRemoteVersion: string; internalItemId?: string; unitRecordId?: string; kind?: 'PRODUCT' | 'SERVICE' };
type PlanRow = {
  externalItemId: string; remoteVersion: string; action: 'CREATE_CATALOG_ITEM' | 'CREATE_LINK' | 'UPDATE_LINK_VERSION';
  internalItemId: string | null; expectedLinkId: string | null; expectedLinkVersion: string | null;
  code: string; name: string; secondaryName: string | null; priceMicros: string | null;
  unitRecordId: string | null; kind: 'PRODUCT' | 'SERVICE' | null;
  vendorUnitId: string | null; vendorUnitName: string | null; observation: Record<string, unknown> | null;
  tiers: PreparedTierPrice[];
};
type Link = { id: string; connectionId: string; externalItemId: string; itemId: string | null; remoteVersion: string | null; syncStatus: string; observationJson: string | null; deletedAt: string | Date | null };
type Item = { id: string; sku: string | null; name: string; isActive: boolean; unitRecordId: string | null; kind: string; deletedAt: string | Date | null };
type BaseItem = {id:string; isActive:boolean; basePriceExact:string|null; basePriceCurrencyCode:string|null};
const baseSnapshot = (item: BaseItem | null) => ({amount: item?.basePriceExact ? (canonicalQuotationPrice(item.basePriceExact) ?? item.basePriceExact) : null, currencyCode: item?.basePriceCurrencyCode || null});
type Unit = { id: string; name: string; isActive: boolean; accountingCode: string | null };
type ConnectionRow = {
  id: string; isActive: boolean; adapterId: string; adapterVersion: string | null;
  datasetBindingId: string | null; financialSettings: unknown;
};
type ListRow = { id: string; code: string | null; isActive: boolean; currencyCode: string; validFrom?: string|Date|null; validTo?: string|Date|null };
type VersionRow = { id: string; priceListId: string; state: string; updatedAt: string | Date };
type PriceRow = { id: string; itemId: string; priceListId: string; priceListVersionId: string | null; unitPriceExact: string };

const object = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128 && value === value.trim();
const nullableId = (value: unknown): value is string | null => value === null || id(value);
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const stableId = (...parts: string[]): string => {
  const hex = createHash('sha256').update('quotation/accounting-import:' + JSON.stringify(parts)).digest('hex');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16) + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
};
const failure = (code: string, message: string) => ({ success: false as const, code, message });
const validPrice = (value: unknown): value is string => typeof value === 'string' && /^\d{1,24}\.\d{6}$/.test(value);
class ItemApplyRefusal extends Error {
  constructor(readonly code: string) { super(code); }
}
const assert = (condition: unknown, code: string): void => { if (!condition) throw new ItemApplyRefusal(code); };

const parsePreparedTiers = (value: unknown): PreparedTierPrice[] | null => {
  if (!Array.isArray(value) || value.length > 64) return null;
  const tiers: PreparedTierPrice[] = [];
  for (const raw of value) {
    const row = object(raw);
    if (!row || !id(row.sourceKind) || row.sourceKind.length > 64 ||
      !(row.sourcePosition === null || (typeof row.sourcePosition === 'number' && Number.isSafeInteger(row.sourcePosition) && row.sourcePosition >= 1 && row.sourcePosition <= 64)) ||
      !(row.unitPriceExact === null || validPrice(row.unitPriceExact) || (typeof row.unitPriceExact === 'string' && /^\d{1,24}$/.test(row.unitPriceExact))) ||
      typeof row.currencyCode !== 'string' || !/^[A-Z]{3}$/.test(row.currencyCode) || (row.invalid !== undefined && typeof row.invalid !== 'boolean')) return null;
    tiers.push({
      sourceKind: row.sourceKind,
      sourcePosition: row.sourcePosition as number | null,
      unitPriceExact: row.unitPriceExact === null ? null
        : validPrice(row.unitPriceExact) ? row.unitPriceExact
          : `${row.unitPriceExact}.000000`,
      currencyCode: row.currencyCode,
      ...(row.invalid === true ? {invalid:true} : {}),
    });
  }
  return tiers;
};

export const parseAccountingItemSelections = (value: unknown): Selection[] | null => {
  if (!Array.isArray(value) || value.length < 1 || value.length > 25) return null;
  const selections: Selection[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const row = object(raw);
    if (!row || !id(row.externalItemId) || seen.has(row.externalItemId) || !id(row.expectedRemoteVersion) ||
      (row.internalItemId !== undefined && !id(row.internalItemId)) ||
      (row.unitRecordId !== undefined && !id(row.unitRecordId)) ||
      (row.kind !== undefined && row.kind !== 'PRODUCT' && row.kind !== 'SERVICE')) return null;
    seen.add(row.externalItemId);
    selections.push({ externalItemId: row.externalItemId, expectedRemoteVersion: row.expectedRemoteVersion,
      ...(id(row.internalItemId) ? { internalItemId: row.internalItemId } : {}),
      ...(id(row.unitRecordId) ? { unitRecordId: row.unitRecordId } : {}),
      ...(row.kind === 'PRODUCT' || row.kind === 'SERVICE' ? { kind: row.kind } : {}) });
  }
  return selections;
};

// Only the private worker prepares this plan; the authenticated caller cannot
// supply it directly. Independently bind all rows to the actual selections.
export const parseAccountingItemPlan = (value: unknown, connectionId: string, selections: Selection[], applyPrices: boolean, allowUpdate: boolean): PlanRow[] | null => {
  const plan = object(value);
  if (!plan || plan.connectionId !== connectionId || plan.applyPrices !== applyPrices ||
    !Array.isArray(plan.rows) || !Array.isArray(plan.refused) || plan.refused.length !== 0 || plan.rows.length !== selections.length) return null;
  const seen = new Set<string>();
  const rows: PlanRow[] = [];
  for (const raw of plan.rows) {
    const row = object(raw);
    if (!row || !id(row.externalItemId) || seen.has(row.externalItemId) || !id(row.remoteVersion) ||
      !nullableId(row.internalItemId) || !nullableId(row.expectedLinkId) || !nullableId(row.expectedLinkVersion) ||
      !nullableId(row.unitRecordId) || !id(row.code) || !text(row.name) || text(row.name).length > 500 ||
      (row.secondaryName !== null && typeof row.secondaryName !== 'string') ||
      (row.priceMicros !== null && !validPrice(row.priceMicros)) ||
      (row.vendorUnitId !== null && typeof row.vendorUnitId !== 'string') ||
      (row.vendorUnitName !== null && typeof row.vendorUnitName !== 'string') ||
      (row.observation !== null && (!object(row.observation) || JSON.stringify(row.observation).length > 200000))) return null;
    const selected = selections.find(entry => entry.externalItemId === row.externalItemId);
    if (!selected || selected.expectedRemoteVersion !== row.remoteVersion) return null;
    if (row.action === 'CREATE_CATALOG_ITEM') {
      if (row.internalItemId !== null || row.expectedLinkId !== null || row.expectedLinkVersion !== null ||
        !row.unitRecordId || selected.unitRecordId !== row.unitRecordId ||
        (row.kind !== 'PRODUCT' && row.kind !== 'SERVICE') || selected.kind !== row.kind) return null;
    } else if (row.action === 'CREATE_LINK') {
      if (!row.internalItemId || selected.internalItemId !== row.internalItemId || row.expectedLinkId !== null ||
        row.expectedLinkVersion !== null || row.unitRecordId !== (selected.unitRecordId ?? null)) return null;
    } else if (row.action === 'UPDATE_LINK_VERSION') {
      if (!allowUpdate || !row.internalItemId || selected.internalItemId !== row.internalItemId || !row.expectedLinkId || !row.expectedLinkVersion || row.unitRecordId !== (selected.unitRecordId ?? null)) return null;
    } else return null;
    const tiers = applyPrices ? parsePreparedTiers(row.tiers) : [];
    if (tiers === null) return null;
    // An empty price collection is not a price of zero. The target policy decides whether to skip or refuse missing amounts.
    seen.add(row.externalItemId);
    rows.push({ ...(row as unknown as PlanRow), tiers });
  }
  return rows;
};

@Injectable()
export class AccountingItemApplyService {
  constructor(
    private readonly orm: WorkspaceOrmManager,
    private readonly permissions: QuotationPermissionService,
    private readonly priceListVersions: PriceListVersionService,
  ) {}

  async apply(input: {
    connectionId: string;
    selections: Selection[];
    applyPrices: boolean;
    allowUpdate: boolean;
    plan: unknown;
    draftPriceTransferRequest?: unknown;
    authContext: WorkspaceAuthContext;
  }) {
    const { connectionId, selections, applyPrices, allowUpdate, authContext } = input;
    if (authContext.type !== 'user' || await this.permissions.resolveSettingsAuthority(authContext, 'accountingConnection') === null) {
      return failure('FORBIDDEN', 'مجوز انتقال کالا وجود ندارد.');
    }
    // Temporary unversioned prohibition stays effective unless an explicit mapped
    // draft transfer request is present and valid.
    const draftRequest: DraftPriceTransferRequest | null = applyPrices
      ? parseDraftPriceTransferRequest(input.draftPriceTransferRequest)
      : null;
    if (applyPrices && draftRequest === null) {
      return failure('PRICE_VERSION_TARGET_REQUIRED', 'برای دریافت قیمت، تطبیق قیمت پایه یا نسخه قابل ویرایش فهرست قیمت را مشخص کنید.');
    }
    const rows = parseAccountingItemPlan(input.plan, connectionId, selections, applyPrices, allowUpdate);
    if (!rows) return failure('ACCOUNTING_ITEM_PLAN_INVALID', 'اطلاعات انتقال تغییر کرده یا نیازمند تعیین واحد، نوع کالا یا رفع تعارض است.');
    try {
      const outcome = await this.orm.executeInWorkspaceContext(
        () => this.orm.runInWorkspaceTransaction(async scope => {
          // Preserve the native currency -> unit -> price-list -> item lock order.
          await acquireCurrencyCatalogReadLock(scope);
          await acquireQuotationUnitCatalogReadLock(scope);
          if (draftRequest) {
            await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`quotation-price-list-catalog:${scope.workspaceId}`]);
          }
          // A batch is a single transaction. Serialize source/target identities
          // in fixed order; re-read all identities and price state before writes.
          const keys = [...new Set(rows.flatMap(row => [
            JSON.stringify(['accounting-item-source', scope.workspaceId, connectionId, row.externalItemId]),
            JSON.stringify(['accounting-item-sku', scope.workspaceId, row.code]),
            JSON.stringify(['accounting-item-target', scope.workspaceId, row.internalItemId ?? stableId('item', connectionId, row.externalItemId)]),
          ]))].sort();
          for (const key of keys) await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
          const connection = await scope.getRepository<ConnectionRow>('accountingConnection', { shouldBypassPermissionChecks: true }).findOne({
            where: { id: connectionId },
            select: { id: true, isActive: true, adapterId: true, adapterVersion: true, datasetBindingId: true, financialSettings: true },
          });
          assert(connection?.isActive === true && connection.adapterId === 'mock', 'ASAN_LIVE_IMPORT_NOT_APPROVED');
          const items = scope.getRepository<Item>('catalogItem', { shouldBypassPermissionChecks: true });
          const links = scope.getRepository<Link>('accountingItemLink', { shouldBypassPermissionChecks: true });
          const units = scope.getRepository<Unit>('quotationUnit', { shouldBypassPermissionChecks: true });
          let createdItems = 0, createdLinks = 0, updatedLinks = 0, createdPrices = 0, updatedPrices = 0;
          let updatedBasePrices = 0;
          let draftVersionReceipts: { versionId: string; expectedUpdatedAt: string }[] | null = null;
          const at = new Date().toISOString();
          const preparedItems: { itemId: string; tiers: PreparedTierPrice[] }[] = [];
          const createdItemIds = new Set<string>();
          for (const row of rows) {
            // Uniqueness is for the live mapping, not its retired history.
            // Keep tombstones immutable; they do not claim a live source or target.
            const existing = await links.find({ where: { connectionId, externalItemId: row.externalItemId }, withDeleted: false, take: 2 });
            const expected = existing[0];
            if (row.action === 'UPDATE_LINK_VERSION') {
              assert(existing.length === 1 && expected.id === row.expectedLinkId && !expected.deletedAt &&
                expected.itemId === row.internalItemId && expected.remoteVersion === row.expectedLinkVersion && expected.syncStatus === 'LINKED', 'ACCOUNTING_LINK_CONFLICT');
            } else assert(existing.length === 0, 'ACCOUNTING_LINK_CONFLICT');
            const itemId = row.internalItemId ?? stableId('item', connectionId, row.externalItemId);
            let unitRecordId = row.unitRecordId;
            if (row.action === 'CREATE_CATALOG_ITEM') {
              const conflicts = await items.find({ where: [{ id: itemId }, { sku: row.code }], withDeleted: true, take: 2 });
              assert(conflicts.length === 0, 'CATALOG_IDENTITY_CONFLICT');
            } else {
              const item = await items.findOne({ where: { id: itemId }, withDeleted: true });
              assert(item && !item.deletedAt && item.isActive === true && item.unitRecordId && (row.action !== 'CREATE_LINK' || item.sku === row.code), 'CATALOG_IDENTITY_CONFLICT');
              assert(!unitRecordId || unitRecordId === item?.unitRecordId, 'UNIT_MAPPING_REQUIRED');
              unitRecordId = item?.unitRecordId ?? null;
              // Existing CRM names, codes, descriptions and unit assignments stay CRM-owned.
            }
            assert(unitRecordId, 'UNIT_MAPPING_REQUIRED');
            const unit = await units.findOne({ where: { id: unitRecordId! } });
            assert(unit?.isActive === true && !!unit.name.trim(), 'UNIT_MAPPING_REQUIRED');
            // A UI check is not authority. Validate the observed primary unit
            // against the actual locked CRM unit before any item/price/link write.
            // Vendor ids and CRM accounting codes are different namespaces.
            const normalizeUnitName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
            if (row.vendorUnitId?.trim() || row.vendorUnitName?.trim()) {
              assert(row.vendorUnitName?.trim() && unit &&
                normalizeUnitName(row.vendorUnitName) === normalizeUnitName(unit.name), 'UNIT_MAPPING_REQUIRED');
            }
            const reverse = await links.find({ where: { connectionId, itemId }, withDeleted: false, take: 2 });
            assert(row.action === 'UPDATE_LINK_VERSION' ? reverse.length === 1 && reverse[0].id === expected.id : reverse.length === 0, 'ACCOUNTING_LINK_CONFLICT');
            const newLinkId = row.action === 'UPDATE_LINK_VERSION' ? null : await (async () => {
              const firstLinkId = stableId('item-link', connectionId, row.externalItemId);
              // A soft-deleted first generation still owns its primary key.
              // A subsequent confirmed link is a new generation, not a restore
              // or reassignment of a historical record. The transaction holds
              // both live-identity locks before allocating this identifier.
              const prior = await links.findOne({ where: { id: firstLinkId }, withDeleted: true });
              assert(!prior || (!!prior.deletedAt && prior.connectionId === connectionId &&
                prior.externalItemId === row.externalItemId), 'ACCOUNTING_LINK_CONFLICT');
              return prior ? randomUUID() : firstLinkId;
            })();
            if (row.action === 'UPDATE_LINK_VERSION') {
              let old: Record<string, unknown> | null = null;
              try { old = object(JSON.parse(expected.observationJson ?? 'null')); } catch { /* review required */ }
              // A changed remote base unit is not silently mapped to the old CRM unit.
              assert(row.unitRecordId === unitRecordId || (old && old.crmUnitRecordId === unitRecordId && old.vendorUnitId === row.vendorUnitId &&
                old.vendorUnitName === row.vendorUnitName), 'UNIT_MAPPING_REQUIRED');
            }
            if (row.action === 'CREATE_CATALOG_ITEM') {
              const inserted = await items.insert({ id: itemId, name: row.name, sku: row.code, kind: row.kind,
                unit: unit!.name, unitRecordId, secondaryName: row.secondaryName, isActive: true } as never);
              assert(inserted.identifiers[0]?.id === itemId, 'PERSISTENCE_FAILED');
              createdItems++;
              createdItemIds.add(itemId);
            }
            const observationJson = JSON.stringify({ version: '1', capturedAt: at, externalItemId: row.externalItemId,
              crmUnitRecordId: unitRecordId, vendorUnitId: row.vendorUnitId, vendorUnitName: row.vendorUnitName,
              vendorSecondaryUnitName: row.observation?.secondaryUnitName ?? null, observation: row.observation });
            const fields = { externalCode: row.code, remoteVersion: row.remoteVersion, syncStatus: 'LINKED',
              observationJson, observationVersion: '1', observedAt: at, lastSyncedAt: at };
            if (row.action === 'UPDATE_LINK_VERSION') {
              const changed = await links.update({ id: expected.id, remoteVersion: expected.remoteVersion }, fields as never);
              assert(changed.affected === 1, 'ACCOUNTING_LINK_CONFLICT');
              updatedLinks++;
            } else {
              const linkId = newLinkId!;
              const inserted = await links.insert({ id: linkId, connectionId, itemId, externalItemId: row.externalItemId,
                name: row.name + ' @ ' + connectionId.slice(0, 8), ...fields } as never);
              assert(inserted.identifiers[0]?.id === linkId, 'PERSISTENCE_FAILED');
              createdLinks++;
            }
            if (draftRequest) preparedItems.push({ itemId, tiers: row.tiers });
          }
          if (draftRequest && connection) {
            const listIds = [...new Set(draftRequest.targets.map(target => target.priceListId))];
            const versionIds = [...new Set(draftRequest.targets.map(target => target.versionId))];
            const lists = listIds.length === 0 ? [] : await scope.getRepository<ListRow>('priceList', { shouldBypassPermissionChecks: true }).find({
              where: { id: In(listIds) },
              select: { id: true, code: true, isActive: true, currencyCode: true, validFrom:true, validTo:true },
              take: listIds.length,
            });
            const versions = versionIds.length === 0 ? [] : await scope.getRepository<VersionRow>('priceListVersion', { shouldBypassPermissionChecks: true }).find({
              where: { id: In(versionIds) },
              select: { id: true, priceListId: true, state: true, updatedAt: true },
              take: versionIds.length,
            });
            const resolved = resolveDraftPriceTargets(draftRequest, {
              isActive: connection.isActive,
              adapterId: connection.adapterId,
              adapterVersion: connection.adapterVersion,
              datasetBindingId: connection.datasetBindingId,
              financialSettings: connection.financialSettings,
            }, lists, versions);
            if (!resolved.ok) throw new ItemApplyRefusal(resolved.code);
            const patchPlan = resolved.targets.length ? planDraftPricePatches(resolved.targets, resolved.currencyCode, preparedItems, draftRequest.skipMissing) : {ok:true as const,patches:[]};
            if (!patchPlan.ok) throw new ItemApplyRefusal(patchPlan.code);
            assert(authContext.type === 'user', 'FORBIDDEN');
            const roleId = await this.permissions.resolveRoleId(authContext);
            if (!roleId) throw new ItemApplyRefusal('FORBIDDEN');
            const workspaceMemberId = authContext.workspaceMemberId;
            if (!workspaceMemberId) throw new ItemApplyRefusal('FORBIDDEN');
            const actor = buildCreatedByFromFullNameMetadata({
              fullNameMetadata: authContext.workspaceMember.name,
              workspaceMemberId,
            });
            if (resolved.base) {
              const currencies = await scope.getRepository<{id:string;code:string;isActive:boolean}>('quotationCurrency',{unionOf:[roleId]}).find({where:{code:resolved.currencyCode,isActive:true},select:{id:true},take:2});
              assert(currencies.length===1,'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
              const basePlan = planBasePricePatches(resolved.base,resolved.currencyCode,preparedItems,draftRequest.skipMissing);
              if (!basePlan.ok) throw new ItemApplyRefusal(basePlan.code);
              const expectations = draftRequest.baseExpectations ?? [];
              assert(expectations.length === basePlan.patches.length, 'PRICE_BASE_PREVIEW_REQUIRED');
              const baseItems = scope.getRepository<BaseItem & {updatedBy?: typeof actor}>('catalogItem',{unionOf:[roleId]});
              for (const patch of basePlan.patches) {
                const expected = expectations.find(row=>row.itemId===patch.itemId);
                const current = await baseItems.findOne({where:{id:patch.itemId},select:{id:true,isActive:true,basePriceExact:true,basePriceCurrencyCode:true}});
                assert(current?.isActive === true && expected, 'PRICE_ITEM_UNAVAILABLE');
                const old = baseSnapshot(current ?? null);
                // New records did not exist when previewed. The native schema
                // assigns a default base currency (IRR) at insert time even
                // when no price exists. This is our own insert, not a concurrent
                // change. Only waive the currency comparison for that exact
                // freshly-created identity with an absent amount.
                if (createdItemIds.has(patch.itemId)) {
                  assert(expected?.amount === null && expected?.currencyCode === null && old.amount === null, 'PRICE_BASE_STALE');
                } else {
                  assert(old.amount === expected?.amount && old.currencyCode === expected?.currencyCode,'PRICE_BASE_STALE');
                  assert(old.currencyCode === null || old.currencyCode === resolved.currencyCode,'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
                }
                if (old.amount === patch.unitPriceExact && old.currencyCode === resolved.currencyCode) continue;
                const changed = await baseItems.update({
                  id:patch.itemId,isActive:true,
                  // The Workspace ORM hydrates SQL NULL for TEXT as ''. Both
                  // represent an absent base price, but neither is numeric zero.
                  // Keep the comparison in the UPDATE predicate: a populated
                  // price must still match its exact stored text.
                  basePriceExact:current!.basePriceExact == null || current!.basePriceExact === ''
                    ? Or(IsNull(), Equal(''))
                    : current!.basePriceExact,
                  basePriceCurrencyCode:current!.basePriceCurrencyCode == null || current!.basePriceCurrencyCode === ''
                    ? Or(IsNull(), Equal(''))
                    : current!.basePriceCurrencyCode,
                },{basePriceExact:patch.unitPriceExact,basePriceCurrencyCode:resolved.currencyCode,updatedBy:actor});
                if (Number(changed.affected) !== 1) {
                  const latest = await baseItems.findOne({where:{id:patch.itemId},select:{id:true,isActive:true,basePriceExact:true,basePriceCurrencyCode:true}});
                  const actual = baseSnapshot(latest ?? null);
                  assert(latest?.isActive === true, 'PRICE_ITEM_UNAVAILABLE');
                  assert(actual.amount === old.amount && actual.currencyCode === old.currencyCode, 'PRICE_BASE_STALE');
                  throw new ItemApplyRefusal('PRICE_BASE_WRITE_FAILED');
                }
                updatedBasePrices++;
              }
            }
            const priced = draftRequest.targets.length === 0 ? {createdPrices:0,updatedPrices:0,receipts:[]} : await this.priceListVersions.applyAccountingDraftPatchesInScope({
              scope,
              permission: { unionOf: [roleId] },
              actor,
              patches: patchPlan.patches,
              ...(draftRequest.skipMissing ? {allowMissing:true} : {}),
              versionExpectations: draftRequest.targets.map((target) => ({
                versionId: target.versionId,
                priceListId: target.priceListId,
                expectedUpdatedAt: target.expectedUpdatedAt,
              })),
            });
            createdPrices = priced.createdPrices;
            updatedPrices = priced.updatedPrices;
            draftVersionReceipts = priced.receipts;
          }
          return {
            createdItems,
            createdLinks,
            updatedLinks,
            createdPrices,
            updatedPrices,
            updatedBasePrices,
            refused: [],
            ...(draftVersionReceipts ? { draftVersionReceipts } : {}),
          };
        }), authContext,
      );
      return { success: true, outcome };
    } catch (error) {
      if (error instanceof ItemApplyRefusal) {
        return failure(error.code, 'انتقال این دسته انجام نشد؛ هیچ ثبت ناقصی نباید باقی بماند.');
      }
      if (error instanceof QuotationQueryValidationException) {
        const code = error.message.split(':')[0]?.trim() || 'PERSISTENCE_FAILED';
        return failure(code, 'انتقال این دسته انجام نشد؛ هیچ ثبت ناقصی نباید باقی بماند.');
      }
      return failure('PERSISTENCE_FAILED', 'انتقال این دسته انجام نشد؛ هیچ ثبت ناقصی نباید باقی بماند.');
    }
  }

  // Read-only transfer preview: same target/tier planning as apply, zero writes.
  async previewPriceTransfer(input: {
    connectionId: string;
    selections: Selection[];
    allowUpdate: boolean;
    plan: unknown;
    draftPriceTransferRequest: unknown;
    authContext: WorkspaceAuthContext;
  }) {
    const { connectionId, selections, allowUpdate, authContext } = input;
    if (authContext.type !== 'user' || await this.permissions.resolveSettingsAuthority(authContext, 'accountingConnection') === null) {
      return failure('FORBIDDEN', 'مجوز پیش‌نمایش انتقال کالا وجود ندارد.');
    }
    const roleId = await this.permissions.resolveRoleId(authContext);
    if (!roleId) return failure('FORBIDDEN', 'مجوز مشاهده قیمت‌ها وجود ندارد.');
    const permission = { unionOf: [roleId] };
    const draftRequest = parseDraftPriceTransferRequest(input.draftPriceTransferRequest);
    if (draftRequest === null) {
      return failure('PRICE_VERSION_TARGET_REQUIRED', 'برای بررسی قیمت، محل ثبت قیمت را مشخص کنید.');
    }
    const rows = parseAccountingItemPlan(input.plan, connectionId, selections, true, allowUpdate);
    if (!rows) return failure('ACCOUNTING_ITEM_PLAN_INVALID', 'اطلاعات انتقال تغییر کرده یا نیازمند تعیین واحد، نوع کالا یا رفع تعارض است.');
    try {
      const preview = await this.orm.executeInWorkspaceContext(
        () => this.orm.runInWorkspaceTransaction(async (scope) => {
          await acquireCurrencyCatalogReadLock(scope);
          await acquireQuotationUnitCatalogReadLock(scope);
          await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`quotation-price-list-catalog:${scope.workspaceId}`]);
          const connection = await scope.getRepository<ConnectionRow>('accountingConnection', { shouldBypassPermissionChecks: true }).findOne({
            where: { id: connectionId },
            select: { id: true, isActive: true, adapterId: true, adapterVersion: true, datasetBindingId: true, financialSettings: true },
          });
          assert(connection?.isActive === true && connection.adapterId === 'mock', 'ASAN_LIVE_IMPORT_NOT_APPROVED');
          const activeConnection = connection!;
          const listIds = [...new Set(draftRequest.targets.map((target) => target.priceListId))];
          const versionIds = [...new Set(draftRequest.targets.map((target) => target.versionId))];
          const lists = listIds.length === 0 ? [] : await scope.getRepository<ListRow>('priceList', permission).find({
            where: { id: In(listIds) },
            select: { id: true, code: true, isActive: true, currencyCode: true, validFrom:true, validTo:true },
            take: listIds.length,
          });
          const versions = versionIds.length === 0 ? [] : await scope.getRepository<VersionRow>('priceListVersion', permission).find({
            where: { id: In(versionIds) },
            select: { id: true, priceListId: true, state: true, updatedAt: true },
            take: versionIds.length,
          });
          const resolved = resolveDraftPriceTargets(draftRequest, {
            isActive: activeConnection.isActive,
            adapterId: activeConnection.adapterId,
            adapterVersion: activeConnection.adapterVersion,
            datasetBindingId: activeConnection.datasetBindingId,
            financialSettings: activeConnection.financialSettings,
          }, lists, versions);
          if (!resolved.ok) throw new ItemApplyRefusal(resolved.code);
          const preparedItems = rows.map((row) => ({
            itemId: row.internalItemId ?? stableId('item', connectionId, row.externalItemId),
            tiers: row.tiers,
          }));
          const patchPlan = resolved.targets.length ? planDraftPricePatches(resolved.targets, resolved.currencyCode, preparedItems,draftRequest.skipMissing) : {ok:true as const,patches:[]};
          if (!patchPlan.ok) throw new ItemApplyRefusal(patchPlan.code);
          const prices = scope.getRepository<PriceRow>('price', permission);
          const additions: { itemId: string; versionId: string; unitPriceExact: string }[] = [];
          const updates: { itemId: string; versionId: string; from: string; to: string }[] = [];
          const missingAmounts: { itemId: string; sourceKind: string; sourcePosition: number | null }[] = [];
          const reviewedTargets = [...resolved.targets, ...(resolved.base ? [resolved.base] : [])];
          for (const item of preparedItems) {
            for (const target of reviewedTargets) {
              const tier = item.tiers.find(row=>row.sourceKind===target.sourceKind && row.sourcePosition===target.sourcePosition);
              if (!tier || tier.unitPriceExact===null) missingAmounts.push({itemId:item.itemId,sourceKind:target.sourceKind,sourcePosition:target.sourcePosition});
            }
          }
          const baseExpectations: NonNullable<DraftPriceTransferRequest['baseExpectations']> = [];
          const baseChanges: {itemId:string;from:string|null;to:string}[] = [];
          if (resolved.base) {
            const currencies = await scope.getRepository<{id:string;code:string;isActive:boolean}>('quotationCurrency',permission).find({where:{code:resolved.currencyCode,isActive:true},select:{id:true},take:2});
            assert(currencies.length===1,'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
            const basePlan = planBasePricePatches(resolved.base,resolved.currencyCode,preparedItems,draftRequest.skipMissing);
            if (!basePlan.ok) throw new ItemApplyRefusal(basePlan.code);
            const baseItems = scope.getRepository<BaseItem>('catalogItem',permission);
            for (const patch of basePlan.patches) {
              const isNew = rows.some(row=>row.action==='CREATE_CATALOG_ITEM' && stableId('item',connectionId,row.externalItemId)===patch.itemId);
              const current = isNew ? null : await baseItems.findOne({where:{id:patch.itemId},select:{id:true,isActive:true,basePriceExact:true,basePriceCurrencyCode:true}});
              assert(isNew || current?.isActive===true,'PRICE_ITEM_UNAVAILABLE');
              const old = baseSnapshot(current ?? null);
              assert(old.amount===null || canonicalQuotationPrice(old.amount)===old.amount,'INVALID_EXACT_AMOUNT');
              assert(old.currencyCode===null || old.currencyCode===resolved.currencyCode,'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
              baseExpectations.push({itemId:patch.itemId,...old});
              if (old.amount!==patch.unitPriceExact || old.currencyCode!==resolved.currencyCode) baseChanges.push({itemId:patch.itemId,from:old.amount,to:patch.unitPriceExact});
            }
          }
          for (const patch of patchPlan.patches) {
            const current = await prices.findOne({
              where: { priceListVersionId: patch.versionId, itemId: patch.itemId },
              select: { id: true, unitPriceExact: true },
            });
            if (!current) {
              additions.push({
                itemId: patch.itemId,
                versionId: patch.versionId,
                unitPriceExact: patch.unitPriceExact,
              });
            } else if (current.unitPriceExact !== patch.unitPriceExact) {
              updates.push({
                itemId: patch.itemId,
                versionId: patch.versionId,
                from: current.unitPriceExact,
                to: patch.unitPriceExact,
              });
            }
          }
          return {
            selectedItems: rows.length,
            itemIdentities: rows.map((row, index) => ({ externalItemId: row.externalItemId, itemId: preparedItems[index].itemId })),
            newItems: rows.filter((row) => row.action === 'CREATE_CATALOG_ITEM').length,
            existingLinkedItems: rows.filter((row) => row.action !== 'CREATE_CATALOG_ITEM').length,
            destinations: draftRequest.targets,
            additions,
            updates,
            missingAmounts,
            ...(resolved.base ? {baseExpectations,baseChanges} : {}),
            refused: [] as { code: string; detail: string }[],
            wrotePrices: false,
            wroteCatalog: false,
          };
        }),
        authContext,
      );
      return { success: true as const, preview };
    } catch (error) {
      if (error instanceof ItemApplyRefusal) {
        return failure(error.code, 'پیش‌نمایش انتقال قیمت ممکن نشد.');
      }
      return failure('PERSISTENCE_FAILED', 'پیش‌نمایش انتقال قیمت ممکن نشد.');
    }
  }

}
