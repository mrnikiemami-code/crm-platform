import { createHash } from 'node:crypto';

// Connection-scoped vendor price-tier → CRM destination bindings (T07).
// Stored under financialSettings.priceTierMappings to avoid a metadata migration.

export const DOCUMENTED_SOURCE_TIER_KINDS = [
  'SellPrice',
  'SalesPrice',
  'SalesPrice10',
] as const;

export type DocumentedSourceTierKind =
  (typeof DOCUMENTED_SOURCE_TIER_KINDS)[number];

export type PriceTierDestinationKind = 'BASE' | 'PRICE_LIST';

export type PriceTierMappingEntry = {
  id: string;
  sourceKind: string;
  sourcePosition: number | null;
  destinationKind: PriceTierDestinationKind;
  priceListId: string | null;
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

export const sourceTierKey = (
  sourceKind: string,
  sourcePosition: number | null,
): string =>
  sourcePosition === null
    ? sourceKind
    : `${sourceKind}#${String(sourcePosition)}`;

export type ParseOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; message: string };

const refused = <T>(code: string, message: string): ParseOutcome<T> => ({
  ok: false,
  code,
  message,
});

const accepted = <T>(value: T): ParseOutcome<T> => ({ ok: true, value });

export const parsePriceTierMappingDocument = (
  value: unknown,
): ParseOutcome<PriceTierMappingDocument> => {
  if (value === null || value === undefined) {
    return accepted({ ...EMPTY_PRICE_TIER_MAPPING_DOCUMENT });
  }

  const raw = asRecord(value);

  if (raw === null) {
    return refused('PRICE_TIER_MAPPING_INVALID', 'سند نگاشت سطوح قیمت نامعتبر است');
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
      return refused('PRICE_TIER_SOURCE_REQUIRED', 'سطح قیمت مبدأ الزامی است');
    }

    let sourcePosition: number | null = null;

    if (sourceKind === 'SellPrice') {
      if (
        positionRaw !== null &&
        positionRaw !== undefined &&
        positionRaw !== ''
      ) {
        return refused(
          'PRICE_TIER_POSITION_INVALID',
          'SellPrice موقعیت ندارد',
        );
      }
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
      destinationKind: destinationKind as PriceTierDestinationKind,
      priceListId,
      label: labelRaw === '' ? null : labelRaw,
    });
  }

  return accepted({
    datasetBindingId: readString(raw.datasetBindingId) || null,
    adapterVersion: readString(raw.adapterVersion) || null,
    entries,
    updatedAt: readString(raw.updatedAt) || null,
  });
};

export const readPriceTierMappingFromFinancialSettings = (
  financialSettings: unknown,
): unknown => asRecord(financialSettings)?.priceTierMappings ?? null;

export const mergeFinancialSettingsWithPriceTierMapping = (
  financial: Record<string, unknown>,
  existingFinancialSettings: unknown,
  nextDocument?: PriceTierMappingDocument | null,
): Record<string, unknown> => {
  const existing = asRecord(existingFinancialSettings) ?? {};
  const preserved =
    nextDocument === undefined
      ? (existing.priceTierMappings ?? null)
      : nextDocument;

  if (preserved === null || preserved === undefined) {
    const { priceTierMappings: _dropped, ...rest } = {
      ...existing,
      ...financial,
    };

    return rest;
  }

  return {
    ...existing,
    ...financial,
    priceTierMappings: preserved,
  };
};

export type ObservedTierAmount = {
  sourceKind: string;
  sourcePosition: number | null;
  amountUnitsText: string | null;
  isExplicitZero: boolean;
  isMissing: boolean;
  currencyCode: string | null;
};

const DECIMAL_AMOUNT_PATTERN = /^[+-]?\d+(\.\d+)?$/;
// Zero is a value, not a string: "0.00", "00" and "+0" are the same explicit zero.
const ZERO_AMOUNT_PATTERN = /^[+-]?0+(\.0+)?$/;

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

    return {
      text: String(raw),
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
    isExplicitZero: ZERO_AMOUNT_PATTERN.test(text),
    isMissing: false,
  };
};

const isTierSampleAmountValid = (value: unknown): boolean => {
  if (value === null || value === undefined) {
    return true;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value);
  }

  if (typeof value !== 'string') {
    return false;
  }

  const text = value.trim();

  return text === '' || DECIMAL_AMOUNT_PATTERN.test(text);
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

  if (Array.isArray(input.salesPriceUnits)) {
    input.salesPriceUnits.forEach((slot, index) => {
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

  if (Array.isArray(input.priceUnitsByPosition)) {
    input.priceUnitsByPosition.forEach((slot, index) => {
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

export const documentedSourceStatus = (
  sourceKind: string,
): 'documented' | 'review-required' =>
  (DOCUMENTED_SOURCE_TIER_KINDS as readonly string[]).includes(sourceKind)
    ? 'documented'
    : 'review-required';

export type PriceTierConnectionBinding = {
  adapterVersion: string | null;
  datasetBindingId: string | null;
};

export const readConnectionCommercialCurrency = (
  financialSettings: unknown,
): string | null => {
  const raw = asRecord(financialSettings);
  const baseCurrency = readString(raw?.baseCurrency).toUpperCase();

  return /^[A-Z]{3}$/.test(baseCurrency) ? baseCurrency : null;
};

export const isPriceTierMappingBindingStale = (
  document: PriceTierMappingDocument,
  connection: PriceTierConnectionBinding,
): boolean => {
  if (document.entries.length === 0) {
    return false;
  }

  const connAdapter = readString(connection.adapterVersion) || null;
  const connDataset = readString(connection.datasetBindingId) || null;
  const docAdapter = readString(document.adapterVersion) || null;
  const docDataset = readString(document.datasetBindingId) || null;

  return docAdapter !== connAdapter || docDataset !== connDataset;
};

export type TierSampleObservationInput = {
  sellPriceUnits?: ReadonlyArray<number | string | null | undefined> | null;
  salesPriceUnits?: ReadonlyArray<number | string | null | undefined> | null;
  priceUnitsByPosition?: ReadonlyArray<string | null | undefined> | null;
};

export const hasObservedTierSampleInput = (
  sample: TierSampleObservationInput | null | undefined,
): boolean => {
  if (sample === null || sample === undefined) {
    return false;
  }

  if (
    Array.isArray(sample.sellPriceUnits) &&
    sample.sellPriceUnits.length > 0
  ) {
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

// Caller-supplied samples are not canonicalized upstream, so malformed text must be refused
// rather than previewed as a proposed amount.
export const hasInvalidTierSampleAmount = (
  sample: TierSampleObservationInput | null | undefined,
): boolean =>
  [
    sample?.sellPriceUnits,
    sample?.salesPriceUnits,
    sample?.priceUnitsByPosition,
  ].some(
    (amounts) =>
      Array.isArray(amounts) &&
      !amounts.every((amount) => isTierSampleAmountValid(amount)),
  );

// Shared optimistic revision for the mapping settings and the T09 writer.
export const priceTierMappingRevision = (settings: unknown): string => {
  const raw = readPriceTierMappingFromFinancialSettings(settings);
  const parsed = parsePriceTierMappingDocument(raw);
  return createHash('sha256')
    .update(JSON.stringify([
      asRecord(settings)?.priceTierMappingRevision ?? null,
      readConnectionCommercialCurrency(settings),
      parsed.ok ? parsed.value : raw,
    ]))
    .digest('hex');
};
