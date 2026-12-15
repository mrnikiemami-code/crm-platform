import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import {
  resolveQuotationCatalogPrice,
  selectPublishedPriceListVersion,
  type QuotationPricingItem,
  type QuotationPricingList,
  type QuotationPricingMember,
} from 'src/modules/quotation/services/quotation-price-resolution.policy';
import { normalizePriceValidity } from 'src/modules/quotation/services/price-list-policy';
import { acquireCurrencyCatalogReadLock } from 'src/modules/quotation/utils/quotation-currency-lock.util';
import { readPriceListVersions } from 'src/modules/quotation/utils/price-list-version-read.util';

import { QUOTATION_DRAFT_MAX_LINES } from 'src/modules/quotation/types/quotation-draft-save.type';

const MAX_PAGE = 100;
const MAX_LIST_OPTIONS = 1000;
const uuid = (x: unknown): x is string =>
  typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const failure = (code: string, message: string) => ({ success: false as const, code, message });
const invalid = () => failure('INVALID_INPUT', 'اطلاعات جست‌وجوی کالا معتبر نیست.');
const forbidden = () => failure('PERMISSION_MISSING', 'دسترسی لازم برای انتخاب قیمت وجود ندارد.');
const unavailable = () => failure('PRICE_LIST_UNAVAILABLE', 'فهرست یا قیمت معتبر نیست؛ فهرست را دوباره انتخاب کنید.');
type Cursor = { listId: string | null; search: string; day: string; name: string; itemId: string };
type Row = Record<string, unknown> & {
  id: string; name: string; kind: string; sku: string | null; unit: string;
  unitRecordId: string | null; description: string | null; isActive: boolean;
  basePriceExact: string | null; basePriceCurrencyCode: string | null; priceId?: string;
  memberVersionId?: string;
};
type Unit = { id: string; name: string; isActive: boolean };
const day = (value: string | Date | null) => value instanceof Date ? value.toISOString().slice(0, 10) : value;

const isValidIrrList = (list: QuotationPricingList | null, pricingDay: string): boolean => {
  if (!list || !list.isActive || !list.code?.trim() || list.currencyCode !== 'IRR') return false;
  try {
    const validity = normalizePriceValidity(day(list.validFrom), day(list.validTo));
    return (!validity.validFrom || validity.validFrom <= pricingDay) &&
      (!validity.validTo || validity.validTo >= pricingDay);
  } catch { return false; }
};

type ListOptionRow = QuotationPricingList & { name: string; isDefault: boolean };

const readCursor = (value: unknown, expected: Pick<Cursor, 'listId' | 'search' | 'day'>): Cursor | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > 4096) throw new Error('CURSOR_INVALID');
  const cursor = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<Cursor>;
  if (!cursor || cursor.listId !== expected.listId || cursor.search !== expected.search ||
      cursor.day !== expected.day || typeof cursor.name !== 'string' ||
      cursor.name.length > 1024 || !uuid(cursor.itemId)) throw new Error('CURSOR_INVALID');
  return cursor as Cursor;
};

// Native actor-scoped read. A named-list query starts from Price and joins its
// active CatalogItem BEFORE the SQL limit; base mode never reads a default list.
// The client receives only the current page, not a whole membership-ID array.
// This is a read contract; authoritative save/transition wiring is separate.
@Injectable()
export class QuotationCatalogPickerService {
  constructor(private readonly orm: WorkspaceOrmManager, private readonly permissions: QuotationPermissionService) {}

  // Same actor and calendar policy as the catalog page. Return only bounded
  // valid choices; never substitute a default or expose an inaccessible list.
  async listOptions(body: Record<string, unknown>, auth: WorkspaceAuthContext) {
    if (auth.type !== 'user') return forbidden();
    const roleId = await this.permissions.resolveRoleId(auth);
    if (!roleId) return forbidden();
    if (body.currencyCode !== undefined && body.currencyCode !== 'IRR') return invalid();
    const pricingDay = new Date().toISOString().slice(0, 10);
    return this.orm.executeInWorkspaceContext(() => this.orm.runInWorkspaceTransaction(async scope => {
      await acquireCurrencyCatalogReadLock(scope);
      const rows = await scope.getRepository<ListOptionRow>('priceList', { unionOf: [roleId] }).find({
        where: { isActive: true, currencyCode: 'IRR' },
        select: { id: true, name: true, code: true, currencyCode: true, isActive: true, validFrom: true, validTo: true, isDefault: true },
        order: { name: 'ASC', id: 'ASC' },
        take: MAX_LIST_OPTIONS + 1,
      });
      if (rows.length > MAX_LIST_OPTIONS) return failure('PRICE_LIST_LIMIT', 'تعداد فهرست‌های قیمت بیش از ظرفیت انتخابگر است.');
      const versionRows = await readPriceListVersions(scope, rows.map((row) => row.id));
      const options = rows.filter((row) => {
        if (!row.isActive || !row.code?.trim() || row.currencyCode !== 'IRR' || !row.name?.trim()) return false;
        if (versionRows) {
          const decision = selectPublishedPriceListVersion(versionRows, row.id, pricingDay);
          if (decision.mode === 'VERSION') return true;
          if (decision.mode !== 'LEGACY') return false;
        }
        return isValidIrrList(row, pricingDay);
      }).map(row => ({ id: row.id, name: row.name.trim(), isDefault: row.isDefault === true }));
      return { success: true as const, options, pricingDay };
    }), auth);
  }

