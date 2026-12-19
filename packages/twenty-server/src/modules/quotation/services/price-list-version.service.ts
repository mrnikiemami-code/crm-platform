import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { In } from 'typeorm';

import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { QuotationQueryValidationException, QuotationQueryValidationExceptionCode } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { PriceListWriteGuardService } from 'src/modules/quotation/services/price-list-write-guard.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import {
  BULK_PRICE_ROW_LIMIT,
  classifyLegacyPriceIntervals,
  planPriceListPublication,
  priceListVersionName,
  publicationNeedsConfirmation,
  validateBulkPriceRows,
  type MigrationClassification,
} from 'src/modules/quotation/services/price-list-version-policy';
import { canonicalQuotationPrice, selectPublishedPriceListVersion } from 'src/modules/quotation/services/quotation-price-resolution.policy';
import { acquireCurrencyCatalogExclusiveLock } from 'src/modules/quotation/utils/quotation-currency-lock.util';

export const PRICE_LIST_VERSION_ACTIONS = [
  'price-list-workspace',
  'price-list-version-create',
  'price-list-version-save',
  'price-list-version-publish',
] as const;

type Body = Record<string, unknown>;
type Permission = { unionOf: string[] };
type Actor = ReturnType<typeof buildCreatedByFromFullNameMetadata>;
type Failure = { success: false; code: string; message: string; migrationReport?: MigrationClassification; notes?: string[] };
type ListRow = {
  id: string;
  code: string | null;
  name: string;
  currencyCode: string;
  isActive: boolean;
  validFrom: string | Date | null;
  validTo: string | Date | null;
};
type VersionRow = {
  id: string;
  priceListId: string;
  name: string;
  versionNumber: number | string;
  state: string;
  effectiveFrom: string | Date | null;
  effectiveTo: string | Date | null;
  updatedAt: string | Date;
};
type PriceRow = {
  id: string;
  itemId: string;
  priceListId: string;
  priceListVersionId?: string | null;
  unitPriceExact: string;
  validFrom?: string | Date | null;
  validTo?: string | Date | null;
  updatedAt?: string | Date;
};
type ItemRow = { id: string; name: string; sku: string | null; kind: string; isActive: boolean };
type RepositorySource = { getRepository: (name: string, permission?: unknown) => { find?: (query: unknown) => Promise<unknown> } };

const PAGE_SIZE = 20;
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const isoDay = (value: string | Date | null | undefined): string | null =>
  value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === 'string' && value ? value.slice(0, 10) : null;
const stamp = (value: string | Date | undefined) => value ? new Date(value).toISOString() : '';
const stateOf = (value: string) => value.toUpperCase();
const versionNumberOf = (value: number | string) => Number(value);
const MESSAGE: Record<string, string> = {
  PERMISSION_MISSING: 'دسترسی لازم به فهرست قیمت یا کالا وجود ندارد.',
  INVALID_INPUT: 'اطلاعات نسخه قیمت معتبر نیست.',
  PRICE_VERSION_MIGRATION_CONFLICT: 'بازهٔ قیمت‌های قدیمی این فهرست با مدل نسخه سازگار نیست و بدون تصمیم صریح منتقل نشد.',
  PRICE_VERSION_DRAFT_EXISTS: 'برای این فهرست یک پیش‌نویس باز وجود دارد.',
  PRICE_VERSION_LOCKED: 'نسخهٔ منتشرشده قابل ویرایش نیست.',
  PRICE_VERSION_STALE: 'نسخه تغییر کرده است؛ صفحه را دوباره بارگذاری کنید.',
  PRICE_VERSION_NOT_FOUND: 'نسخه فهرست قیمت پیدا نشد.',
  PRICE_VERSION_TOO_LARGE: 'تعداد ردیف‌های نسخه از حد مجاز بیشتر است.',
  PRICE_VERSION_ITEM_DUPLICATE: 'این کالا در همین نسخه قبلاً قیمت دارد.',
  PRICE_VERSION_EMPTY: 'نسخه بدون کالا قابل انتشار نیست.',
  PRICE_VERSION_TRANSITION_CONFIRM: 'تغییر بازهٔ اعتبار نیاز به تأیید صریح دارد.',
  PRICE_VERSION_OVERLAP: 'بازه اعتبار با نسخه منتشرشده دیگری تداخل دارد.',
  PRICE_VERSION_DATE_INVALID: 'تاریخ اعتبار نسخه معتبر نیست.',
  PRICE_VERSION_RANGE_INVALID: 'تاریخ پایان نباید قبل از شروع باشد.',
  PRICE_VERSION_START_BEFORE_TODAY: 'تاریخ شروع نباید قبل از امروز باشد.',
  PRICE_VERSION_UNAVAILABLE: 'نسخه‌بندی فهرست قیمت هنوز در این فضا فعال نیست.',
  PRICE_VERSION_SAVE_FAILED: 'ذخیرهٔ قیمت‌ها تأیید نشد.',
  PRICE_AMOUNT_REQUIRED: 'مبلغ قیمت را وارد کنید؛ صفر با مبلغ خالی متفاوت است.',
  PRICE_VERSION_ROWS_INVALID: 'ردیف‌های قیمت معتبر نیست.',
  PRICE_ITEM_UNAVAILABLE: 'کالا یا خدمت فعال را انتخاب کنید.',
  PRICE_LIST_UNAVAILABLE: 'فهرست قیمت فعال و دارای کد را انتخاب کنید.',
  PRICE_MEMBER_STALE: 'قیمت تغییر کرده است؛ فهرست را دوباره بارگذاری کنید.',
};
const failure = (code: string, extra?: Partial<Failure>): Failure => ({ success: false, code, message: MESSAGE[code] ?? 'عملیات نسخه قیمت انجام نشد.', ...extra });
const todayUtc = () => new Date().toISOString().slice(0, 10);
const notesFor = (plan: Extract<ReturnType<typeof planPriceListPublication>, { ok: true }>): string[] => {
  const notes: string[] = [];
  if (plan.closeVersionId && plan.closeEffectiveTo) notes.push(`اعتبار نسخه قبلی تا ${plan.closeEffectiveTo} پایان می‌یابد.`);
  if (plan.gapBefore) notes.push('بین نسخه قبلی و نسخه جدید فاصله بدون قیمت معتبر وجود دارد.');
  if (plan.gapAfter) notes.push('پس از پایان این نسخه، تا شروع نسخه بعدی قیمت معتبر وجود نخواهد داشت.');
  return notes;
};

