import { canonicalQuotationPrice } from 'src/modules/quotation/services/quotation-price-resolution.policy';
import {
  documentedSourceStatus,
  isPriceTierMappingBindingStale,
  parsePriceTierMappingDocument,
  priceTierMappingRevision,
  readConnectionCommercialCurrency,
  readPriceTierMappingFromFinancialSettings,
  type PriceTierMappingEntry,
} from 'src/modules/quotation/utils/price-tier-mapping.util';

export type DraftPriceTarget = {
  mappingId: string;
  priceListId: string;
  versionId: string;
  expectedUpdatedAt: string;
};

export type DraftPriceTransferRequest = {
  expectedMappingRevision: string;
  expectedAdapterVersion: string;
  expectedDatasetBindingId: string | null;
  targets: DraftPriceTarget[];
  baseMappingId?: string;
  directBasePrice?: true;
  skipMissing?: boolean;
  baseExpectations?: { itemId: string; amount: string | null; currencyCode: string | null }[];
};

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 128 && value === value.trim();
const stamp = (value: unknown): string | null => {
  if (!(value instanceof Date) && typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

// The client confirms identities and revisions only. It never supplies price
// amounts, source tier positions, a default-list fallback or a publication date.
export const parseDraftPriceTransferRequest = (value: unknown): DraftPriceTransferRequest | null => {
  const raw = record(value);
  if (!raw || typeof raw.expectedMappingRevision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(raw.expectedMappingRevision) ||
    !nonempty(raw.expectedAdapterVersion) ||
    !(raw.expectedDatasetBindingId === null || nonempty(raw.expectedDatasetBindingId)) ||
    !Array.isArray(raw.targets) || raw.targets.length > 64 || (raw.targets.length === 0 && !uuid(raw.baseMappingId) && raw.directBasePrice !== true) ||
    (raw.baseMappingId !== undefined && !uuid(raw.baseMappingId)) ||
    (raw.directBasePrice !== undefined && (raw.directBasePrice !== true || raw.baseMappingId !== undefined || raw.targets.length !== 0)) ||
    (raw.skipMissing !== undefined && typeof raw.skipMissing !== 'boolean')) return null;
  const targets: DraftPriceTarget[] = [];
  const mappings = new Set<string>();
  const lists = new Set<string>();
  const versions = new Set<string>();
  for (const entry of raw.targets) {
    const row = record(entry);
    if (!row || !uuid(row.mappingId) || !uuid(row.priceListId) || !uuid(row.versionId) ||
      typeof row.expectedUpdatedAt !== 'string' || stamp(row.expectedUpdatedAt) !== row.expectedUpdatedAt ||
      mappings.has(row.mappingId) || lists.has(row.priceListId) || versions.has(row.versionId)) return null;
    mappings.add(row.mappingId);
    lists.add(row.priceListId);
    versions.add(row.versionId);
    targets.push({ mappingId: row.mappingId, priceListId: row.priceListId,
      versionId: row.versionId, expectedUpdatedAt: row.expectedUpdatedAt });
  }
  if (typeof raw.baseMappingId === 'string' && mappings.has(raw.baseMappingId)) return null;
  const baseExpectations: NonNullable<DraftPriceTransferRequest['baseExpectations']> = [];
  if (raw.baseExpectations !== undefined) {
    if ((!raw.baseMappingId && raw.directBasePrice !== true) || !Array.isArray(raw.baseExpectations) || raw.baseExpectations.length > 25) return null;
    for (const entry of raw.baseExpectations) {
      const row = record(entry);
      if (!row || !uuid(row.itemId) || baseExpectations.some(expectation => expectation.itemId === row.itemId) ||
        !(row.amount === null || (typeof row.amount === 'string' && canonicalQuotationPrice(row.amount) === row.amount)) ||
        !(row.currencyCode === null || (typeof row.currencyCode === 'string' && /^[A-Z]{3}$/.test(row.currencyCode)))) return null;
      baseExpectations.push({itemId:row.itemId,amount:row.amount as string|null,currencyCode:row.currencyCode as string|null});
    }
  }
  return { expectedMappingRevision: raw.expectedMappingRevision,
    expectedAdapterVersion: raw.expectedAdapterVersion,
    expectedDatasetBindingId: raw.expectedDatasetBindingId, targets,
    ...(typeof raw.baseMappingId === 'string' ? {baseMappingId:raw.baseMappingId} : {}),
    ...(raw.directBasePrice === true ? {directBasePrice:true as const} : {}),
    ...(typeof raw.skipMissing === 'boolean' ? {skipMissing:raw.skipMissing} : {}),
    ...(raw.baseExpectations !== undefined ? {baseExpectations} : {}) };
};

type Connection = {
  isActive: boolean;
  adapterId: string;
  adapterVersion: string | null;
  datasetBindingId: string | null;
  financialSettings: unknown;
};
type List = { id: string; code: string | null; isActive: boolean; currencyCode: string; validFrom?: string|Date|null; validTo?: string|Date|null };
type Version = { id: string; priceListId: string; state: string; updatedAt: string | Date };
export type ResolvedBase = { sourceKind: string; sourcePosition: number | null };
export type ResolvedTarget = DraftPriceTarget & ResolvedBase;
type Refusal = { ok: false; code: string };
const refused = (code: string): Refusal => ({ ok: false, code });

// Call only with authoritative connection, list and version snapshots read
// under the same transaction locks as T07 mapping writes and T08 draft writes.
// The request selects PRICE_LIST destinations explicitly; BASE is not an
// implicit list and has no draft version. No writes or migration occur here.
export const resolveDraftPriceTargets = (
  request: DraftPriceTransferRequest,
  connection: Connection,
  lists: readonly List[],
  versions: readonly Version[],
): Refusal | { ok: true; targets: ResolvedTarget[]; currencyCode: string; base?: ResolvedBase } => {
  if (!connection.isActive || connection.adapterId !== 'mock') return refused('ASAN_LIVE_IMPORT_NOT_APPROVED');
  // Empty-string datasetBindingId from ORM must match JSON null the same way
  // mapping stale checks already normalize with readString || null.
  const connectionAdapterVersion =
    typeof connection.adapterVersion === 'string' && connection.adapterVersion.trim() !== ''
      ? connection.adapterVersion.trim()
      : null;
  const connectionDatasetBindingId =
    typeof connection.datasetBindingId === 'string' && connection.datasetBindingId.trim() !== ''
      ? connection.datasetBindingId.trim()
      : null;
  if (!connectionAdapterVersion || request.expectedAdapterVersion !== connectionAdapterVersion ||
    request.expectedDatasetBindingId !== connectionDatasetBindingId) {
    return refused('ACCOUNTING_CONNECTION_CHANGED');
  }
  if (priceTierMappingRevision(connection.financialSettings) !== request.expectedMappingRevision) return refused('PRICE_TIER_MAPPING_CHANGED');
  const parsed = parsePriceTierMappingDocument(readPriceTierMappingFromFinancialSettings(connection.financialSettings));
  if (!parsed.ok) return refused(parsed.code);
  if (isPriceTierMappingBindingStale(parsed.value, {
    adapterVersion: connectionAdapterVersion,
    datasetBindingId: connectionDatasetBindingId,
  })) return refused('PRICE_TIER_MAPPING_STALE');
  const currencyCode = readConnectionCommercialCurrency(connection.financialSettings);
  if (!currencyCode) return refused('PRICE_COMMERCIAL_CURRENCY_MISSING');
  const resolved: ResolvedTarget[] = [];
  for (const target of request.targets) {
    const entries = parsed.value.entries.filter((entry: PriceTierMappingEntry) => entry.id === target.mappingId);
    const mapping = entries[0];
    if (entries.length !== 1 || !mapping || mapping.destinationKind !== 'PRICE_LIST' ||
      mapping.priceListId !== target.priceListId) return refused('PRICE_TIER_DESTINATION_CHANGED');
    if (documentedSourceStatus(mapping.sourceKind) !== 'documented') return refused('PRICE_TIER_SOURCE_REVIEW_REQUIRED');
    const matchingLists = lists.filter(list => list.id === target.priceListId);
    const list = matchingLists[0];
    if (matchingLists.length !== 1 || !list?.isActive || !list.code?.trim()) return refused('PRICE_LIST_UNAVAILABLE');
    if (list.currencyCode !== currencyCode) return refused('PRICE_COMMERCIAL_CURRENCY_MISMATCH');
    const day = new Date().toISOString().slice(0,10);
    const from = list.validFrom == null ? null : stamp(list.validFrom)?.slice(0,10);
    const to = list.validTo == null ? null : stamp(list.validTo)?.slice(0,10);
    if ((list.validFrom != null && (!from || from>day)) || (list.validTo != null && (!to || to<day))) return refused('PRICE_LIST_UNAVAILABLE');
    const matchingVersions = versions.filter(version => version.id === target.versionId);
    const version = matchingVersions[0];
    if (matchingVersions.length !== 1 || !version || version.priceListId !== list.id) return refused('PRICE_VERSION_NOT_FOUND');
    if (version.state !== 'DRAFT') return refused('PRICE_VERSION_LOCKED');
    if (stamp(version.updatedAt) !== target.expectedUpdatedAt) return refused('PRICE_VERSION_STALE');
    resolved.push({ ...target, sourceKind: mapping.sourceKind, sourcePosition: mapping.sourcePosition });
  }
  if (request.directBasePrice === true) {
    // An explicit main-price-only receive is independent of price lists. It
    // cannot override an existing operator-defined base mapping.
    if (request.targets.length || request.baseMappingId || parsed.value.entries.some(entry=>entry.destinationKind==='BASE')) return refused('PRICE_TIER_DESTINATION_CHANGED');
    return {ok:true,targets:[],currencyCode,base:{sourceKind:'SellPrice',sourcePosition:null}};
  }
  if (request.baseMappingId) {
    const matches = parsed.value.entries.filter(entry => entry.id === request.baseMappingId);
    const entry = matches[0];
    if (matches.length !== 1 || !entry || entry.destinationKind !== 'BASE') return refused('PRICE_TIER_DESTINATION_CHANGED');
    if (documentedSourceStatus(entry.sourceKind) !== 'documented') return refused('PRICE_TIER_SOURCE_REVIEW_REQUIRED');
    return {ok:true,targets:resolved,currencyCode,base:{sourceKind:entry.sourceKind,sourcePosition:entry.sourcePosition}};
  }
  return { ok: true, targets: resolved, currencyCode };
};

// Exact values must be normalized by the private adapter/worker according to
// the connection's money unit before reaching this policy. Never use client
// amounts, floating point conversion, a default tier, or an inferred zero.
export type PreparedTierPrice = {
  sourceKind: string;
  sourcePosition: number | null;
  unitPriceExact: string | null;
  currencyCode: string;
  invalid?: boolean;
};

export type DraftPricePatch = {
  priceListId: string;
  versionId: string;
  itemId: string;
  unitPriceExact: string;
};

export const planDraftPricePatches = (
  targets: readonly ResolvedTarget[],
  currencyCode: string,
  items: readonly { itemId: string; tiers: readonly PreparedTierPrice[] }[],
  skipMissing = false,
): Refusal | { ok: true; patches: DraftPricePatch[] } => {
  if (!targets.length || targets.length > 64 || !items.length || items.length > 25) return refused('PRICE_VERSION_ROWS_INVALID');
  const seenItems = new Set<string>();
  const patches: DraftPricePatch[] = [];
  for (const item of items) {
    if (!uuid(item.itemId) || seenItems.has(item.itemId)) return refused('PRICE_VERSION_ITEM_DUPLICATE');
    seenItems.add(item.itemId);
    for (const target of targets) {
      const matches = item.tiers.filter(tier => tier.sourceKind === target.sourceKind && tier.sourcePosition === target.sourcePosition);
      if (matches.length > 1) return refused('PRICE_TIER_BINDING_DUPLICATE');
      const tier = matches[0];
      if (tier?.invalid) return refused('INVALID_EXACT_AMOUNT');
      if (!tier || tier.unitPriceExact === null) {
        if (skipMissing) continue;
        return refused('PRICE_TIER_AMOUNT_MISSING');
      }
      if (tier.currencyCode !== currencyCode) return refused('PRICE_COMMERCIAL_CURRENCY_MISMATCH');
      const unitPriceExact = canonicalQuotationPrice(tier.unitPriceExact);
      if (unitPriceExact === null) return refused('INVALID_EXACT_AMOUNT');
      patches.push({ priceListId: target.priceListId, versionId: target.versionId, itemId: item.itemId, unitPriceExact });
    }
  }
  return { ok: true, patches };
};

export const planBasePricePatches = (
  target: ResolvedBase,
  currencyCode: string,
  items: readonly { itemId: string; tiers: readonly PreparedTierPrice[] }[],
  skipMissing = false,
): Refusal | { ok: true; patches: {itemId:string;unitPriceExact:string}[] } => {
  if (!items.length || items.length > 25 || new Set(items.map(item=>item.itemId)).size !== items.length) return refused('PRICE_VERSION_ROWS_INVALID');
  const patches: {itemId:string;unitPriceExact:string}[] = [];
  for (const item of items) {
    if (!uuid(item.itemId)) return refused('PRICE_VERSION_ROWS_INVALID');
    const matches = item.tiers.filter(tier => tier.sourceKind === target.sourceKind && tier.sourcePosition === target.sourcePosition);
    if (matches.length > 1) return refused('PRICE_TIER_BINDING_DUPLICATE');
    const tier = matches[0];
    if (tier?.invalid) return refused('INVALID_EXACT_AMOUNT');
    if (!tier || tier.unitPriceExact === null) {
      if (skipMissing) continue;
      return refused('PRICE_TIER_AMOUNT_MISSING');
    }
    if (tier.currencyCode !== currencyCode) return refused('PRICE_COMMERCIAL_CURRENCY_MISMATCH');
    const unitPriceExact = canonicalQuotationPrice(tier.unitPriceExact);
    if (unitPriceExact === null) return refused('INVALID_EXACT_AMOUNT');
    patches.push({itemId:item.itemId,unitPriceExact});
  }
  return {ok:true,patches};
};
