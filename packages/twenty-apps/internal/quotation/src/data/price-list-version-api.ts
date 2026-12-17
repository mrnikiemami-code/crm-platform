type HostCall = (request: { action: string; payload: Record<string, unknown> }) => Promise<unknown>;

export type PriceListVersion = {
  id: string;
  versionNumber: number;
  name: string;
  state: 'DRAFT' | 'PUBLISHED';
  effectiveFrom: string | null;
  effectiveTo: string | null;
  updatedAt: string;
};

export type PriceWorkspaceRow = {
  id: string;
  itemId: string;
  item: { id: string; name: string; sku: string | null; kind: 'PRODUCT' | 'SERVICE' } | null;
  unitPriceExact: string;
};

export type PriceListWorkspace = {
  today: string;
  pageSize: 20;
  list: { id: string; name: string; code: string | null; currencyCode: string; currencyName: string; isActive: boolean };
  migrationReport: { status: string; priceCount: number; reason: string | null } | null;
  currentVersionId: string;
  editable: boolean;
  counts: { total: number; priced: number; missing: number };
  versions: PriceListVersion[];
  rows: PriceWorkspaceRow[];
};

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): value is string => typeof value === 'string';
const nullableText = (value: unknown) => value === null || text(value);
const uuid = (value: unknown): value is string => text(value) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const exact = (value: unknown): value is string => text(value) && /^\d{1,20}\.\d{6}$/.test(value);
const iso = (value: unknown): value is string => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
const day = (value: unknown): value is string | null => value === null || iso(value);

const isItem = (value: unknown, itemId: string) => {
  const row = record(value);
  return !!row && row.id === itemId && text(row.name) && nullableText(row.sku) && (row.kind === 'PRODUCT' || row.kind === 'SERVICE');
};

const isVersion = (value: unknown): value is PriceListVersion => {
  const row = record(value);
  return !!row && uuid(row.id) && typeof row.versionNumber === 'number' && Number.isSafeInteger(row.versionNumber) && row.versionNumber > 0
    && text(row.name) && (row.state === 'DRAFT' || row.state === 'PUBLISHED') && day(row.effectiveFrom) && day(row.effectiveTo)
    && text(row.updatedAt) && Number.isFinite(Date.parse(row.updatedAt));
};

const isReport = (value: Record<string, unknown>): value is { status: string; priceCount: number; reason: string | null } =>
  text(value.status) && typeof value.priceCount === 'number' && nullableText(value.reason);

const isRow = (value: unknown): value is PriceWorkspaceRow => {
  const row = record(value);
  return !!row && uuid(row.id) && uuid(row.itemId) && (row.item === null || isItem(row.item, row.itemId)) && exact(row.unitPriceExact);
};

export const parsePriceListWorkspace = (body: unknown, listId: string): PriceListWorkspace => {
  const row = record(body);
  const list = record(row?.list);
  const counts = record(row?.counts);
  const report = row?.migrationReport === null ? null : record(row?.migrationReport);
  if (!row || row.success !== true || !iso(row.today) || row.pageSize !== 20
    || !list || list.id !== listId || !text(list.name) || nullableText(list.code) === false || !text(list.currencyCode) || !text(list.currencyName) || typeof list.isActive !== 'boolean'
    || !uuid(row.currentVersionId) || typeof row.editable !== 'boolean'
    || !counts || typeof counts.total !== 'number' || typeof counts.priced !== 'number' || typeof counts.missing !== 'number'
    || !Array.isArray(row.versions) || !row.versions.every(isVersion) || row.versions.length > 100
    || !Array.isArray(row.rows) || !row.rows.every(isRow) || row.rows.length > 2000
    || (report !== null && !isReport(report))) {
    throw new Error('پاسخ فضای قیمت‌گذاری معتبر نیست.');
  }
  return {
    today: row.today,
    pageSize: 20,
    list: { id: list.id, name: list.name, code: list.code, currencyCode: list.currencyCode, currencyName: list.currencyName, isActive: list.isActive },
    migrationReport: report,
    currentVersionId: row.currentVersionId,
    editable: row.editable,
    counts: { total: counts.total, priced: counts.priced, missing: counts.missing },
    versions: row.versions,
    rows: row.rows,
  };
};

const request = async (action: string, payload: Record<string, unknown>) => {
  const api = (globalThis as unknown as { frontComponentHostCommunicationApi?: { callQuotationRoute?: HostCall } }).frontComponentHostCommunicationApi;
  if (typeof api?.callQuotationRoute !== 'function') throw new Error('ارتباط امن با سرور برقرار نیست.');
  const response = record(await api.callQuotationRoute({ action, payload }));
  const body = record(response?.data) ?? response;
  if (!body || body.success !== true) throw new Error(text(body?.message) ? body.message : 'عملیات انجام نشد.');
  return body;
};

export const loadPriceListWorkspace = async (priceListId: string, versionId?: string | null) =>
  parsePriceListWorkspace(await request('price-list-workspace', { priceListId, ...(versionId ? { versionId } : {}) }), priceListId);

export const createPriceListVersion = async (payload: { priceListId: string; copyFromVersionId: string | null; mode: 'copy' | 'empty' }) =>
  parsePriceListWorkspace(await request('price-list-version-create', payload), payload.priceListId);

export const savePriceListVersion = async (payload: { priceListId: string; versionId: string; expectedUpdatedAt: string; rows: { itemId: string; unitPriceExact: string }[] }) => {
  const body = await request('price-list-version-save', payload);
  if (body.versionId !== payload.versionId || !text(body.expectedUpdatedAt) || !Number.isFinite(Date.parse(body.expectedUpdatedAt))) {
    throw new Error('ذخیرهٔ قیمت‌ها تأیید نشد.');
  }
  return { versionId: payload.versionId, expectedUpdatedAt: body.expectedUpdatedAt };
};

export const publishPriceListVersion = async (payload: { priceListId: string; versionId: string; expectedUpdatedAt: string; effectiveFrom: string; effectiveTo: string | null; confirmTransition: boolean }) => {
  const body = await request('price-list-version-publish', payload);
  const effectiveFrom = body.effectiveFrom;
  const effectiveTo = body.effectiveTo;
  if (body.versionId !== payload.versionId || !iso(effectiveFrom) || !day(effectiveTo)) {
    throw new Error('انتشار نسخه تأیید نشد.');
  }
  return { versionId: payload.versionId, effectiveFrom, effectiveTo };
};
