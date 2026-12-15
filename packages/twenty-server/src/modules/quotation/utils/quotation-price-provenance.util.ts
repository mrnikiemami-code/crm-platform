import { In } from 'typeorm';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { normalizePriceValidity } from 'src/modules/quotation/services/price-list-policy';
import {
  canonicalQuotationPrice,
  resolveQuotationCatalogPrice,
  type QuotationPricingItem,
  type QuotationPricingList,
  type QuotationPricingMember,
} from 'src/modules/quotation/services/quotation-price-resolution.policy';
import { readPriceListVersions } from 'src/modules/quotation/utils/price-list-version-read.util';

type PriceHeader = {
  currencyCode: string | null;
  selectedPriceListId?: string | null;
  selectedPriceListName?: string | null;
};
type PriceLine = {
  itemId?: string | null;
  unitPriceExact: string | null;
  priceSourceKind?: string | null;
  selectedPriceListId?: string | null;
  selectedPriceId?: string | null;
  selectedPriceValidFrom?: string | Date | null;
};

// Both save and first issuance use the same strict authority. Caller must hold
// the currency read lock before reading the document or acquiring any item lock.
// No mutation of the input or previously stored document.
export const validateQuotationPriceProvenance = async (
  scope: WorkspaceTransactionScope,
  header: PriceHeader,
  lines: readonly PriceLine[],
  roleId: string | null,
  pricingDay: string,
): Promise<{ ok: false } | { ok: true; listName: string | null }> => {
    const listId = header.selectedPriceListId?.trim() || null;
    const refuse = () => ({ ok: false as const });
    const stamp = (value: string | Date | null | undefined) =>
      value instanceof Date ? value.toISOString().slice(0, 10) : value?.trim().slice(0, 10) || null;
    const hasClaim = (line: PriceLine) => !!(line.selectedPriceId || line.selectedPriceListId || line.selectedPriceValidFrom);
    const sourceOf = (line: PriceLine) =>
      line.priceSourceKind ?? (hasClaim(line) ? 'LIST' : line.itemId ? null : 'MANUAL');
    for (const line of lines) {
      const source = sourceOf(line);
      if (source !== 'BASE' && source !== 'LIST' && source !== 'MANUAL') return refuse();
      if (source === 'MANUAL' && hasClaim(line)) return refuse();
      if (source === 'BASE' && (!line.itemId || listId || hasClaim(line))) return refuse();
      if (source === 'LIST' && (!line.itemId || !listId || !line.selectedPriceId || line.selectedPriceListId !== listId)) return refuse();
    }
    // MANUAL waives price equality, not catalog record authority. Lock every
    // referenced item once in canonical order, including manual overrides.
    const itemIds = [...new Set(lines.flatMap(line => line.itemId ? [line.itemId] : []))];
    if (itemIds.length && !roleId) return refuse();
    const keys = itemIds.map(id => JSON.stringify(['accounting-item-target', scope.workspaceId, id])).sort();
    for (const key of keys) await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
    const manualIds = [...new Set(lines.flatMap(line => sourceOf(line) === 'MANUAL' && line.itemId ? [line.itemId] : []))];
    if (manualIds.length) {
      const visibleItems = await scope.getRepository<Pick<QuotationPricingItem, 'id' | 'isActive'>>('catalogItem', { unionOf: [roleId!] }).find({
        where: { id: In(manualIds), isActive: true },
        select: { id: true, isActive: true },
      });
      const visibleIds = new Set(visibleItems.filter(item => item.isActive === true).map(item => item.id));
      if (manualIds.some(id => !visibleIds.has(id))) return refuse();
    }
    if (!listId) {
      if (header.selectedPriceListName) return refuse();
      const base = lines.filter(line => sourceOf(line) === 'BASE');
      if (!base.length) return { ok: true as const, listName: null };
      if (!roleId || !header.currencyCode) return refuse();
      const ids = [...new Set(base.map(line => line.itemId!))];
      const items = await scope.getRepository<QuotationPricingItem>('catalogItem', { unionOf: [roleId] }).find({
        where: { id: In(ids), isActive: true },
        select: { id: true, isActive: true, basePriceExact: true, basePriceCurrencyCode: true },
      });
      const byId = new Map(items.map(item => [item.id, item]));
      for (const line of base) {
        const item = byId.get(line.itemId!);
        if (!item) return refuse();
        const resolved = resolveQuotationCatalogPrice({ priceListId: null, currencyCode: header.currencyCode, pricingDay }, item, null, []);
        if (resolved.kind !== 'BASE' || resolved.unitPriceExact !== canonicalQuotationPrice(line.unitPriceExact)) return refuse();
      }
      return { ok: true as const, listName: null };
    }
    if (!roleId || !header.currencyCode) return refuse();
    const context = { priceListId: listId, currencyCode: header.currencyCode, pricingDay };
    const role = { unionOf: [roleId] };
    const list = await scope.getRepository<QuotationPricingList & { name: string }>('priceList', role)
      .findOne({ where: { id: listId }, select: { id: true, name: true, code: true, currencyCode: true, isActive: true, validFrom: true, validTo: true } });
    if (!list || !list.isActive || !list.code?.trim() || !list.name?.trim() || list.currencyCode !== context.currencyCode) return refuse();
    try {
      const validity = normalizePriceValidity(stamp(list.validFrom), stamp(list.validTo));
      if ((validity.validFrom && validity.validFrom > context.pricingDay) ||
          (validity.validTo && validity.validTo < context.pricingDay)) return refuse();
    } catch { return refuse(); }
    const selected = lines.filter(line => line.selectedPriceId || line.selectedPriceListId || line.selectedPriceValidFrom);
    if (selected.some(line => !line.itemId || !line.selectedPriceId || line.selectedPriceListId !== listId)) return refuse();
    const ids = [...new Set(selected.map(line => line.itemId!))];
    if (ids.length) {
      const items = await scope.getRepository<QuotationPricingItem>('catalogItem', role).find({
        where: { id: In(ids), isActive: true }, select: { id: true, isActive: true },
      });
      const versions = await readPriceListVersions(scope, [listId]);
      const options = {
        where: { itemId: In(ids), priceListId: listId },
        select: {
          id: true, itemId: true, priceListId: true, unitPriceExact: true, validFrom: true, validTo: true,
          ...(versions ? { priceListVersionId: true } : {}),
        },
        take: 10001,
      };
      const visible = await scope.getRepository<QuotationPricingMember>('price', role).find(options);
      const history = await scope.getRepository<QuotationPricingMember>('price', { shouldBypassPermissionChecks: true }).find(options);
      if (visible.length > 10000 || history.length > 10000) return refuse();
      const itemById = new Map(items.map(item => [item.id, item]));
      for (const line of selected) {
        const item = itemById.get(line.itemId!);
        if (!item) return refuse();
        const resolved = resolveQuotationCatalogPrice(context, item, list, history, versions);
        const actorPrice = resolveQuotationCatalogPrice(context, item, list, visible, versions);
        if (resolved.kind !== 'LIST' || actorPrice.kind !== 'LIST' ||
            resolved.priceId !== actorPrice.priceId || resolved.unitPriceExact !== actorPrice.unitPriceExact ||
            resolved.validFrom !== actorPrice.validFrom ||
            resolved.priceId !== line.selectedPriceId || resolved.validFrom !== stamp(line.selectedPriceValidFrom) ||
            resolved.unitPriceExact !== canonicalQuotationPrice(line.unitPriceExact)) return refuse();
      }
    }
    return { ok: true as const, listName: list.name.trim() };
};
