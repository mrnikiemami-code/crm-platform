import { accepted, refused, type Result } from 'src/domain/shared/result';

// Connection-scoped Asan (and mock) price-tier → CRM destination bindings.
// Identity is connection + datasetBindingId + adapterVersion. Destinations are never inferred.

export const DOCUMENTED_SOURCE_TIER_KINDS = [
  'SellPrice',
  'SalesPrice',
  'SalesPrice10',
] as const;

export type DocumentedSourceTierKind =
  (typeof DOCUMENTED_SOURCE_TIER_KINDS)[number];

export type PriceTierDestinationKind = 'BASE' | 'PRICE_LIST';

export type PriceTierMappingEntry = {
  // Stable id within the connection mapping document.
  id: string;
  sourceKind: DocumentedSourceTierKind | string;
  // 1-based position for SalesPrice / SalesPrice10 slots. Null for SellPrice.
  sourcePosition: number | null;
  destinationKind: PriceTierDestinationKind;
  // Required when destinationKind === PRICE_LIST.
  priceListId: string | null;
  // Optional operator label; never used as an identity key.
  label: string | null;
};

export type PriceTierMappingDocument = {
  datasetBindingId: string | null;
  adapterVersion: string | null;
  entries: PriceTierMappingEntry[];
  updatedAt: string | null;
};

export const EMPTY_PRICE_TIER_MAPPING_DOCUMENT: PriceTierMappingDocument = {
  datasetBindingId: null,
  adapterVersion: null,
  entries: [],
  updatedAt: null,
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isDocumentedKind = (value: string): value is DocumentedSourceTierKind =>
  (DOCUMENTED_SOURCE_TIER_KINDS as readonly string[]).includes(value);

export const sourceTierKey = (
  sourceKind: string,
  sourcePosition: number | null,
): string =>
  sourcePosition === null
    ? sourceKind
    : `${sourceKind}#${String(sourcePosition)}`;

export const parsePriceTierMappingDocument = (
  value: unknown,
): Result<PriceTierMappingDocument> => {
  if (value === null || value === undefined) {
    return accepted({ ...EMPTY_PRICE_TIER_MAPPING_DOCUMENT });
  }

  const raw = asRecord(value);

  if (raw === null) {
    return refused(
      'PRICE_TIER_MAPPING_INVALID',
      'سند نگاشت سطوح قیمت نامعتبر است',
    );
  }

  const entriesRaw = raw.entries;

  if (!Array.isArray(entriesRaw)) {
    return refused(
      'PRICE_TIER_MAPPING_INVALID',
      'فهرست نگاشت سطوح قیمت نامعتبر است',
    );
  }

  if (entriesRaw.length > 64) {
    return refused(
      'PRICE_TIER_MAPPING_TOO_LARGE',
      'تعداد نگاشت سطوح قیمت بیش از حد مجاز است',
    );
  }

  const entries: PriceTierMappingEntry[] = [];
  const seenSources = new Set<string>();
  const seenListDestinations = new Set<string>();
  let baseDestinationCount = 0;

  for (const row of entriesRaw) {
    const record = asRecord(row);

    if (record === null) {
      return refused(
        'PRICE_TIER_MAPPING_INVALID',
        'ردیف نگاشت سطوح قیمت نامعتبر است',
      );
    }

    const id = readString(record.id);
    const sourceKind = readString(record.sourceKind);
    const destinationKind = readString(record.destinationKind);
    const priceListIdRaw = readString(record.priceListId);
    const labelRaw = readString(record.label);
    const positionRaw = record.sourcePosition;

    if (id === '' || !UUID_PATTERN.test(id)) {
      return refused(
        'PRICE_TIER_MAPPING_ID_INVALID',
        'شناسه ردیف نگاشت نامعتبر است',
      );
    }

    if (sourceKind === '') {
      return refused(
        'PRICE_TIER_SOURCE_REQUIRED',
        'سطح قیمت مبدأ الزامی است',
      );
    }

    let sourcePosition: number | null = null;

    if (sourceKind === 'SellPrice') {
      if (positionRaw !== null && positionRaw !== undefined && positionRaw !== '') {
        return refused(
          'PRICE_TIER_POSITION_INVALID',
          'SellPrice موقعیت ندارد',
        );
      }
      sourcePosition = null;
    } else {
      const position =
        typeof positionRaw === 'number'
          ? positionRaw
          : typeof positionRaw === 'string' && positionRaw.trim() !== ''
            ? Number(positionRaw)
            : NaN;

      if (!Number.isInteger(position) || position < 1 || position > 10) {
        return refused(
          'PRICE_TIER_POSITION_INVALID',
          'شماره سطح قیمت نامعتبر است',
        );
      }

      sourcePosition = position;
    }

    if (destinationKind !== 'BASE' && destinationKind !== 'PRICE_LIST') {
      return refused(
        'PRICE_TIER_DESTINATION_INVALID',
        'مقصد نگاشت باید قیمت پایه یا فهرست قیمت باشد',
      );
    }

    const priceListId =
      destinationKind === 'PRICE_LIST' ? priceListIdRaw : null;

    if (destinationKind === 'PRICE_LIST') {
      if (!priceListId || !UUID_PATTERN.test(priceListId)) {
        return refused(
          'PRICE_LIST_ID_REQUIRED',
          'شناسه فهرست قیمت برای مقصد الزامی است',
        );
      }
    }

    const sourceKey = sourceTierKey(sourceKind, sourcePosition);

    if (seenSources.has(sourceKey)) {
      return refused(
        'PRICE_TIER_BINDING_DUPLICATE',
        'نگاشت سطح قیمت مبدأ تکراری است',
      );
    }

    seenSources.add(sourceKey);

    if (destinationKind === 'BASE') {
      baseDestinationCount += 1;
      if (baseDestinationCount > 1) {
        return refused(
          'PRICE_TIER_DESTINATION_CONFLICT',
          'فقط یک سطح می‌تواند به قیمت پایه نگاشت شود',
        );
      }
    } else if (priceListId) {
      if (seenListDestinations.has(priceListId)) {
        return refused(
          'PRICE_TIER_DESTINATION_CONFLICT',
          'یک فهرست قیمت نمی‌تواند مقصد چند سطح باشد',
        );
      }
      seenListDestinations.add(priceListId);
    }

    entries.push({
      id,
      sourceKind,
      sourcePosition,
      destinationKind,
      priceListId,
      label: labelRaw === '' ? null : labelRaw,
    });
  }

  const datasetBindingId = readString(raw.datasetBindingId);
  const adapterVersion = readString(raw.adapterVersion);
  const updatedAt = readString(raw.updatedAt);

  return accepted({
    datasetBindingId: datasetBindingId === '' ? null : datasetBindingId,
    adapterVersion: adapterVersion === '' ? null : adapterVersion,
    entries,
    updatedAt: updatedAt === '' ? null : updatedAt,
  });
};

export const documentedSourceStatus = (
  sourceKind: string,
): 'documented' | 'review-required' =>
  isDocumentedKind(sourceKind) ? 'documented' : 'review-required';

export type ObservedTierAmount = {
  sourceKind: string;
  sourcePosition: number | null;
  amountUnitsText: string | null;
  isExplicitZero: boolean;
  isMissing: boolean;
  currencyCode: string | null;
};

export type PriceTierPreviewRow = {
  mappingId: string;
  sourceKind: string;
  sourcePosition: number | null;
  sourceStatus: 'documented' | 'review-required';
  sourceAmountUnitsText: string | null;
  sourceIsExplicitZero: boolean;
  sourceIsMissing: boolean;
  sourceCurrencyCode: string | null;
  destinationKind: PriceTierDestinationKind;
  priceListId: string | null;
  priceListName: string | null;
  currentCrmAmountUnitsText: string | null;
  proposedAmountUnitsText: string | null;
  validation:
    | 'OK'
    | 'REVIEW_REQUIRED'
    | 'MISSING_SOURCE'
    | 'UNMAPPED'
    | 'CONFLICT';
};

const readAmount = (
  raw: string | number | null | undefined,
): { text: string | null; isExplicitZero: boolean; isMissing: boolean } => {
  if (raw === null || raw === undefined) {
    return { text: null, isExplicitZero: false, isMissing: true };
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { text: null, isExplicitZero: false, isMissing: true };
    }

    const text = String(raw);

    return {
      text,
      isExplicitZero: raw === 0,
      isMissing: false,
    };
  }

  const text = String(raw).trim();

  if (text === '') {
    return { text: null, isExplicitZero: false, isMissing: true };
  }

  return {
    text,
    isExplicitZero: text === '0' || text === '0.000000',
    isMissing: false,
  };
};

