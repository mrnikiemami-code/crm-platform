import { accountingPriceLabel } from 'src/components/accounting/accounting-price-labels';
import { callAccountingConnectionNestAction } from 'src/components/quotation-api';
import { asRecord, readString } from 'src/components/accounting/accounting-shared';
import { loadPriceListWorkspace, type PriceListVersion } from 'src/data/price-list-version-api';

export type DraftPriceTargetSelection = {
  mappingId: string;
  sourceKind: string;
  sourcePosition: number | null;
  priceListId: string;
  priceListName: string;
  priceListCode: string | null;
  versions: PriceListVersion[];
  selectedVersionId: string | null;
  unavailableReason: string | null;
};

export type DraftPriceTransferRequest = {
  expectedMappingRevision: string;
  expectedAdapterVersion: string;
  expectedDatasetBindingId: string | null;
  targets: {
    mappingId: string;
    priceListId: string;
    versionId: string;
    expectedUpdatedAt: string;
  }[];
  baseMappingId?: string;
  directBasePrice?: true;
  skipMissing?: boolean;
  baseExpectations?: {itemId:string;amount:string|null;currencyCode:string|null}[];
};

export type DraftPriceTransferContext = {
  mappingRevision: string;
  adapterVersion: string;
  datasetBindingId: string | null;
  commercialCurrencyCode: string;
  destinations: DraftPriceTargetSelection[];
  baseMapping?: {mappingId:string;sourceKind:string;sourcePosition:number|null};
  excludedListCount?: number;
};

export const draftDestinationLabel = (destination: DraftPriceTargetSelection): string =>
  `${accountingPriceLabel(destination.sourceKind, destination.sourcePosition)} ↔ ${destination.priceListName}`;

export const loadDraftPriceTransferContext = async (
  connectionId: string,
): Promise<DraftPriceTransferContext> => {
  const response = await callAccountingConnectionNestAction({
    action: 'price-tier-mappings-get',
    connectionId,
    mappedOnly:true,
  });
  const data = asRecord(response.data);
  if (!response.ok || data?.success !== true) {
    throw new Error(readString(data?.message) || 'خواندن تنظیمات تطبیق قیمت‌ها ممکن نشد.');
  }
  const mappingRevision = readString(data.mappingRevision);
  const adapterVersion = readString(data.adapterVersion);
  const commercialCurrencyCode = readString(data.commercialCurrencyCode).toUpperCase();
  const datasetBindingId =
    data.datasetBindingId === null ? null : readString(data.datasetBindingId) || null;
  if (!mappingRevision || !adapterVersion || !/^[A-Z]{3}$/.test(commercialCurrencyCode)) {
    throw new Error('تنظیمات اتصال یا ارز قیمت‌ها کامل نیست.');
  }
  if (data.mappingStale === true) {
    throw new Error('تنظیمات تطبیق قیمت‌ها نیازمند بررسی و ذخیره مجدد است.');
  }
  const mapping = asRecord(data.mapping);
  const entries = Array.isArray(mapping?.entries) ? mapping.entries : [];
  const listRows = Array.isArray(data.priceLists) ? data.priceLists : [];
  const listById = new Map(
    listRows.flatMap((row) => {
      const record = asRecord(row);
      const id = readString(record?.id);
      return id === ''
        ? []
        : [[id, {
            id,
            name: readString(record?.name) || id,
            code: typeof record?.code === 'string' ? record.code : null,
          }] as const];
    }),
  );
  const destinations: DraftPriceTargetSelection[] = [];
  let baseMapping: DraftPriceTransferContext['baseMapping'];
  let excludedListCount = 0;
  const workspaceCache = new Map<string, Awaited<ReturnType<typeof loadPriceListWorkspace>>>();
  for (const entry of entries) {
    const record = asRecord(entry);
    const mappingId = readString(record?.id);
    const sourceKind = readString(record?.sourceKind);
    const destinationKind = readString(record?.destinationKind);
    if (!mappingId || !['SellPrice','SalesPrice','SalesPrice10'].includes(sourceKind)) continue;
    if (destinationKind === 'BASE') {
      const pos = sourceKind === 'SellPrice' ? null : record?.sourcePosition;
      if (pos !== null && (typeof pos !== 'number' || !Number.isInteger(pos) || pos<1 || pos>10)) continue;
      if (baseMapping) throw new Error('بیش از یک تطبیق برای قیمت پایه وجود دارد.');
      baseMapping = {mappingId,sourceKind,sourcePosition:pos as number|null};
      continue;
    }
    if (destinationKind !== 'PRICE_LIST') continue;
    const priceListId = readString(record?.priceListId);
    if (!priceListId) continue;
    const list = listById.get(priceListId);
    if (!list) { excludedListCount++; continue; } // The server returns only active, currently valid lists.
    const positionRaw = record?.sourcePosition;
    const sourcePosition =
      sourceKind === 'SellPrice'
        ? null
        : typeof positionRaw === 'number'
          ? positionRaw
          : Number(positionRaw) || 1;
    let versions: PriceListVersion[] = [];
    let unavailableReason: string | null = null;
    let selectedVersionId: string | null = null;
    try {
      const workspace = workspaceCache.get(priceListId) ?? await loadPriceListWorkspace(priceListId);
      workspaceCache.set(priceListId, workspace);
      versions = workspace.versions.filter(version => version.state === 'DRAFT');
      const drafts = versions;
      if (!workspace.list.isActive || !workspace.list.code) {
        unavailableReason = 'فهرست قیمت غیرفعال است یا کد ندارد.';
      } else if (workspace.list.currencyCode !== commercialCurrencyCode) {
        unavailableReason = `ارز فهرست (${workspace.list.currencyCode}) با ارز اتصال (${commercialCurrencyCode}) یکی نیست.`;
      } else if (drafts.length === 0) {
        unavailableReason = 'نسخه پیش‌نویس قابل‌نوشتن وجود ندارد؛ ابتدا در فضای قیمت‌گذاری یک پیش‌نویس بسازید.';
      } else {
        // Operator must explicitly choose the writable draft. Never default to first/latest.
        selectedVersionId = null;
      }
    } catch {
      unavailableReason = 'خواندن نسخه‌های فهرست قیمت ممکن نشد.';
    }
    destinations.push({
      mappingId,
      sourceKind,
      sourcePosition,
      priceListId,
      priceListName: list?.name ?? priceListId,
      priceListCode: list?.code ?? null,
      versions,
      selectedVersionId,
      unavailableReason,
    });
  }
  const listCounts = new Map<string, number>();
  for (const destination of destinations) {
    listCounts.set(destination.priceListId, (listCounts.get(destination.priceListId) ?? 0) + 1);
  }
  for (const destination of destinations) {
    if ((listCounts.get(destination.priceListId) ?? 0) > 1 && !destination.unavailableReason) {
      destination.unavailableReason =
        'چند سطح قیمت به یک فهرست نگاشت شده‌اند؛ قرارداد انتقال برای هر فهرست فقط یک هدف مجاز می‌داند.';
    }
  }
  return {
    mappingRevision,
    adapterVersion,
    datasetBindingId,
    commercialCurrencyCode,
    destinations,
    ...(baseMapping ? {baseMapping} : {}),
    ...(excludedListCount ? {excludedListCount} : {}),
  };
};

