import { Injectable } from '@nestjs/common';
import { type ObjectLiteral } from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { QuotationQueryValidationException, QuotationQueryValidationExceptionCode } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { canonicalBasePrice } from 'src/modules/quotation/services/catalog-base-price-write-guard.service';
import { persianMessageForQuotationCode } from 'src/modules/quotation/utils/quotation-ui-messages.util';
import { hasConflictingPriceMembership, normalizePriceListCode, normalizePriceListCurrency, normalizePriceValidity } from 'src/modules/quotation/services/price-list-policy';

type Patch = Record<string, unknown>;
type StoredValidity = { validFrom: string | Date | null; validTo: string | Date | null };
const storedDay = (value: string | Date | null | undefined): string | null | undefined => value instanceof Date ? value.toISOString().slice(0, 10) : value;
type ListRow = StoredValidity & {
  id: string;
  code: string | null;
  name: string;
  currencyCode: string;
  isActive: boolean;
  isDefault: boolean;
};
type PriceRow = StoredValidity & { id: string; itemId: string; priceListId: string; unitPriceExact: string; priceListVersionId?: string | null };
type VersionRow = { id: string; priceListId: string; state: string };
const owns = (patch: Patch, key: string) => Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== undefined;
const next = (patch: Patch, key: string, previous: unknown) => owns(patch, key) ? patch[key] : previous;

const refuse = (code: string, message: string): never => {
  throw new QuotationQueryValidationException(code, QuotationQueryValidationExceptionCode.FORBIDDEN, {
    userFriendlyMessage: { id: message, message },
  });
};

const checked = <T>(work: () => T): T => {
  try {
    return work();
  } catch (error) {
    const code = error instanceof Error ? error.message : 'PRICE_VALIDATION_FAILED';
    return refuse(code, persianMessageForQuotationCode(code, 'اطلاعات قیمت معتبر نیست.'));
  }
};

const requiredId = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    return refuse('PRICE_RELATION_REQUIRED', 'کالا و فهرست قیمت معتبر را تعیین کنید.');
  }
  return value.toLowerCase();
};

// Invariant reads use the same locked transaction as native writes when called
// by the transactional hooks. Native role/field/RLS checks still own writes.
// The optional unscoped path is for isolated policy tests, not a write endpoint.
@Injectable()
export class PriceListWriteGuardService {
  constructor(private readonly orm: WorkspaceOrmManager, private readonly permissions: QuotationPermissionService) {}

  assertAuthorizedActor(auth: WorkspaceAuthContext): void {
    if (auth.type !== 'user' && auth.type !== 'apiKey') {
      refuse('PRICE_ACTOR_REQUIRED', 'ثبت قیمت نیازمند دسترسی مجاز است.');
    }
  }

  refuseUnsafeOperation(): never {
    return refuse('PRICE_UNSAFE_OPERATION', 'عملیات گروهی یا حذف قطعی قیمت مجاز نیست.');
  }

  assertScope(auth: WorkspaceAuthContext, scope?: WorkspaceTransactionScope): WorkspaceTransactionScope {
    if (!scope || scope.workspaceId !== auth.workspace.id) return refuse('PRICE_TRANSACTION_REQUIRED', 'ثبت قیمت خارج از تراکنش مجاز نیست.');
    return scope;
  }

  refuseInverseMembership(patch: Patch): void {
    if (owns(patch, 'prices')) refuse('PRICE_MEMBERSHIP_DIRECT_WRITE_REQUIRED', 'عضویت را از جدول قیمت‌ها تغییر دهید.');
  }

  async refuseCatalogHistory(auth: WorkspaceAuthContext, ids: string[], scope?: WorkspaceTransactionScope): Promise<void> {
    const transaction = this.assertScope(auth, scope);
    for (const id of ids) {
      if (await this.prices(transaction).count({ where: { itemId: id }, withDeleted: true }) > 0) {
        refuse('PRICE_ITEM_HISTORY_EXISTS', 'حذف قطعی یا ادغام کالای دارای سابقه قیمت مجاز نیست.');
      }
    }
  }

