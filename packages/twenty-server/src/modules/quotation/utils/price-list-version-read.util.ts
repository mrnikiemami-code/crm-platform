import { In } from 'typeorm';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import {
  selectPublishedPriceListVersion,
  type QuotationPricingVersion,
} from 'src/modules/quotation/services/quotation-price-resolution.policy';

type VersionReader = {
  getRepository: (name: string, options?: unknown) => { find?: (options: unknown) => Promise<unknown> };
};

const isoDay = (value: string | Date | null | undefined): string | null =>
  value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === 'string' && value ? value.slice(0, 10) : null;

// Null means the version object is not installed yet. An empty array means it is
// installed and this query found nothing, so callers keep the legacy price intervals.
export const readPriceListVersions = async (
  scope: VersionReader,
  listIds: readonly string[],
): Promise<QuotationPricingVersion[] | null> => {
  if (!listIds.length) return [];
  try {
    const repository = scope.getRepository('priceListVersion', { shouldBypassPermissionChecks: true });
    if (typeof repository?.find !== 'function') return null;
    const rows = await repository.find({
      where: { priceListId: In([...listIds]) },
      select: { id: true, priceListId: true, state: true, effectiveFrom: true, effectiveTo: true },
      take: 1001,
    });
    if (!Array.isArray(rows)) return null;
    return rows.flatMap((row) => {
      const version = row as Partial<QuotationPricingVersion>;
      if (!version.id || !version.priceListId || !version.state) return [];
      return [{
        id: version.id,
        priceListId: version.priceListId,
        state: String(version.state).toUpperCase(),
        effectiveFrom: version.effectiveFrom ?? null,
        effectiveTo: version.effectiveTo ?? null,
      }];
    });
  } catch {
    return null;
  }
};

export const activePublishedVersion = (
  versions: readonly QuotationPricingVersion[] | null,
  priceListId: string,
  pricingDay: string,
) => versions === null
  ? ({ mode: 'LEGACY' } as const)
  : selectPublishedPriceListVersion(versions, priceListId, pricingDay);