export const collectObservedTierAmounts = (input: {
  sellPriceUnits?: ReadonlyArray<number | string | null | undefined> | null;
  salesPriceUnits?: ReadonlyArray<number | string | null | undefined> | null;
  priceUnitsByPosition?: ReadonlyArray<string | null | undefined> | null;
  currencyCode?: string | null;
}): ObservedTierAmount[] => {
  const currencyCode =
    typeof input.currencyCode === 'string' && input.currencyCode.trim() !== ''
      ? input.currencyCode.trim().toUpperCase()
      : null;
  const rows: ObservedTierAmount[] = [];

  const sell = input.sellPriceUnits;
  if (Array.isArray(sell) && sell.length > 0) {
    const amount = readAmount(sell[0] ?? null);
    rows.push({
      sourceKind: 'SellPrice',
      sourcePosition: null,
      amountUnitsText: amount.text,
      isExplicitZero: amount.isExplicitZero,
      isMissing: amount.isMissing,
      currencyCode,
    });
  } else {
    rows.push({
      sourceKind: 'SellPrice',
      sourcePosition: null,
      amountUnitsText: null,
      isExplicitZero: false,
      isMissing: true,
      currencyCode,
    });
  }

  const sales = input.salesPriceUnits;
  if (Array.isArray(sales)) {
    sales.forEach((slot, index) => {
      const amount = readAmount(slot ?? null);
      rows.push({
        sourceKind: 'SalesPrice',
        sourcePosition: index + 1,
        amountUnitsText: amount.text,
        isExplicitZero: amount.isExplicitZero,
        isMissing: amount.isMissing,
        currencyCode,
      });
    });
  }

  const byPosition = input.priceUnitsByPosition;
  if (Array.isArray(byPosition)) {
    byPosition.forEach((slot, index) => {
      const amount = readAmount(slot ?? null);
      rows.push({
        sourceKind: 'SalesPrice10',
        sourcePosition: index + 1,
        amountUnitsText: amount.text,
        isExplicitZero: amount.isExplicitZero,
        isMissing: amount.isMissing,
        currencyCode,
      });
    });
  }

  return rows;
};

