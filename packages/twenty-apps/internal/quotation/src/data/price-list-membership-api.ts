type HostCall = (request: { action: string; payload: Record<string, unknown> }) => Promise<unknown>;
export type PriceList = { id: string; name: string; code: string | null; currencyCode: string; isActive: boolean };
export type Candidate = { id: string; name: string; sku: string | null; kind: 'PRODUCT' | 'SERVICE' };
export type Member = { id: string; itemId: string; item: Candidate | null; unitPriceExact: string; validFrom: string | null; validTo: string | null; version: string };
export type PricePage<T> = { list: PriceList; rows: T[]; page: number; total: number; pageSize: number };
type Action = 'price-list-members-page' | 'price-list-candidates-page' | 'price-list-member-save' | 'price-list-member-remove';
const record = (x: unknown): Record<string, unknown> | null => x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null;
const text = (x: unknown): x is string => typeof x === 'string';
const positive = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;
const nullableText = (x: unknown) => x === null || text(x);

const isList = (x: unknown): x is PriceList => {
  const row = record(x);
  return !!row && text(row.id) && text(row.name) && nullableText(row.code) && text(row.currencyCode) && typeof row.isActive === 'boolean';
};
export const isCandidate = (x: unknown): x is Candidate => {
  const row = record(x);
  return !!row && text(row.id) && text(row.name) && nullableText(row.sku) && (row.kind === 'PRODUCT' || row.kind === 'SERVICE');
};
export const isMember = (x: unknown): x is Member => {
  const row = record(x);
  return !!row && text(row.id) && text(row.itemId) && (row.item === null || (isCandidate(row.item) && row.item.id === row.itemId)) && text(row.unitPriceExact) && /^\d{1,24}\.\d{6}$/.test(row.unitPriceExact) && nullableText(row.validFrom) && nullableText(row.validTo) && text(row.version) && Number.isFinite(Date.parse(row.version));
};
// The trailing comma keeps this generic from being read as a JSX tag when the
// pricing workspace bundle parses the module.
export const parsePricePage = <T,>(body: unknown, listId: string, rowGuard: (value: unknown) => value is T): PricePage<T> => {
  const row = record(body);
  if (!row || row.success !== true || !isList(row.list) || row.list.id !== listId ||
      !Array.isArray(row.rows) || !row.rows.every(rowGuard) ||
      !positive(row.page) || row.pageSize !== 20 || typeof row.total !== 'number' || !Number.isSafeInteger(row.total) || row.total < 0 ||
      row.page > Math.max(1, Math.ceil(row.total / row.pageSize)) || row.rows.length > row.pageSize || row.rows.length > row.total) {
    throw new Error('پاسخ فهرست قیمت معتبر نیست.');
  }
  return { list: row.list, rows: row.rows, page: row.page, total: row.total, pageSize: row.pageSize };
};
const request = async (action: Action, payload: Record<string, unknown>) => {
  const api = (globalThis as unknown as { frontComponentHostCommunicationApi?: { callQuotationRoute?: HostCall } }).frontComponentHostCommunicationApi;
  if (typeof api?.callQuotationRoute !== 'function') throw new Error('ارتباط امن با سرور برقرار نیست.');
  const response = record(await api.callQuotationRoute({ action, payload }));
  const body = record(response?.data) ?? response;
  if (!body || body.success !== true) throw new Error(text(body?.message) ? body.message : 'عملیات انجام نشد.');
  return body;
};
export const loadPriceMembers = async (listId: string, page: number) =>
  parsePricePage(await request('price-list-members-page', { priceListId: listId, page }), listId, isMember);
export const loadPriceCandidates = async (listId: string, page: number, search: string) =>
  parsePricePage(await request('price-list-candidates-page', { priceListId: listId, page, search }), listId, isCandidate);
export const savePriceMember = async (payload: { priceListId: string; priceId: string | null; expectedVersion?: string; itemId: string; unitPriceExact: string; validFrom: string | null; validTo: string | null }) => {
  const body = await request('price-list-member-save', payload);
  // A published row is immutable, so the server may open a draft and return its new price id.
  if (!text(body.priceId) || (payload.priceId && body.priceId !== payload.priceId && body.openedDraft !== true)) throw new Error('ثبت قیمت تأیید نشد.');
};
export const removePriceMember = async (priceListId: string, priceId: string, expectedVersion: string) => {
  const body = await request('price-list-member-remove', { priceListId, priceId, expectedVersion });
  if (body.priceId !== priceId && body.openedDraft !== true) throw new Error('حذف قیمت تأیید نشد.');
};