  private async requireReadable(auth: WorkspaceAuthContext, scope: WorkspaceTransactionScope | undefined, objectName: string, id: string): Promise<void> {
    // Real mutation entry points always supply a transaction. Unscoped usage is
    // reserved for isolated policy tests.
    if (!scope) return;
    this.assertScope(auth, scope);
    const roleId = await this.permissions.resolveRoleId(auth);
    if (!roleId) return refuse('PRICE_REFERENCE_FORBIDDEN', 'دسترسی لازم به رکورد مرتبط وجود ندارد.');
    const row = await scope.getRepository<{ id: string }>(objectName, { unionOf: [roleId] })
      .findOne({ where: { id }, select: { id: true } });
    if (!row) refuse('PRICE_REFERENCE_FORBIDDEN', 'دسترسی لازم به رکورد مرتبط وجود ندارد.');
  }

  private invariantRepository<T extends ObjectLiteral>(name: string, scope?: WorkspaceTransactionScope) {
    const options = { shouldBypassPermissionChecks: true } as const;
    return scope ? scope.getRepository<T>(name, options) : this.orm.getRepository<T>(name, options);
  }

  private lists(scope?: WorkspaceTransactionScope) {
    return this.invariantRepository<ListRow>('priceList', scope);
  }

  private prices(scope?: WorkspaceTransactionScope) {
    return this.invariantRepository<PriceRow>('price', scope);
  }

  private async loadVersions(scope: WorkspaceTransactionScope | undefined, priceListId: string): Promise<VersionRow[] | null> {
    try {
      const repository = this.invariantRepository<VersionRow>('priceListVersion', scope);
      if (!repository || typeof repository.find !== 'function') return null;
      const rows = await repository.find({ where: { priceListId }, select: { id: true, priceListId: true, state: true }, take: 101 });
      return Array.isArray(rows) ? rows : null;
    } catch {
      return null;
    }
  }

  async refusePublishedPriceDelete(auth: WorkspaceAuthContext, id: string, scope?: WorkspaceTransactionScope): Promise<void> {
    this.assertAuthorizedActor(auth);
    const transaction = this.assertScope(auth, scope);
    let row: PriceRow | null;
    try {
      row = await this.prices(transaction).findOne({ where: { id }, select: { id: true, priceListId: true, priceListVersionId: true } });
    } catch {
      return;
    }
    if (!row?.priceListVersionId) return;
    const versions = await this.loadVersions(transaction, row.priceListId);
    const version = versions?.find((item) => item.id === row?.priceListVersionId);
    if (version && version.state.toUpperCase() === 'PUBLISHED') {
      refuse('PRICE_VERSION_LOCKED', 'نسخهٔ منتشرشده قابل ویرایش نیست.');
    }
  }

  refuseDirectPriceWrite(): never {
    return refuse('PRICE_WORKSPACE_REQUIRED', 'قیمت‌ها فقط از داخل پیش‌نویس فهرست قیمت قابل تغییر هستند.');
  }

  refuseDirectVersionWrite(): never {
    return refuse('PRICE_VERSION_DIRECT_WRITE', 'نسخه فهرست قیمت فقط از فضای قیمت‌گذاری تغییر می‌کند.');
  }

  private async inWorkspace(auth: WorkspaceAuthContext, scope: WorkspaceTransactionScope | undefined, work: () => Promise<void>): Promise<void> {
    if (scope) {
      this.assertScope(auth, scope);
      return work();
    }
    return this.orm.executeInWorkspaceContext(work, auth);
  }

  private async requireActiveCurrency(code: string, scope?: WorkspaceTransactionScope): Promise<void> {
    const matches = await this.invariantRepository<{ id: string; code: string; isActive: boolean }>('quotationCurrency', scope).find({ where: { code, isActive: true }, select: { id: true }, take: 2 });
    if (matches.length !== 1) refuse('PRICE_LIST_CURRENCY_INVALID', 'ارز فهرست باید در فضای کاری فعال باشد.');
  }