export const buildPriceTierPreview = (input: {
  document: PriceTierMappingDocument;
  observed: ObservedTierAmount[];
  priceLists: ReadonlyArray<{ id: string; name: string }>;
  currentBaseAmountUnitsText: string | null;
  currentListAmounts: ReadonlyMap<string, string | null>;
}): PriceTierPreviewRow[] => {
  const observedByKey = new Map(
    input.observed.map((row) => [
      sourceTierKey(row.sourceKind, row.sourcePosition),
      row,
    ]),
  );
  const listNameById = new Map(
    input.priceLists.map((row) => [row.id, row.name]),
  );

  return input.document.entries.map((entry) => {
    const key = sourceTierKey(entry.sourceKind, entry.sourcePosition);
    const observed = observedByKey.get(key);
    const sourceStatus = documentedSourceStatus(entry.sourceKind);
    const proposed = observed?.amountUnitsText ?? null;
    const currentCrmAmountUnitsText =
      entry.destinationKind === 'BASE'
        ? input.currentBaseAmountUnitsText
        : entry.priceListId
          ? (input.currentListAmounts.get(entry.priceListId) ?? null)
          : null;

    let validation: PriceTierPreviewRow['validation'] = 'OK';

    if (sourceStatus === 'review-required') {
      validation = 'REVIEW_REQUIRED';
    } else if (!observed || observed.isMissing) {
      validation = 'MISSING_SOURCE';
    }

    return {
      mappingId: entry.id,
      sourceKind: entry.sourceKind,
      sourcePosition: entry.sourcePosition,
      sourceStatus,
      sourceAmountUnitsText: observed?.amountUnitsText ?? null,
      sourceIsExplicitZero: observed?.isExplicitZero === true,
      sourceIsMissing: observed?.isMissing !== false,
      sourceCurrencyCode: observed?.currencyCode ?? null,
      destinationKind: entry.destinationKind,
      priceListId: entry.priceListId,
      priceListName: entry.priceListId
        ? (listNameById.get(entry.priceListId) ?? null)
        : null,
      currentCrmAmountUnitsText,
      proposedAmountUnitsText: proposed,
      validation,
    };
  });
};

// Merge helpers keep financialSettings keys that this feature owns without rewriting money settings.
export const readPriceTierMappingFromFinancialSettings = (
  financialSettings: unknown,
): unknown => {
  const raw = asRecord(financialSettings);

  return raw?.priceTierMappings ?? null;
};

export const writePriceTierMappingIntoFinancialSettings = (
  financialSettings: unknown,
  document: PriceTierMappingDocument,
): Record<string, unknown> => {
  const raw = asRecord(financialSettings) ?? {};

  return {
    ...raw,
    priceTierMappings: document,
  };
};

export type PriceTierPreviewSample = {
  catalogItemId: string | null;
  sellPriceUnits?: Array<number | string | null>;
  salesPriceUnits?: Array<number | string | null>;
  priceUnitsByPosition?: Array<string | null>;
};

export const hasPriceTierPreviewSample = (
  sample: PriceTierPreviewSample | null | undefined,
): boolean => {
  if (sample === null || sample === undefined) {
    return false;
  }

  if (Array.isArray(sample.sellPriceUnits) && sample.sellPriceUnits.length > 0) {
    return true;
  }

  if (
    Array.isArray(sample.salesPriceUnits) &&
    sample.salesPriceUnits.length > 0
  ) {
    return true;
  }

  if (
    Array.isArray(sample.priceUnitsByPosition) &&
    sample.priceUnitsByPosition.length > 0
  ) {
    return true;
  }

  return false;
};

export const buildPriceTierPreviewSampleFromItemRow = (input: {
  vendorPriceUnits: number | null;
  observation: {
    priceUnitsByPosition: string[];
  } | null;
  catalogItemId: string | null;
}): PriceTierPreviewSample | null => {
  const hasSell =
    typeof input.vendorPriceUnits === 'number' &&
    Number.isFinite(input.vendorPriceUnits);
  const priceUnitsByPosition = input.observation?.priceUnitsByPosition ?? [];
  const hasTiers = priceUnitsByPosition.length > 0;

  if (!hasSell && !hasTiers) {
    return null;
  }

  return {
    catalogItemId: input.catalogItemId,
    ...(hasSell ? { sellPriceUnits: [input.vendorPriceUnits] } : {}),
    ...(hasTiers ? { priceUnitsByPosition } : {}),
  };
};
