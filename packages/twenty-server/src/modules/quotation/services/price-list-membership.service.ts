import { Injectable, Optional } from '@nestjs/common';
import { In, Raw } from 'typeorm';
import { randomUUID } from 'node:crypto';

import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { PriceListWriteGuardService } from 'src/modules/quotation/services/price-list-write-guard.service';
import { PriceListVersionService } from 'src/modules/quotation/services/price-list-version.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { QuotationQueryValidationException, QuotationQueryValidationExceptionCode } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { acquireCurrencyCatalogExclusiveLock } from 'src/modules/quotation/utils/quotation-currency-lock.util';

export const PRICE_LIST_MEMBERSHIP_ACTIONS = [
  'price-list-members-page',
  'price-list-candidates-page',
  'price-list-member-save',
  'price-list-member-remove',
] as const;
type Body = Record<string, unknown>;
type List = { id: string; code: string | null; name: string; currencyCode: string; isActive: boolean };
type Item = { id: string; name: string; sku: string | null; kind: string; isActive: boolean };
type Price = { id: string; itemId: string; priceListId: string; unitPriceExact: string; validFrom: string | Date | null; validTo: string | Date | null; updatedAt: string | Date };
const PAGE_SIZE = 20;
const failure = (code: string, message: string) => ({ success: false as const, code, message });
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const day = (value: string | Date | null) => value instanceof Date ? value.toISOString().slice(0, 10) : value;
const version = (value: string | Date) => new Date(value).toISOString();
const stale = () => failure('PRICE_MEMBER_STALE', 'قیمت تغییر کرده است؛ فهرست را دوباره بارگذاری کنید.');
const forbidden = () => failure('PERMISSION_MISSING', 'دسترسی لازم به فهرست قیمت یا کالا وجود ندارد.');
const invalid = () => failure('INVALID_INPUT', 'اطلاعات عضویت قیمت معتبر نیست.');

@Injectable()
export class PriceListMembershipService {
  constructor(
    private readonly orm: WorkspaceOrmManager,
    private readonly permissions: QuotationPermissionService,
    private readonly guard: PriceListWriteGuardService,
    @Optional() private readonly versions?: PriceListVersionService,
  ) {}