  async normalizeList(auth: WorkspaceAuthContext, patch: Patch, id?: string, scope?: WorkspaceTransactionScope): Promise<void> {
    this.assertAuthorizedActor(auth);
    this.refuseInverseMembership(patch);
    if (owns(patch, 'deletedAt')) return this.refuseUnsafeOperation();
    await this.inWorkspace(auth, scope, async () => {
      if (id) await this.requireReadable(auth, scope, 'priceList', id);
      const current = id ? await this.lists(scope).findOne({ where: { id } }) : null;
      if (id && !current) return refuse('PRICE_LIST_NOT_FOUND', 'فهرست قیمت پیدا نشد.');
      const rawCode = next(patch, 'code', current?.code);
      if (rawCode == null || (typeof rawCode === 'string' && rawCode.trim() === '')) {
        return refuse('PRICE_LIST_CODE_REQUIRED', 'کد فهرست قیمت را وارد کنید.');
      }
      const code = checked(() => normalizePriceListCode(rawCode));
      if (current?.code && code !== current.code) return refuse('PRICE_LIST_CODE_IMMUTABLE', 'کد فهرست پس از تخصیص قابل تغییر نیست.');
      const name = next(patch, 'name', current?.name);
      if (typeof name !== 'string' || !name.trim() || name.length > 255) return refuse('PRICE_LIST_NAME_REQUIRED', 'نام معتبر فهرست قیمت را وارد کنید.');
      const currency = checked(() => normalizePriceListCurrency(next(patch, 'currencyCode', current?.currencyCode)));
      const isActive = next(patch, 'isActive', current?.isActive ?? true);
      if (typeof isActive !== 'boolean') return refuse('PRICE_LIST_ACTIVE_INVALID', 'وضعیت فهرست معتبر نیست.');
      const validity = checked(() => normalizePriceValidity(next(patch, 'validFrom', storedDay(current?.validFrom)), next(patch, 'validTo', storedDay(current?.validTo))));
      if ((owns(patch, 'validFrom') && validity.validFrom !== (storedDay(current?.validFrom) ?? null)) ||
          (owns(patch, 'validTo') && validity.validTo !== (storedDay(current?.validTo) ?? null))) {
        return refuse('PRICE_WORKSPACE_REQUIRED', 'تاریخ اعتبار فقط هنگام انتشار نسخه فهرست قیمت تعیین می‌شود.');
      }
      if (owns(patch, 'isDefault') && patch.isDefault !== (current?.isDefault ?? false)) {
        return refuse('PRICE_LIST_DEFAULT_IMMUTABLE', 'تغییر پیش‌فرض در این مرحله مجاز نیست.');
      }
      // Codes are reserved across live and removed lists, so historic identity
      // cannot be silently reused. Legacy NULL remains unassigned.
      const duplicates = await this.lists(scope).find({ where: { code }, withDeleted: true, select: { id: true }, take: 2 });
      if (duplicates.some((row) => row.id !== id)) return refuse('PRICE_LIST_CODE_DUPLICATE', 'کد فهرست قیمت تکراری است.');
      if (current && currency !== current.currencyCode) {
        const used = await this.prices(scope).count({ where: { priceListId: current.id }, withDeleted: true });
        if (used > 0) return refuse('PRICE_LIST_CURRENCY_IN_USE', 'ارز فهرست دارای سابقه قیمت قابل تغییر نیست.');
      }
      if (isActive || !current || currency !== current.currencyCode) await this.requireActiveCurrency(currency, scope);
      // Keep changes field-specific on update so actor field permissions are
      // not expanded by unrelated normalized values.
      if (!current || owns(patch, 'code')) patch.code = code;
      if (!current || owns(patch, 'name')) patch.name = name.trim();
      if (!current || owns(patch, 'currencyCode')) patch.currencyCode = currency;
      if (!current || owns(patch, 'validFrom')) patch.validFrom = validity.validFrom;
      if (!current || owns(patch, 'validTo')) patch.validTo = validity.validTo;
    });
  }

