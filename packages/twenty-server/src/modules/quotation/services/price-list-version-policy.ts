import { canonicalQuotationPrice } from 'src/modules/quotation/services/quotation-price-resolution.policy';
import { normalizePriceValidity, normalizePriceValidityDate } from 'src/modules/quotation/services/price-list-policy';

export const BULK_PRICE_ROW_LIMIT = 2000;

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export type LegacyPriceInterval = {
  id: string;
  itemId: string;
  validFrom: string | null;
  validTo: string | null;
};

export type IntervalGroupSummary = {
  validFrom: string | null;
  validTo: string | null;
  priceCount: number;
  itemCount: number;
};

export type MigrationClassification = {
  status: 'EMPTY' | 'COMPATIBLE_SINGLE_GROUP' | 'COMPATIBLE_DISJOINT_LABELS' | 'CONFLICT';
  priceCount: number;
  intervalGroups: IntervalGroupSummary[];
  conflictingItemIds: string[];
  reason: 'ITEM_IN_MULTIPLE_INTERVALS' | 'DUPLICATE_ITEM' | null;
};

export type PublicationPlan =
  | { ok: false; code: 'PRICE_VERSION_DATE_INVALID' | 'PRICE_VERSION_RANGE_INVALID' | 'PRICE_VERSION_START_BEFORE_TODAY' | 'PRICE_VERSION_OVERLAP' }
  | {
      ok: true;
      effectiveFrom: string;
      effectiveTo: string | null;
      closeVersionId: string | null;
      closeEffectiveTo: string | null;
      gapBefore: boolean;
      gapAfter: boolean;
    };

export type PublishedInterval = {
  id: string;
  versionNumber: number;
  effectiveFrom: string | null;
  effectiveTo: string | null;
};

export type BulkPriceRow = { itemId: string; unitPriceExact: string };

const intervalKey = (from: string | null, to: string | null) => `${from ?? ''}\t${to ?? ''}`;

const compareGroups = (left: IntervalGroupSummary, right: IntervalGroupSummary) => {
  const from = (left.validFrom ?? '').localeCompare(right.validFrom ?? '');
  return from === 0 ? (left.validTo ?? '').localeCompare(right.validTo ?? '') : from;
};

// Disjoint legacy labels can share one version. The same item in two labels cannot:
// a version has one price per item, and flattening that history would hide a conflict.
export const classifyLegacyPriceIntervals = (
  prices: readonly LegacyPriceInterval[],
): MigrationClassification => {
  const groups = new Map<string, IntervalGroupSummary & { items: Set<string> }>();
  const itemKeys = new Map<string, Set<string>>();
  const itemCounts = new Map<string, number>();
  for (const price of prices) {
    const key = intervalKey(price.validFrom, price.validTo);
    const group = groups.get(key) ?? {
      validFrom: price.validFrom,
      validTo: price.validTo,
      priceCount: 0,
      itemCount: 0,
      items: new Set<string>(),
    };
    group.priceCount += 1;
    group.items.add(price.itemId);
    group.itemCount = group.items.size;
    groups.set(key, group);
    const keys = itemKeys.get(price.itemId) ?? new Set<string>();
    keys.add(key);
    itemKeys.set(price.itemId, keys);
    itemCounts.set(price.itemId, (itemCounts.get(price.itemId) ?? 0) + 1);
  }
  const multipleIntervals: string[] = [];
  const duplicateItems: string[] = [];
  for (const [itemId, keys] of itemKeys) {
    if (keys.size > 1) multipleIntervals.push(itemId);
    else if ((itemCounts.get(itemId) ?? 0) > 1) duplicateItems.push(itemId);
  }
  const intervalGroups = [...groups.values()]
    .map(({ validFrom, validTo, priceCount, itemCount }) => ({ validFrom, validTo, priceCount, itemCount }))
    .sort(compareGroups);
  if (multipleIntervals.length > 0 || duplicateItems.length > 0) {
    return {
      status: 'CONFLICT',
      priceCount: prices.length,
      intervalGroups,
      conflictingItemIds: [...new Set([...multipleIntervals, ...duplicateItems])],
      reason: multipleIntervals.length > 0 ? 'ITEM_IN_MULTIPLE_INTERVALS' : 'DUPLICATE_ITEM',
    };
  }
  const status = prices.length === 0
    ? 'EMPTY'
    : intervalGroups.length === 1
      ? 'COMPATIBLE_SINGLE_GROUP'
      : 'COMPATIBLE_DISJOINT_LABELS';
  return { status, priceCount: prices.length, intervalGroups, conflictingItemIds: [], reason: null };
};

export const priceListVersionName = (versionNumber: number): string =>
  `نسخه ${String(versionNumber).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit)}`;

export const shiftIsoDay = (iso: string, delta: number): string => {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};

const overlaps = (
  version: PublishedInterval,
  start: string,
  end: string | null,
): boolean => (version.effectiveFrom === null || end === null || version.effectiveFrom <= end)
  && (version.effectiveTo === null || version.effectiveTo >= start);