@Injectable()
export class PriceListVersionService {
  private readonly logger = new Logger(PriceListVersionService.name);

  constructor(
    private readonly orm: WorkspaceOrmManager,
    private readonly permissions: QuotationPermissionService,
    private readonly guard: PriceListWriteGuardService,
  ) {}

  async dispatch(action: string, body: Body, auth: WorkspaceAuthContext) {
    if (action === 'price-list-workspace') return this.workspace(body, auth);
    if (action === 'price-list-version-create') return this.create(body, auth);
    if (action === 'price-list-version-save') return this.save(body, auth);
    if (action === 'price-list-version-publish') return this.publish(body, auth);
    return failure('INVALID_INPUT');
  }

  // Accounting inbound transfer reuses this authority inside the caller's open
  // Workspace ORM transaction. It never opens a nested transaction and never
  // mutates a published/scheduled/historical version.
  async applyAccountingDraftPatchesInScope(input: {
    scope: WorkspaceTransactionScope;
    permission: Permission;
    actor: Actor;
    patches: { versionId: string; priceListId: string; itemId: string; unitPriceExact: string }[];
    versionExpectations: { versionId: string; priceListId: string; expectedUpdatedAt: string }[];
    allowMissing?: boolean;
  }): Promise<{ createdPrices: number; updatedPrices: number; receipts: { versionId: string; expectedUpdatedAt: string }[] }> {
    const { scope, permission, actor, patches, versionExpectations } = input;
    let createdPrices = 0;
    let updatedPrices = 0;
    const prices = scope.getRepository<PriceRow>('price', permission);
    const insertsByVersion = new Map<string, number>();
    // The shared writer is also a security boundary: never accept a patch
    // for a version absent from the locked, explicitly reviewed expectations.
    if (!versionExpectations.length || versionExpectations.length > 64 ||
      (!input.allowMissing && !patches.length) || patches.length > 25 * 64) this.rollback('PRICE_VERSION_ROWS_INVALID');
    const expectedByVersion = new Map<string, string>();
    const expectedLists = new Set<string>();
    for (const expectation of versionExpectations) {
      if (!uuid(expectation.versionId) || !uuid(expectation.priceListId) ||
        !Number.isFinite(Date.parse(expectation.expectedUpdatedAt)) ||
        expectedByVersion.has(expectation.versionId) || expectedLists.has(expectation.priceListId)) {
        this.rollback('PRICE_VERSION_ROWS_INVALID');
      }
      expectedByVersion.set(expectation.versionId, expectation.priceListId);
      expectedLists.add(expectation.priceListId);
    }
    const seenPairs = new Set<string>();
    const touchedVersions = new Set<string>();
    for (const patch of patches) {
      if (!uuid(patch.itemId) || expectedByVersion.get(patch.versionId) !== patch.priceListId ||
        canonicalQuotationPrice(patch.unitPriceExact) !== patch.unitPriceExact) {
        this.rollback('PRICE_VERSION_ROWS_INVALID');
      }
      const pair = JSON.stringify([patch.versionId, patch.itemId]);
      if (seenPairs.has(pair)) this.rollback('PRICE_VERSION_ITEM_DUPLICATE');
      seenPairs.add(pair);
      touchedVersions.add(patch.versionId);
    }
    if (!input.allowMissing && touchedVersions.size !== expectedByVersion.size) this.rollback('PRICE_VERSION_ROWS_INVALID');
    const itemIds = [...new Set(patches.map(patch => patch.itemId))];
    const visibleItems = itemIds.length === 0 ? [] : await scope.getRepository<ItemRow>('catalogItem', permission).find({
      where: { id: In(itemIds) },
      select: { id: true, isActive: true },
      take: itemIds.length,
    });
    if (visibleItems.length !== itemIds.length || visibleItems.some(item => item.isActive !== true)) {
      this.rollback('PRICE_ITEM_UNAVAILABLE');
    }
    for (const expectation of versionExpectations) {
      const version = await this.versionById(scope, permission, expectation.priceListId, expectation.versionId);
      if (!version) this.rollback('PRICE_VERSION_NOT_FOUND');
      if (stateOf(version.state) !== 'DRAFT') this.rollback('PRICE_VERSION_LOCKED');
      if (stamp(version.updatedAt) !== expectation.expectedUpdatedAt) this.rollback('PRICE_VERSION_STALE');
      const list = await this.requireList(scope, permission, expectation.priceListId);
      if (!list?.isActive || !list.code) this.rollback('PRICE_LIST_UNAVAILABLE');
      const existing = await prices.find({
        where: { priceListId: expectation.priceListId, priceListVersionId: expectation.versionId },
        take: BULK_PRICE_ROW_LIMIT + 1,
      });
      if (existing.length > BULK_PRICE_ROW_LIMIT) this.rollback('PRICE_VERSION_TOO_LARGE');
      if (new Set(existing.map((row) => row.itemId)).size !== existing.length) {
        this.rollback('PRICE_VERSION_ITEM_DUPLICATE');
      }
      insertsByVersion.set(expectation.versionId, existing.length);
    }
    for (const patch of patches) {
      const current = await prices.findOne({
        where: { priceListVersionId: patch.versionId, itemId: patch.itemId },
      });
      if (current) {
        if (current.priceListId !== patch.priceListId) this.rollback('PRICE_VERSION_SAVE_FAILED');
        if (current.unitPriceExact !== patch.unitPriceExact) {
          const updated = await prices.update(
            { id: current.id, priceListVersionId: patch.versionId },
            { unitPriceExact: patch.unitPriceExact, updatedBy: actor },
          );
          if (Number(updated.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
          updatedPrices += 1;
        }
        continue;
      }
      const occupied = insertsByVersion.get(patch.versionId) ?? 0;
      if (occupied >= BULK_PRICE_ROW_LIMIT) this.rollback('PRICE_VERSION_TOO_LARGE');
      const id = randomUUID();
      const inserted = await prices.insert({
        id,
        itemId: patch.itemId,
        priceListId: patch.priceListId,
        priceListVersionId: patch.versionId,
        unitPriceExact: patch.unitPriceExact,
        validFrom: null,
        validTo: null,
        createdBy: actor,
        updatedBy: actor,
      });
      if (inserted.identifiers[0]?.id !== id) this.rollback('PRICE_VERSION_SAVE_FAILED');
      insertsByVersion.set(patch.versionId, occupied + 1);
      createdPrices += 1;
    }
    const receipts: { versionId: string; expectedUpdatedAt: string }[] = [];
    for (const expectation of versionExpectations) {
      if (touchedVersions.has(expectation.versionId)) await this.touchVersion(scope, permission, expectation.versionId, actor);
      const fresh = await this.versionById(scope, permission, expectation.priceListId, expectation.versionId);
      if (!fresh || stateOf(fresh.state) !== 'DRAFT') this.rollback('PRICE_VERSION_SAVE_FAILED');
      receipts.push({ versionId: expectation.versionId, expectedUpdatedAt: stamp(fresh.updatedAt) });
    }
    return { createdPrices, updatedPrices, receipts };
  }

  // R02 member writes must not change a published version. A draft is opened by
  // copying the latest published rows, and only that draft receives the edit.
  async routeLegacyMemberWrite(input: {
    scope: WorkspaceTransactionScope;
    auth: WorkspaceAuthContext;
    permission: Permission;
    actor: Actor;
    action: string;
    body: Body;
    listId: string;
  }): Promise<{ handled: false } | { handled: true; result: Failure | { success: true; priceId: string; openedDraft: boolean } }> {
    const installed = await this.probe(input.scope);
    if (!installed) return { handled: false };
    const migrated = await this.ensureListMigrated(input.scope, input.permission, input.actor, input.listId);
    if (!migrated.ok) return { handled: true, result: migrated.failure };
    const draft = await this.ensureLegacyDraft(input.scope, input.permission, input.actor, input.listId, migrated.versions);
    if (!draft.ok) return { handled: true, result: draft.failure };
    const prices = input.scope.getRepository<PriceRow>('price', input.permission);
    const editing = input.body.priceId !== null && input.body.priceId !== undefined;
    if (input.action === 'price-list-member-remove') {
      if (!editing || !uuid(input.body.priceId)) return { handled: true, result: failure('INVALID_INPUT') };
      const source = await prices.findOne({ where: { id: input.body.priceId, priceListId: input.listId } });
      if (!source || stamp(source.updatedAt) !== input.body.expectedVersion) return { handled: true, result: failure('PRICE_MEMBER_STALE') };
      const target = await this.draftRowForItem(prices, draft.version.id, source);
      if (!target) return { handled: true, result: failure('PRICE_MEMBER_STALE') };
      const removed = await prices.softDelete({ id: target.id, priceListVersionId: draft.version.id });
      if (Number(removed.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
      await this.touchVersion(input.scope, input.permission, draft.version.id, input.actor);
      return { handled: true, result: { success: true, priceId: target.id, openedDraft: target.id !== source.id } };
    }
    if (!uuid(input.body.itemId) || typeof input.body.unitPriceExact !== 'string') return { handled: true, result: failure('INVALID_INPUT') };
    const source = editing ? await prices.findOne({ where: { id: input.body.priceId as string, priceListId: input.listId } }) : null;
    if (editing && (!source || stamp(source.updatedAt) !== input.body.expectedVersion || source.itemId !== input.body.itemId)) {
      return { handled: true, result: failure('PRICE_MEMBER_STALE') };
    }
    const existing = source ? await this.draftRowForItem(prices, draft.version.id, source) : await prices.findOne({ where: { priceListVersionId: draft.version.id, itemId: input.body.itemId } });
    if (!source && existing) return { handled: true, result: failure('PRICE_VERSION_ITEM_DUPLICATE') };
    const patch: Body = {
      itemId: input.body.itemId,
      priceListId: input.listId,
      priceListVersionId: draft.version.id,
      unitPriceExact: input.body.unitPriceExact,
      validFrom: null,
      validTo: null,
    };
    await this.guard.normalizePrice(input.auth, patch, existing?.id, input.scope);
    if (existing) {
      const updated = await prices.update({ id: existing.id, priceListVersionId: draft.version.id }, { unitPriceExact: patch.unitPriceExact, updatedBy: input.actor });
      if (Number(updated.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
      await this.touchVersion(input.scope, input.permission, draft.version.id, input.actor);
      return { handled: true, result: { success: true, priceId: existing.id, openedDraft: existing.id !== source?.id } };
    }
    const id = randomUUID();
    const inserted = await prices.insert({ ...patch, id, createdBy: input.actor, updatedBy: input.actor });
    if (inserted.identifiers[0]?.id !== id) this.rollback('PRICE_VERSION_SAVE_FAILED');
    await this.touchVersion(input.scope, input.permission, draft.version.id, input.actor);
    return { handled: true, result: { success: true, priceId: id, openedDraft: true } };
  }

  async currentReadableVersionId(source: RepositorySource, listId: string): Promise<string | null> {
    const versions = await this.readVersions(source, listId);
    return this.preferredVersion(versions ?? [], todayUtc())?.id ?? null;
  }

  async presentItemIds(source: RepositorySource, listId: string): Promise<string[]> {
    try {
      const versionId = await this.currentReadableVersionId(source, listId);
      const repository = source.getRepository('price');
      if (typeof repository.find !== 'function') return [];
      const where = versionId ? { priceListId: listId, priceListVersionId: versionId } : { priceListId: listId };
      const rows = await repository.find({ where, select: { itemId: true }, take: BULK_PRICE_ROW_LIMIT });
      if (!Array.isArray(rows)) return [];
      return rows.flatMap((row) => typeof (row as PriceRow).itemId === 'string' ? [(row as PriceRow).itemId] : []);
    } catch {
      return [];
    }
  }

  private async workspace(body: Body, auth: WorkspaceAuthContext) {
    const listId = body.priceListId;
    const requested = body.versionId;
    if (!uuid(listId) || (requested !== undefined && requested !== null && !uuid(requested))) return failure('INVALID_INPUT');
    return this.inLock(auth, async (scope, permission) => {
      const actor = this.actor(auth);
      const migrated = await this.ensureListMigrated(scope, permission, actor, listId);
      if (!migrated.ok) return migrated.failure;
      return this.workspacePayload(scope, permission, listId, migrated.versions, typeof requested === 'string' ? requested : null, migrated.report);
    });
  }

  private async create(body: Body, auth: WorkspaceAuthContext) {
    const listId = body.priceListId;
    const mode = body.mode;
    const sourceId = body.copyFromVersionId;
    if (!uuid(listId) || (mode !== 'copy' && mode !== 'empty') || (sourceId !== null && sourceId !== undefined && !uuid(sourceId))) return failure('INVALID_INPUT');
    return this.inLock(auth, async (scope, permission) => {
      const actor = this.actor(auth);
      const migrated = await this.ensureListMigrated(scope, permission, actor, listId);
      if (!migrated.ok) return migrated.failure;
      if (migrated.versions.some((version) => stateOf(version.state) === 'DRAFT')) return failure('PRICE_VERSION_DRAFT_EXISTS');
      const list = await this.requireList(scope, permission, listId);
      if (!list?.isActive || !list.code) return failure('PRICE_LIST_UNAVAILABLE');
      const source = mode === 'empty' ? null : this.copySource(migrated.versions, typeof sourceId === 'string' ? sourceId : null);
      if (mode === 'copy' && !source) return failure('PRICE_VERSION_NOT_FOUND');
      const created = await this.insertDraft(scope, permission, actor, listId, migrated.versions, source?.id ?? null);
      const versions = [...migrated.versions, created];
      return this.workspacePayload(scope, permission, listId, versions, created.id, null);
    });
  }

  private async save(body: Body, auth: WorkspaceAuthContext) {
    const listId = body.priceListId;
    const versionId = body.versionId;
    if (!uuid(listId) || !uuid(versionId) || typeof body.expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(body.expectedUpdatedAt))) return failure('INVALID_INPUT');
    const rows = validateBulkPriceRows(body.rows);
    if (!rows.ok) return failure(rows.code);
    return this.inLock(auth, async (scope, permission) => {
      const actor = this.actor(auth);
      const version = await this.versionById(scope, permission, listId, versionId);
      if (!version) return failure('PRICE_VERSION_NOT_FOUND');
      if (stateOf(version.state) !== 'DRAFT') return failure('PRICE_VERSION_LOCKED');
      if (stamp(version.updatedAt) !== body.expectedUpdatedAt) return failure('PRICE_VERSION_STALE');
      const list = await this.requireList(scope, permission, listId);
      if (!list?.isActive || !list.code) return failure('PRICE_LIST_UNAVAILABLE');
      const prices = scope.getRepository<PriceRow>('price', permission);
      const items = scope.getRepository<ItemRow>('catalogItem', permission);
      const itemIds = rows.rows.map((row) => row.itemId);
      const found = itemIds.length ? await items.find({ where: { id: In(itemIds) }, select: { id: true, isActive: true }, take: itemIds.length }) : [];
      if (found.length !== itemIds.length || found.some((item) => item.isActive !== true)) return failure('PRICE_ITEM_UNAVAILABLE');
      const existing = await prices.find({ where: { priceListId: listId, priceListVersionId: versionId }, take: BULK_PRICE_ROW_LIMIT + 1 });
      if (existing.length > BULK_PRICE_ROW_LIMIT) return failure('PRICE_VERSION_TOO_LARGE');
      if (new Set(existing.map((row) => row.itemId)).size !== existing.length) return failure('PRICE_VERSION_ITEM_DUPLICATE');
      const byItem = new Map(existing.map((row) => [row.itemId, row]));
      const incoming = new Set(rows.rows.map((row) => row.itemId));
      for (const row of rows.rows) {
        const current = byItem.get(row.itemId);
        if (current) {
          if (current.unitPriceExact === row.unitPriceExact) continue;
          const updated = await prices.update({ id: current.id, priceListVersionId: versionId }, { unitPriceExact: row.unitPriceExact, updatedBy: actor });
          if (Number(updated.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
        } else {
          const id = randomUUID();
          const inserted = await prices.insert({
            id, itemId: row.itemId, priceListId: listId, priceListVersionId: versionId,
            unitPriceExact: row.unitPriceExact, validFrom: null, validTo: null, createdBy: actor, updatedBy: actor,
          });
          if (inserted.identifiers[0]?.id !== id) this.rollback('PRICE_VERSION_SAVE_FAILED');
        }
      }
      const removed = existing.filter((row) => !incoming.has(row.itemId));
      if (removed.length) {
        const removedIds = removed.map((row) => row.id);
        let deletedCount = 0;
        for (let offset = 0; offset < removedIds.length; offset += 200) {
          const deleted = await prices.softDelete({ id: In(removedIds.slice(offset, offset + 200)), priceListVersionId: versionId });
          deletedCount += Number(deleted.affected ?? 0);
        }
        if (deletedCount !== removed.length) this.rollback('PRICE_VERSION_SAVE_FAILED');
      }
      await this.touchVersion(scope, permission, versionId, actor);
      const fresh = await this.versionById(scope, permission, listId, versionId);
      return { success: true as const, versionId, expectedUpdatedAt: stamp(fresh?.updatedAt) };
    });
  }

  private async publish(body: Body, auth: WorkspaceAuthContext) {
    const listId = body.priceListId;
    const versionId = body.versionId;
    if (!uuid(listId) || !uuid(versionId) || typeof body.expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(body.expectedUpdatedAt)) || typeof body.confirmTransition !== 'boolean' || !Object.prototype.hasOwnProperty.call(body, 'effectiveTo')) return failure('INVALID_INPUT');
    return this.inLock(auth, async (scope, permission) => {
      const actor = this.actor(auth);
      const versions = await this.readVersions(scope, listId);
      if (versions === null) return failure('PRICE_VERSION_UNAVAILABLE');
      const version = versions.find((row) => row.id === versionId);
      if (!version) return failure('PRICE_VERSION_NOT_FOUND');
      if (stateOf(version.state) !== 'DRAFT') return failure('PRICE_VERSION_LOCKED');
      if (stamp(version.updatedAt) !== body.expectedUpdatedAt) return failure('PRICE_VERSION_STALE');
      const list = await this.requireList(scope, permission, listId);
      if (!list?.isActive || !list.code) return failure('PRICE_LIST_UNAVAILABLE');
      const prices = scope.getRepository<PriceRow>('price', permission);
      const rows = await prices.find({ where: { priceListId: listId, priceListVersionId: versionId }, select: { id: true, unitPriceExact: true }, take: BULK_PRICE_ROW_LIMIT + 1 });
      if (!rows.length) return failure('PRICE_VERSION_EMPTY');
      if (rows.length > BULK_PRICE_ROW_LIMIT || rows.some((row) => canonicalQuotationPrice(row.unitPriceExact) === null)) return failure('PRICE_AMOUNT_REQUIRED');
      const plan = planPriceListPublication({
        today: todayUtc(),
        effectiveFrom: body.effectiveFrom,
        effectiveTo: body.effectiveTo,
        published: versions.filter((row) => stateOf(row.state) === 'PUBLISHED').map((row) => ({
          id: row.id,
          versionNumber: versionNumberOf(row.versionNumber),
          effectiveFrom: isoDay(row.effectiveFrom),
          effectiveTo: isoDay(row.effectiveTo),
        })),
      });
      if (!plan.ok) return failure(plan.code);
      const notes = notesFor(plan);
      if (publicationNeedsConfirmation(plan) && body.confirmTransition !== true) {
        return failure('PRICE_VERSION_TRANSITION_CONFIRM', { notes });
      }
      const versionRepository = scope.getRepository<VersionRow>('priceListVersion', permission);
      if (plan.closeVersionId && plan.closeEffectiveTo) {
        const closed = await versionRepository.update({ id: plan.closeVersionId, priceListId: listId, state: 'PUBLISHED' }, { effectiveTo: plan.closeEffectiveTo, updatedBy: actor });
        if (Number(closed.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
      }
      const published = await versionRepository.update({ id: versionId, priceListId: listId, state: 'DRAFT' }, {
        state: 'PUBLISHED', effectiveFrom: plan.effectiveFrom, effectiveTo: plan.effectiveTo, updatedBy: actor,
      });
      if (Number(published.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
      return { success: true as const, versionId, effectiveFrom: plan.effectiveFrom, effectiveTo: plan.effectiveTo, notes };
    });
  }

  private async inLock<T>(auth: WorkspaceAuthContext, work: (scope: WorkspaceTransactionScope, permission: Permission) => Promise<T>): Promise<T | Failure> {
    if (auth.type !== 'user') return failure('PERMISSION_MISSING');
    const roleId = await this.permissions.resolveRoleId(auth);
    if (!roleId) return failure('PERMISSION_MISSING');
    const permission = { unionOf: [roleId] };
    return this.orm.executeInWorkspaceContext(() => this.orm.runInWorkspaceTransaction(async (scope) => {
      this.guard.assertScope(auth, scope);
      await acquireCurrencyCatalogExclusiveLock(scope);
      await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`quotation-price-list-catalog:${scope.workspaceId}`]);
      return work(scope, permission);
    }), auth);
  }

  private actor(auth: WorkspaceAuthContext): Actor {
    if (auth.type !== 'user') this.rollback('PERMISSION_MISSING');
    return buildCreatedByFromFullNameMetadata({ fullNameMetadata: auth.workspaceMember.name, workspaceMemberId: auth.workspaceMemberId });
  }

  private rollback(code: string): never {
    throw new QuotationQueryValidationException(`${code}: price list version write was not confirmed`, QuotationQueryValidationExceptionCode.FORBIDDEN);
  }

  private async probe(scope: WorkspaceTransactionScope): Promise<boolean> {
    try {
      const repository = scope.getRepository<VersionRow>('priceListVersion', { shouldBypassPermissionChecks: true });
      if (typeof repository.find !== 'function') return false;
      await repository.find({ select: { id: true }, take: 1 });
      return true;
    } catch {
      return false;
    }
  }

  private async readVersions(source: RepositorySource, listId: string): Promise<VersionRow[] | null> {
    try {
      const repository = source.getRepository('priceListVersion', { shouldBypassPermissionChecks: true });
      if (typeof repository.find !== 'function') return null;
      const rows = await repository.find({
        where: { priceListId: listId },
        take: 101,
      });
      if (!Array.isArray(rows)) return null;
      return rows as VersionRow[];
    } catch {
      return null;
    }
  }

  private async ensureListMigrated(scope: WorkspaceTransactionScope, permission: Permission, actor: Actor, listId: string): Promise<{ ok: true; versions: VersionRow[]; report: MigrationClassification | null } | { ok: false; failure: Failure }> {
    const existing = await this.readVersions(scope, listId);
    if (existing === null) return { ok: false, failure: failure('PRICE_VERSION_UNAVAILABLE') };
    if (existing.length > 0) return { ok: true, versions: existing, report: null };
    const list = await this.requireList(scope, permission, listId);
    if (!list) return { ok: false, failure: failure('PERMISSION_MISSING') };
    const prices = scope.getRepository<PriceRow>('price', { shouldBypassPermissionChecks: true });
    const rows = await prices.find({
      where: { priceListId: listId },
      select: { id: true, itemId: true, validFrom: true, validTo: true },
      take: BULK_PRICE_ROW_LIMIT + 1,
    });
    if (rows.length > BULK_PRICE_ROW_LIMIT) return { ok: false, failure: failure('PRICE_VERSION_TOO_LARGE') };
    const report = classifyLegacyPriceIntervals(rows.map((row) => ({
      id: row.id,
      itemId: row.itemId,
      validFrom: isoDay(row.validFrom),
      validTo: isoDay(row.validTo),
    })));
    this.logger.log(JSON.stringify({
      event: 'price-list-version-migration',
      listId,
      status: report.status,
      priceCount: report.priceCount,
      intervalGroups: report.intervalGroups,
      conflictingItemCount: report.conflictingItemIds.length,
      reason: report.reason,
    }));
    if (report.status === 'CONFLICT') return { ok: false, failure: failure('PRICE_VERSION_MIGRATION_CONFLICT', { migrationReport: report }) };
    // Empty lists stay draft so first price entry does not require a second "new version" click.
    const initialState = rows.length === 0 ? 'DRAFT' : 'PUBLISHED';
    const id = randomUUID();
    const versions = scope.getRepository<VersionRow>('priceListVersion', permission);
    const inserted = await versions.insert({
      id,
      name: priceListVersionName(1),
      versionNumber: 1,
      state: initialState,
      effectiveFrom: initialState === 'PUBLISHED' ? isoDay(list.validFrom) : null,
      effectiveTo: initialState === 'PUBLISHED' ? isoDay(list.validTo) : null,
      priceListId: listId,
      createdBy: actor,
      updatedBy: actor,
    });
    if (inserted.identifiers[0]?.id !== id) this.rollback('PRICE_VERSION_SAVE_FAILED');
    if (rows.length) {
      // Workspace ORM refuses updates larger than 200 rows in one statement.
      const ids = rows.map((row) => row.id);
      for (let offset = 0; offset < ids.length; offset += 200) {
        await prices.update({ id: In(ids.slice(offset, offset + 200)) }, { priceListVersionId: id });
      }
      const linked = await prices.count({
        where: { priceListId: listId, priceListVersionId: id },
        select: { id: true },
      });
      if (linked !== rows.length) this.rollback('PRICE_VERSION_SAVE_FAILED');
    }
    const created = await versions.findOne({ where: { id, priceListId: listId } });
    if (!created) this.rollback('PRICE_VERSION_SAVE_FAILED');
    return { ok: true, versions: [created], report };
  }

  private async ensureLegacyDraft(scope: WorkspaceTransactionScope, permission: Permission, actor: Actor, listId: string, versions: VersionRow[]): Promise<{ ok: true; version: VersionRow } | { ok: false; failure: Failure }> {
    const draft = versions.find((version) => stateOf(version.state) === 'DRAFT');
    if (draft) return { ok: true, version: draft };
    const source = this.copySource(versions, null);
    if (!source) return { ok: false, failure: failure('PRICE_VERSION_NOT_FOUND') };
    const created = await this.insertDraft(scope, permission, actor, listId, versions, source.id);
    versions.push(created);
    return { ok: true, version: created };
  }

  private copySource(versions: readonly VersionRow[], requested: string | null): VersionRow | null {
    if (requested) return versions.find((version) => version.id === requested) ?? null;
    return [...versions].sort((left, right) => versionNumberOf(right.versionNumber) - versionNumberOf(left.versionNumber))[0] ?? null;
  }

  private async insertDraft(scope: WorkspaceTransactionScope, permission: Permission, actor: Actor, listId: string, versions: readonly VersionRow[], sourceId: string | null): Promise<VersionRow> {
    const nextNumber = versions.reduce((max, version) => Math.max(max, versionNumberOf(version.versionNumber)), 0) + 1;
    const id = randomUUID();
    const repository = scope.getRepository<VersionRow>('priceListVersion', permission);
    const inserted = await repository.insert({
      id,
      name: priceListVersionName(nextNumber),
      versionNumber: nextNumber,
      state: 'DRAFT',
      effectiveFrom: null,
      effectiveTo: null,
      priceListId: listId,
      createdBy: actor,
      updatedBy: actor,
    });
    if (inserted.identifiers[0]?.id !== id) this.rollback('PRICE_VERSION_SAVE_FAILED');
    if (sourceId) {
      const prices = scope.getRepository<PriceRow>('price', permission);
      const sourceRows = await prices.find({ where: { priceListId: listId, priceListVersionId: sourceId }, take: BULK_PRICE_ROW_LIMIT + 1 });
      if (sourceRows.length > BULK_PRICE_ROW_LIMIT) this.rollback('PRICE_VERSION_TOO_LARGE');
      if (sourceRows.length) {
        // Copied rows do not keep per-price intervals. The draft has no dates until publish.
        const copies = sourceRows.map((row) => ({
          id: randomUUID(),
          itemId: row.itemId,
          priceListId: listId,
          priceListVersionId: id,
          unitPriceExact: row.unitPriceExact,
          validFrom: null,
          validTo: null,
          createdBy: actor,
          updatedBy: actor,
        }));
        let copiedCount = 0;
        for (let offset = 0; offset < copies.length; offset += 200) {
          const chunk = copies.slice(offset, offset + 200);
          const copied = await prices.insert(chunk);
          copiedCount += copied.identifiers.length;
        }
        if (copiedCount !== copies.length) this.rollback('PRICE_VERSION_SAVE_FAILED');
      }
    }
    const created = await repository.findOne({ where: { id, priceListId: listId } });
    if (!created) this.rollback('PRICE_VERSION_SAVE_FAILED');
    return created;
  }

  private async draftRowForItem(prices: { findOne: (query: unknown) => Promise<PriceRow | null> }, versionId: string, source: PriceRow): Promise<PriceRow | null> {
    if (source.priceListVersionId === versionId) return source;
    return prices.findOne({ where: { priceListVersionId: versionId, itemId: source.itemId } });
  }

  private async touchVersion(scope: WorkspaceTransactionScope, permission: Permission, versionId: string, actor: Actor): Promise<void> {
    const updated = await scope.getRepository<VersionRow>('priceListVersion', permission).update({ id: versionId }, { updatedBy: actor });
    if (Number(updated.affected) !== 1) this.rollback('PRICE_VERSION_SAVE_FAILED');
  }

  private async versionById(scope: WorkspaceTransactionScope, permission: Permission, listId: string, versionId: string): Promise<VersionRow | null> {
    return scope.getRepository<VersionRow>('priceListVersion', permission).findOne({ where: { id: versionId, priceListId: listId } });
  }

  private async requireList(scope: WorkspaceTransactionScope, permission: Permission, listId: string): Promise<ListRow | null> {
    return scope.getRepository<ListRow>('priceList', permission).findOne({
      where: { id: listId },
      select: { id: true, code: true, name: true, currencyCode: true, isActive: true, validFrom: true, validTo: true },
    });
  }

  private preferredVersion(versions: readonly VersionRow[], day: string): VersionRow | null {
    const draft = versions.find((version) => stateOf(version.state) === 'DRAFT');
    if (draft) return draft;
    const decision = selectPublishedPriceListVersion(versions.map((version) => ({
      id: version.id,
      priceListId: version.priceListId,
      state: stateOf(version.state),
      effectiveFrom: version.effectiveFrom,
      effectiveTo: version.effectiveTo,
    })), versions[0]?.priceListId ?? '', day);
    if (decision.mode === 'VERSION') return versions.find((version) => version.id === decision.version.id) ?? null;
    return [...versions].sort((left, right) => versionNumberOf(right.versionNumber) - versionNumberOf(left.versionNumber))[0] ?? null;
  }

  private async workspacePayload(scope: WorkspaceTransactionScope, permission: Permission, listId: string, versions: VersionRow[], requestedId: string | null, report: MigrationClassification | null) {
    const list = await this.requireList(scope, permission, listId);
    if (!list) return failure('PERMISSION_MISSING');
    const day = todayUtc();
    const current = (requestedId ? versions.find((version) => version.id === requestedId) : null) ?? this.preferredVersion(versions, day);
    if (!current) return failure('PRICE_VERSION_NOT_FOUND');
    const prices = scope.getRepository<PriceRow>('price', permission);
    const items = scope.getRepository<ItemRow>('catalogItem', permission);
    const rows = await prices.find({
      where: { priceListId: listId, priceListVersionId: current.id },
      select: { id: true, itemId: true, unitPriceExact: true },
      order: { itemId: 'ASC', id: 'ASC' },
      take: BULK_PRICE_ROW_LIMIT + 1,
    });
    if (rows.length > BULK_PRICE_ROW_LIMIT) return failure('PRICE_VERSION_TOO_LARGE');
    const ids = [...new Set(rows.map((row) => row.itemId))];
    const labels = ids.length ? await items.find({ where: { id: In(ids) }, select: { id: true, name: true, sku: true, kind: true, isActive: true } }) : [];
    const labelById = new Map(labels.map((item) => [item.id, item]));
    let currencyName = list.currencyCode;
    try {
      const currency = await scope.getRepository<{ name: string }>('quotationCurrency', permission).find({ where: { code: list.currencyCode }, select: { name: true }, take: 1 });
      if (currency[0]?.name) currencyName = currency[0].name;
    } catch {
      currencyName = list.currencyCode;
    }
    const mapped = rows.map((row) => {
      const item = labelById.get(row.itemId);
      return {
        id: row.id,
        itemId: row.itemId,
        item: item && (item.kind === 'PRODUCT' || item.kind === 'SERVICE') ? { id: item.id, name: item.name, sku: item.sku, kind: item.kind } : null,
        unitPriceExact: row.unitPriceExact,
      };
    });
    const pricedCount = mapped.filter((row) => canonicalQuotationPrice(row.unitPriceExact) !== null).length;
    return {
      success: true as const,
      today: day,
      pageSize: PAGE_SIZE,
      list: { id: list.id, name: list.name, code: list.code, currencyCode: list.currencyCode, currencyName, isActive: list.isActive },
      migrationReport: report,
      currentVersionId: current.id,
      editable: stateOf(current.state) === 'DRAFT' && list.isActive && Boolean(list.code),
      counts: { total: mapped.length, priced: pricedCount, missing: mapped.length - pricedCount },
      versions: [...versions].sort((left, right) => versionNumberOf(right.versionNumber) - versionNumberOf(left.versionNumber)).map((version) => ({
        id: version.id,
        versionNumber: versionNumberOf(version.versionNumber),
        name: version.name,
        state: stateOf(version.state) === 'DRAFT' ? 'DRAFT' as const : 'PUBLISHED' as const,
        effectiveFrom: isoDay(version.effectiveFrom),
        effectiveTo: isoDay(version.effectiveTo),
        updatedAt: stamp(version.updatedAt),
      })),
      rows: mapped,
    };
  }
}