  async normalizePrice(auth: WorkspaceAuthContext, patch: Patch, id?: string, scope?: WorkspaceTransactionScope): Promise<void> {
    this.assertAuthorizedActor(auth);
    if (owns(patch, 'deletedAt') || owns(patch, 'item') || owns(patch, 'priceList')) {
      return refuse('PRICE_UNSAFE_RELATION_WRITE', 'کالا و فهرست قیمت را مستقیم انتخاب کنید.');
    }
    await this.inWorkspace(auth, scope, async () => {
      if (id) await this.requireReadable(auth, scope, 'price', id);
      const current = id ? await this.prices(scope).findOne({ where: { id } }) : null;
      if (id && !current) return refuse('PRICE_NOT_FOUND', 'قیمت پیدا نشد.');
      const itemId = requiredId(next(patch, 'itemId', current?.itemId));
      const priceListId = requiredId(next(patch, 'priceListId', current?.priceListId));
      if (current && (itemId !== current.itemId || priceListId !== current.priceListId)) {
        return refuse('PRICE_MEMBERSHIP_IMMUTABLE', 'برای تغییر عضویت، قیمت جدید ایجاد کنید.');
      }
      await this.requireReadable(auth, scope, 'priceList', priceListId);
      await this.requireReadable(auth, scope, 'catalogItem', itemId);
      const list = await this.lists(scope).findOne({ where: { id: priceListId } });
      if (!list || !list.isActive || !list.code) return refuse('PRICE_LIST_UNAVAILABLE', 'فهرست قیمت فعال و دارای کد را انتخاب کنید.');
      const item = await this.invariantRepository<{ id: string; isActive: boolean }>('catalogItem', scope).findOne({ where: { id: itemId } });
      if (!item || !item.isActive) return refuse('PRICE_ITEM_UNAVAILABLE', 'کالا یا خدمت فعال را انتخاب کنید.');
      await this.requireActiveCurrency(checked(() => normalizePriceListCurrency(list.currencyCode)), scope);
      const amount = canonicalBasePrice(next(patch, 'unitPriceExact', current?.unitPriceExact));
      if (amount === null) return refuse('PRICE_AMOUNT_REQUIRED', 'مبلغ قیمت را وارد کنید؛ صفر با قیمت خالی متفاوت است.');
      const versions = await this.loadVersions(scope, priceListId);
      const versionIdValue = next(patch, 'priceListVersionId', current?.priceListVersionId ?? null);
      const versionId = typeof versionIdValue === 'string' ? versionIdValue.toLowerCase() : null;
      if (versions && versions.length > 0) {
        if (!versionId) return refuse('PRICE_VERSION_REQUIRED', 'قیمت باید به یک پیش‌نویس نسخه وصل باشد.');
        if (current?.priceListVersionId && current.priceListVersionId.toLowerCase() !== versionId) {
          return refuse('PRICE_VERSION_LOCKED', 'نسخهٔ منتشرشده قابل ویرایش نیست.');
        }
        const version = versions.find((row) => row.id.toLowerCase() === versionId);
        if (!version || version.state.toUpperCase() !== 'DRAFT') {
          return refuse('PRICE_VERSION_LOCKED', 'نسخهٔ منتشرشده قابل ویرایش نیست.');
        }
        const siblings = await this.prices(scope).find({
          where: { itemId, priceListVersionId: versionId },
          select: { id: true },
          take: 3,
        });
        if (siblings.some((row) => row.id !== id)) return refuse('PRICE_VERSION_ITEM_DUPLICATE', 'این کالا در همین نسخه قبلاً قیمت دارد.');
        // Per-price dates are not the authority once the row belongs to a version.
        if (!current || owns(patch, 'unitPriceExact')) patch.unitPriceExact = amount;
        if (!current) {
          patch.validFrom = null;
          patch.validTo = null;
          patch.priceListVersionId = versionId;
        } else {
          delete patch.validFrom;
          delete patch.validTo;
        }
        if (owns(patch, 'itemId')) patch.itemId = itemId;
        if (owns(patch, 'priceListId')) patch.priceListId = priceListId;
        return;
      }
      const validity = checked(() => normalizePriceValidity(next(patch, 'validFrom', storedDay(current?.validFrom)), next(patch, 'validTo', storedDay(current?.validTo))));
      const existing = await this.prices(scope).find({
        where: { itemId, priceListId },
        select: { id: true, itemId: true, priceListId: true, validFrom: true, validTo: true },
        take: 10001,
      });
      if (existing.length > 10000) return refuse('PRICE_HISTORY_INCOMPLETE', 'سابقه قیمت برای اعتبارسنجی کامل قابل خواندن نیست.');
      const history = existing.map(row => ({
        id: row.id, itemId: row.itemId, priceListId: row.priceListId,
        ...checked(() => normalizePriceValidity(storedDay(row.validFrom), storedDay(row.validTo))),
      }));
      if (checked(() => hasConflictingPriceMembership({ id, itemId, priceListId, ...validity }, history))) {
        return refuse('PRICE_VALIDITY_OVERLAP', 'بازه قیمت این کالا در فهرست انتخابی با قیمت دیگری هم‌پوشانی دارد.');
      }
      if (!current || owns(patch, 'unitPriceExact')) patch.unitPriceExact = amount;
      if (!current || owns(patch, 'validFrom')) patch.validFrom = validity.validFrom;
      if (!current || owns(patch, 'validTo')) patch.validTo = validity.validTo;
      if (owns(patch, 'itemId')) patch.itemId = itemId;
      if (owns(patch, 'priceListId')) patch.priceListId = priceListId;
    });
  }
}