const byStart = (left: PublishedInterval, right: PublishedInterval) => {
  if (left.effectiveFrom === right.effectiveFrom) return left.versionNumber - right.versionNumber;
  if (left.effectiveFrom === null) return -1;
  if (right.effectiveFrom === null) return 1;
  return left.effectiveFrom < right.effectiveFrom ? -1 : 1;
};

// Mirrors the approved preview: close one open prior that already started,
// and require an explicit confirm for that closure or for a real gap.
export const planPriceListPublication = (input: {
  today: string;
  effectiveFrom: unknown;
  effectiveTo: unknown;
  published: readonly PublishedInterval[];
}): PublicationPlan => {
  let today: string;
  let effectiveFrom: string | null;
  let effectiveTo: string | null;
  try {
    const normalizedToday = normalizePriceValidityDate(input.today);
    if (normalizedToday === null) return { ok: false, code: 'PRICE_VERSION_DATE_INVALID' };
    today = normalizedToday;
    const range = normalizePriceValidity(input.effectiveFrom, input.effectiveTo);
    effectiveFrom = range.validFrom;
    effectiveTo = range.validTo;
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    return { ok: false, code: code === 'PRICE_VALIDITY_RANGE_INVALID' ? 'PRICE_VERSION_RANGE_INVALID' : 'PRICE_VERSION_DATE_INVALID' };
  }
  if (effectiveFrom === null || effectiveFrom < today) return { ok: false, code: 'PRICE_VERSION_START_BEFORE_TODAY' };
  const published = [...input.published].sort(byStart);
  const overlapping = published.filter((version) => overlaps(version, effectiveFrom, effectiveTo));
  const priorCandidates = published.filter((version) => version.effectiveFrom === null || version.effectiveFrom < effectiveFrom);
  const prior = priorCandidates[priorCandidates.length - 1] ?? null;
  const canClose = overlapping.length === 1
    && prior !== null
    && overlapping[0]?.id === prior.id
    && prior.effectiveTo === null
    && (prior.effectiveFrom === null || prior.effectiveFrom <= today);
  if (overlapping.length > 0 && !canClose) return { ok: false, code: 'PRICE_VERSION_OVERLAP' };
  const closeEffectiveTo = canClose && prior ? shiftIsoDay(effectiveFrom, -1) : null;
  const gapBefore = !canClose
    && prior !== null
    && prior.effectiveTo !== null
    && prior.effectiveTo < shiftIsoDay(effectiveFrom, -1);
  const next = effectiveTo === null
    ? undefined
    : published.find((version) => version.effectiveFrom !== null && version.effectiveFrom > effectiveTo);
  const gapAfter = effectiveTo !== null && (next === undefined || next.effectiveFrom! > shiftIsoDay(effectiveTo, 1));
  return {
    ok: true,
    effectiveFrom,
    effectiveTo,
    closeVersionId: canClose && prior ? prior.id : null,
    closeEffectiveTo,
    gapBefore,
    gapAfter,
  };
};

export const publicationNeedsConfirmation = (plan: PublicationPlan): boolean =>
  plan.ok && (plan.closeVersionId !== null || plan.gapBefore || plan.gapAfter);

const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const validateBulkPriceRows = (
  rows: unknown,
): { ok: true; rows: BulkPriceRow[] } | { ok: false; code: 'PRICE_VERSION_ROWS_INVALID' | 'PRICE_VERSION_TOO_LARGE' | 'PRICE_VERSION_ITEM_DUPLICATE' | 'PRICE_AMOUNT_REQUIRED' } => {
  if (!Array.isArray(rows) || rows.length > BULK_PRICE_ROW_LIMIT) {
    return { ok: false, code: !Array.isArray(rows) ? 'PRICE_VERSION_ROWS_INVALID' : 'PRICE_VERSION_TOO_LARGE' };
  }
  const seen = new Set<string>();
  const normalized: BulkPriceRow[] = [];
  for (const row of rows) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) return { ok: false, code: 'PRICE_VERSION_ROWS_INVALID' };
    const itemId = (row as { itemId?: unknown }).itemId;
    const amount = (row as { unitPriceExact?: unknown }).unitPriceExact;
    if (!uuid(itemId) || typeof amount !== 'string' || amount.length > 64) return { ok: false, code: 'PRICE_VERSION_ROWS_INVALID' };
    if (amount.trim() === '') return { ok: false, code: 'PRICE_AMOUNT_REQUIRED' };
    const exact = canonicalQuotationPrice(amount.trim());
    if (exact === null) return { ok: false, code: 'PRICE_AMOUNT_REQUIRED' };
    const key = itemId.toLowerCase();
    if (seen.has(key)) return { ok: false, code: 'PRICE_VERSION_ITEM_DUPLICATE' };
    seen.add(key);
    normalized.push({ itemId: key, unitPriceExact: exact });
  }
  return { ok: true, rows: normalized };
};