export const buildDraftPriceTransferRequest = (
  context: DraftPriceTransferContext,
  destinations: DraftPriceTargetSelection[],
  options?: {includeBase:boolean;skipMissing:boolean},
): DraftPriceTransferRequest => {
  const targets = [];
  const usedLists = new Set<string>();
  const usedVersions = new Set<string>();
  for (const destination of destinations) {
    if (destination.unavailableReason) {
      throw new Error(`${draftDestinationLabel(destination)}: ${destination.unavailableReason}`);
    }
    const version = destination.versions.find((row) => row.id === destination.selectedVersionId);
    if (!version || version.state !== 'DRAFT') {
      throw new Error(`برای «${draftDestinationLabel(destination)}» نسخه پیش‌نویس معتبر انتخاب نشده است.`);
    }
    if (usedLists.has(destination.priceListId) || usedVersions.has(version.id)) {
      throw new Error('هر فهرست و هر نسخه پیش‌نویس فقط یک‌بار در انتقال قیمت مجاز است.');
    }
    usedLists.add(destination.priceListId);
    usedVersions.add(version.id);
    targets.push({
      mappingId: destination.mappingId,
      priceListId: destination.priceListId,
      versionId: version.id,
      expectedUpdatedAt: version.updatedAt,
    });
  }
  const baseMappingId = options?.includeBase ? context.baseMapping?.mappingId : undefined;
  const directBasePrice = options?.includeBase === true && !baseMappingId && targets.length === 0;
  if (options?.includeBase && !baseMappingId && !directBasePrice) throw new Error('تطبیق قیمت پایه تعریف نشده است.');
  if (targets.length < 1 && !baseMappingId && !directBasePrice) {
    throw new Error('قیمت پایه یا نسخه قابل ویرایش فهرست قیمت را انتخاب کنید.');
  }
  return {
    expectedMappingRevision: context.mappingRevision,
    expectedAdapterVersion: context.adapterVersion,
    expectedDatasetBindingId: context.datasetBindingId,
    targets,
    ...(baseMappingId ? {baseMappingId} : {}),
    ...(directBasePrice ? {directBasePrice:true as const} : {}),
    ...(options ? {skipMissing:options.skipMissing} : {}),
  };
};

// Only server-committed receipts may advance expectedUpdatedAt between batches.
export const applyDraftVersionReceipts = (
  request: DraftPriceTransferRequest,
  receipts: unknown,
): DraftPriceTransferRequest => {
  if (!Array.isArray(receipts) || receipts.length !== request.targets.length) {
    throw new Error('رسید نسخه پیش‌نویس از سرور ناقص یا نامعتبر است.');
  }
  const byVersion = new Map<string, string>();
  for (const entry of receipts) {
    const row = asRecord(entry);
    const versionId = readString(row?.versionId);
    const expectedUpdatedAt = readString(row?.expectedUpdatedAt);
    if (!versionId || !expectedUpdatedAt || !Number.isFinite(Date.parse(expectedUpdatedAt))) {
      throw new Error('رسید نسخه پیش‌نویس از سرور ناقص یا نامعتبر است.');
    }
    if (byVersion.has(versionId)) {
      throw new Error('رسید نسخه پیش‌نویس تکراری است.');
    }
    byVersion.set(versionId, new Date(expectedUpdatedAt).toISOString());
  }
  return {
    ...request,
    targets: request.targets.map((target) => {
      const expectedUpdatedAt = byVersion.get(target.versionId);
      if (!expectedUpdatedAt) {
        throw new Error('رسید نسخه پیش‌نویس برای یکی از مقاصد برنگشت.');
      }
      return { ...target, expectedUpdatedAt };
    }),
  };
};