  // Exact bounded lookup for transition previews, with the same actor and policy.
  async transitionPreview(body: Record<string, unknown>, auth: WorkspaceAuthContext) {
    const ids = body.itemIds;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > QUOTATION_DRAFT_MAX_LINES ||
        !ids.every(uuid) || new Set(ids).size !== ids.length || body.currencyCode !== 'IRR') return invalid();
    return this.page({ priceListId: body.priceListId, currencyCode: 'IRR', pageSize: QUOTATION_DRAFT_MAX_LINES }, auth, ids);
  }

  async page(body: Record<string, unknown>, auth: WorkspaceAuthContext, exactIds?: string[]) {
    if (auth.type !== 'user') return forbidden();
    const roleId = await this.permissions.resolveRoleId(auth);
    if (!roleId) return forbidden();
    const listId = body.priceListId ?? null;
    const rawSearch = body.search ?? '';
    const pageSize = body.pageSize ?? MAX_PAGE;
    if ((listId !== null && !uuid(listId)) || typeof rawSearch !== 'string' ||
        rawSearch.length > 100 || typeof pageSize !== 'number' ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > (exactIds ? QUOTATION_DRAFT_MAX_LINES : MAX_PAGE) ||
        (body.currencyCode !== undefined && body.currencyCode !== 'IRR')) return invalid();
    const search = rawSearch.trim().toLowerCase();
    const pricingDay = new Date().toISOString().slice(0, 10);
    const context = { listId, search, day: pricingDay };
    let cursor: Cursor | null;
    try { cursor = readCursor(body.afterCursor, context); } catch { return invalid(); }
    const role = { unionOf: [roleId] };
    return this.orm.executeInWorkspaceContext(() => this.orm.runInWorkspaceTransaction(async scope => {
      await acquireCurrencyCatalogReadLock(scope);
      const pricing = { currencyCode: 'IRR', priceListId: listId, pricingDay };
      const list = listId === null ? null :
        await scope.getRepository<QuotationPricingList>('priceList', role).findOne({
          where: { id: listId },
          select: { id: true, code: true, currencyCode: true, isActive: true, validFrom: true, validTo: true },
        });
      const versionRows = listId === null ? null : await readPriceListVersions(scope, [listId]);
      const decision = listId === null || !versionRows
        ? { mode: 'LEGACY' as const }
        : selectPublishedPriceListVersion(versionRows, listId, pricingDay);
      if (listId !== null) {
        if (!list || !list.isActive || !list.code?.trim() || list.currencyCode !== 'IRR') return unavailable();
        if (decision.mode === 'LEGACY' && !isValidIrrList(list, pricingDay)) return unavailable();
        if (decision.mode !== 'LEGACY' && decision.mode !== 'VERSION') return unavailable();
      }

      const query = listId === null
        ? scope.getRepository('catalogItem', role).createQueryBuilder('item')
        : scope.getRepository('price', role).createQueryBuilder('member')
            .innerJoin('member.item', 'item')
            .where('member.priceListId = :listId', { listId });
      if (listId !== null && decision.mode === 'VERSION') {
        query.andWhere('member.priceListVersionId = :versionId', { versionId: decision.version.id });
      } else if (listId !== null) {
        query.andWhere('(member.validFrom IS NULL OR member.validFrom <= :pricingDay)', { pricingDay });
        query.andWhere('(member.validTo IS NULL OR member.validTo >= :pricingDay)', { pricingDay });
      }
      query.select([]);
      for (const field of ['id', 'name', 'kind', 'sku', 'unit', 'unitRecordId', 'description', 'isActive']) {
        query.addSelect('item.' + field, field);
      }
      if (listId === null) {
        query.addSelect('item.basePriceExact', 'basePriceExact');
        query.addSelect('item.basePriceCurrencyCode', 'basePriceCurrencyCode');
      } else {
        // Explicit projection also enforces actor field permissions on Price.
        query.addSelect('member.id', 'priceId');
        query.addSelect('member.unitPriceExact', 'memberAmount');
        query.addSelect('member.validFrom', 'memberFrom');
        query.addSelect('member.validTo', 'memberTo');
        query.addSelect('member.priceListId', 'memberList');
        query.addSelect('member.itemId', 'memberItem');
        if (decision.mode === 'VERSION') query.addSelect('member.priceListVersionId', 'memberVersionId');
      }
      query.andWhere('item.isActive = :active', { active: true });
      if (exactIds) query.andWhere('item.id IN (:...exactIds)', { exactIds });
      if (search) query.andWhere(
        "(strpos(lower(coalesce(item.name, '')), :term) > 0 OR strpos(lower(coalesce(item.sku, '')), :term) > 0)",
        { term: search },
      );
      if (cursor) query.andWhere(
        '(item.name > :lastName OR (item.name = :lastName AND item.id > :lastId))',
        { lastName: cursor.name, lastId: cursor.itemId },
      );
      const rows = await query.orderBy('item.name', 'ASC').addOrderBy('item.id', 'ASC')
        .take(pageSize + 1).getRawMany<Row>();

      // Check the full live membership history for only the bounded page, not
      // just the selected visible row. A hidden overlapping price must not
      // cause a silent choice. Invariant data is never returned to the actor.
      const ids = [...new Set(rows.map(row => row.id))];
      const members = listId !== null && ids.length
        ? await scope.getRepository<QuotationPricingMember>('price', { shouldBypassPermissionChecks: true })
            .find({ where: { priceListId: listId, itemId: In(ids) },
              select: {
                id: true, itemId: true, priceListId: true, unitPriceExact: true, validFrom: true, validTo: true,
                ...(versionRows ? { priceListVersionId: true } : {}),
              }, take: 10001 })
        : [];
      if (members.length > 10000 || ids.length !== rows.length) return unavailable();
      const unitIds = [...new Set(rows.flatMap(row => row.unitRecordId ? [row.unitRecordId] : []))];
      const units = unitIds.length ? await scope.getRepository<Unit>('quotationUnit', role).find({
        where: { id: In(unitIds), isActive: true }, select: { id: true, name: true, isActive: true },
      }) : [];
      const unitsById = new Map(units.map(unit => [unit.id, unit]));
      const items = [];
      for (const row of rows) {
        const item: QuotationPricingItem = {
          id: row.id, isActive: row.isActive,
          basePriceExact: row.basePriceExact ?? null, basePriceCurrencyCode: row.basePriceCurrencyCode ?? null,
        };
        const pricingVersions = decision.mode === 'VERSION' ? versionRows : null;
        const resolved = resolveQuotationCatalogPrice(pricing, item, list, members, pricingVersions);
        if (listId !== null) {
          if (resolved.kind !== 'LIST' || resolved.priceId !== row.priceId) return unavailable();
          // Never expose invariant-only data without actor-visible agreement.
          const visible = resolveQuotationCatalogPrice(pricing, item, list, [{
            id: row.priceId, itemId: String(row.memberItem), priceListId: String(row.memberList),
            unitPriceExact: row.memberAmount as string,
            validFrom: row.memberFrom as string | Date | null,
            validTo: row.memberTo as string | Date | null,
            ...(decision.mode === 'VERSION' ? { priceListVersionId: String(row.memberVersionId ?? '') } : {}),
          }], pricingVersions);
          if (visible.kind !== 'LIST' || visible.unitPriceExact !== resolved.unitPriceExact ||
              visible.validFrom !== resolved.validFrom) return unavailable();
        }
        const unit = row.unitRecordId ? unitsById.get(row.unitRecordId) : undefined;
        items.push({
          id: row.id, name: row.name, kind: row.kind, sku: row.sku, description: row.description,
          unit: unit?.name ?? row.unit, unitRecordId: unit?.id ?? null,
          unitPriceExact: resolved.kind === 'UNAVAILABLE' ? null : resolved.unitPriceExact,
          selectedPriceId: resolved.kind === 'LIST' ? resolved.priceId : null,
          selectedPriceValidFrom: resolved.kind === 'LIST' ? resolved.validFrom : null,
          priceAvailable: resolved.kind !== 'UNAVAILABLE',
          priceMessage: resolved.kind !== 'UNAVAILABLE' ? null :
            resolved.reason === 'CURRENCY_MISMATCH' ? 'ارز قیمت پایه با ارز پیش‌فاکتور یکسان نیست.' : 'قیمت پایه معتبر تعیین نشده است.',
        });
      }
      const page = items.slice(0, pageSize);
      const last = page[page.length - 1];
      return {
        success: true as const, items: page, pageSize, pricingDay, priceListId: listId,
        hasNextPage: items.length > pageSize,
        endCursor: last ? Buffer.from(JSON.stringify({ ...context, name: last.name, itemId: last.id })).toString('base64url') : null,
      };
    }), auth);
  }
}