  async dispatch(action: string, body: Body, auth: WorkspaceAuthContext) {
    if (auth.type !== 'user') return forbidden();
    const roleId = await this.permissions.resolveRoleId(auth);
    if (!roleId) return forbidden();
    const listId = body.priceListId;
    if (!uuid(listId)) return invalid();
    const permission = { unionOf: [roleId] };
    if (action === 'price-list-members-page' || action === 'price-list-candidates-page') {
      const page = body.page ?? 1;
      if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 || page > 50000) return invalid();
      const search = body.search ?? '';
      if (typeof search !== 'string' || search.length > 100) return invalid();
      return this.orm.executeInWorkspaceContext(async () => {
        const list = await this.orm.getRepository<List>('priceList', permission).findOne({ where: { id: listId }, select: { id: true, code: true, name: true, currencyCode: true, isActive: true } });
        if (!list) return forbidden();
        const items = this.orm.getRepository<Item>('catalogItem', permission);
        if (action === 'price-list-candidates-page') {
          const term = search.trim().toLowerCase();
          const literalContains = () => Raw(column => `strpos(lower(coalesce(${column}, '')), :priceSearch) > 0`, { priceSearch: term });
          const where = term ? [{ isActive: true, name: literalContains() }, { isActive: true, sku: literalContains() }] : { isActive: true };
          const select = { id: true, name: true, sku: true, kind: true };
          const total = await items.count({ where, select });
          const actualPage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
          const rows = await items.find({ where, select, order: { name: 'ASC', id: 'ASC' }, skip: (actualPage - 1) * PAGE_SIZE, take: PAGE_SIZE });
          const presentItemIds = this.versions ? await this.versions.presentItemIds(this.orm, listId) : [];
          return { success: true as const, list, rows, total, page: actualPage, pageSize: PAGE_SIZE, presentItemIds };
        }
        const prices = this.orm.getRepository<Price>('price', permission);
        const versionId = this.versions ? await this.versions.currentReadableVersionId(this.orm, listId) : null;
        const where = versionId ? { priceListId: listId, priceListVersionId: versionId } : { priceListId: listId };
        const select = { id: true, itemId: true, priceListId: true, unitPriceExact: true, validFrom: true, validTo: true, updatedAt: true };
        const total = await prices.count({ where, select });
        const actualPage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
        const rows = await prices.find({ where, select, order: { itemId: 'ASC', validFrom: 'ASC', id: 'ASC' }, skip: (actualPage - 1) * PAGE_SIZE, take: PAGE_SIZE });
        const ids = [...new Set(rows.map(row => row.itemId))];
        const labels = ids.length ? await items.find({ where: { id: In(ids) }, select: { id: true, name: true, sku: true, kind: true } }) : [];
        const labelById = new Map(labels.map(item => [item.id, item]));
        return { success: true as const, list, rows: rows.map(row => ({ id: row.id, itemId: row.itemId, item: labelById.get(row.itemId) ?? null, unitPriceExact: row.unitPriceExact, validFrom: day(row.validFrom), validTo: day(row.validTo), version: version(row.updatedAt) })), total, page: actualPage, pageSize: PAGE_SIZE };
      }, auth);
    }
    if (action !== 'price-list-member-save' && action !== 'price-list-member-remove') return invalid();
    const priceId = body.priceId;
    const editing = priceId !== null && priceId !== undefined;
    if ((editing && !uuid(priceId)) || (action === 'price-list-member-remove' && !editing)) return invalid();
    if (editing && (typeof body.expectedVersion !== 'string' || !Number.isFinite(Date.parse(body.expectedVersion)))) return invalid();
    if (action === 'price-list-member-save' && (!uuid(body.itemId) || typeof body.unitPriceExact !== 'string' || body.unitPriceExact.length > 64 || !Object.prototype.hasOwnProperty.call(body, 'validFrom') || !Object.prototype.hasOwnProperty.call(body, 'validTo'))) return invalid();
    const actor = buildCreatedByFromFullNameMetadata({ fullNameMetadata: auth.workspaceMember.name, workspaceMemberId: auth.workspaceMemberId });
    return this.orm.executeInWorkspaceContext(() => this.orm.runInWorkspaceTransaction(async scope => {
      this.guard.assertScope(auth, scope);
      await acquireCurrencyCatalogExclusiveLock(scope);
      await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`quotation-price-list-catalog:${scope.workspaceId}`]);
      const list = await scope.getRepository<List>('priceList', permission).findOne({ where: { id: listId }, select: { id: true } });
      if (!list) return forbidden();
      if (this.versions) {
        const routed = await this.versions.routeLegacyMemberWrite({ scope, auth, permission, actor, action, body, listId });
        if (routed.handled) return routed.result;
      }
      const prices = scope.getRepository<Price>('price', permission);
      const current = editing ? await prices.findOne({ where: { id: priceId as string, priceListId: listId }, select: { id: true, itemId: true, priceListId: true, updatedAt: true } }) : null;
      if (editing && (!current || version(current.updatedAt) !== body.expectedVersion)) return stale();
      if (action === 'price-list-member-remove' && current) {
        const removed = await prices.softDelete({ id: current.id, priceListId: listId });
        if (removed.affected !== 1) throw new QuotationQueryValidationException('PRICE_REMOVE_NOT_CONFIRMED', QuotationQueryValidationExceptionCode.FORBIDDEN);
        return { success: true as const, priceId: current.id };
      }
      const itemId = body.itemId as string;
      const item = await scope.getRepository<Item>('catalogItem', permission).findOne({ where: { id: itemId }, select: { id: true } });
      if (!item || (current && current.itemId !== itemId)) return forbidden();
      const patch: Body = { unitPriceExact: body.unitPriceExact, validFrom: body.validFrom, validTo: body.validTo };
      if (!current) Object.assign(patch, { itemId, priceListId: listId });
      await this.guard.normalizePrice(auth, patch, current?.id, scope);
      if (current) {
        const result = await prices.update({ id: current.id, priceListId: listId }, { ...patch, updatedBy: actor });
        if (result.affected !== 1) throw new QuotationQueryValidationException('PRICE_UPDATE_NOT_CONFIRMED', QuotationQueryValidationExceptionCode.FORBIDDEN);
        return { success: true as const, priceId: current.id };
      }
      const id = randomUUID();
      const result = await prices.insert({ ...patch, id, createdBy: actor, updatedBy: actor });
      if (result.identifiers[0]?.id !== id) throw new QuotationQueryValidationException('PRICE_CREATE_NOT_CONFIRMED', QuotationQueryValidationExceptionCode.FORBIDDEN);
      return { success: true as const, priceId: id };
    }), auth);
  }
}
