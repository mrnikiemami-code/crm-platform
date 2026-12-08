type HostCall = (request: { action: string; payload: Record<string, unknown> }) => Promise<unknown>;
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

export const loadNativeCatalogPage = async (input: {
  search: string; afterCursor: string | null; pageSize: number; priceListId: string | null;
}): Promise<Record<string, unknown>> => {
  const api = (globalThis as unknown as {
    frontComponentHostCommunicationApi?: { callQuotationRoute?: HostCall };
  }).frontComponentHostCommunicationApi;
  if (typeof api?.callQuotationRoute !== 'function') {
    throw new Error('ارتباط امن با سرور برقرار نیست.');
  }
  const response = record(await api.callQuotationRoute({
    action: 'catalog-picker-page',
    payload: { ...input, currencyCode: 'IRR' },
  }));
  const body = record(response?.data) ?? response;
  if (!body) throw new Error('پاسخ کاتالوگ معتبر نیست.');
  if (body.success !== true) return body;
  if (body.priceListId !== input.priceListId || body.pageSize !== input.pageSize ||
      !Array.isArray(body.items) || body.items.length > input.pageSize ||
      typeof body.hasNextPage !== 'boolean' ||
      (body.endCursor !== null && typeof body.endCursor !== 'string') ||
      (body.hasNextPage && (typeof body.endCursor !== 'string' || body.endCursor === input.afterCursor))) {
    throw new Error('پاسخ صفحه‌بندی کاتالوگ معتبر نیست.');
  }
  return body;
};

export type NativePriceListOption = { id: string; name: string; isDefault: boolean };

export const loadNativePriceListOptions = async (): Promise<NativePriceListOption[]> => {
  const api = (globalThis as unknown as {
    frontComponentHostCommunicationApi?: { callQuotationRoute?: HostCall };
  }).frontComponentHostCommunicationApi;
  if (typeof api?.callQuotationRoute !== 'function') throw new Error('ارتباط امن با سرور برقرار نیست.');
  const response = record(await api.callQuotationRoute({
    action: 'catalog-picker-lists', payload: { currencyCode: 'IRR' },
  }));
  const body = record(response?.data) ?? response;
  if (!body || body.success !== true || !Array.isArray(body.options) || body.options.length > 1000) {
    throw new Error(typeof body?.message === 'string' ? body.message : 'دریافت فهرست‌های قیمت معتبر انجام نشد.');
  }
  const ids = new Set<string>();
  return body.options.map((value: unknown) => {
    const row = record(value);
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id) ||
        typeof row.name !== 'string' || !row.name.trim() || typeof row.isDefault !== 'boolean') {
      throw new Error('پاسخ فهرست‌های قیمت معتبر نیست.');
    }
    ids.add(row.id);
    return { id: row.id, name: row.name.trim(), isDefault: row.isDefault };
  });
};

export type TransitionPrice = {
  id: string;
  unitPriceExact: string | null;
  selectedPriceId: string | null;
  selectedPriceValidFrom: string | null;
};

export const loadNativeTransitionPrices = async (priceListId: string | null, itemIds: string[]) => {
  const api = (globalThis as unknown as {
    frontComponentHostCommunicationApi?: { callQuotationRoute?: HostCall };
  }).frontComponentHostCommunicationApi;
  if (typeof api?.callQuotationRoute !== 'function') throw new Error('ارتباط امن با سرور برقرار نیست.');
  if (itemIds.length < 1 || itemIds.length > 100 || new Set(itemIds).size !== itemIds.length) {
    throw new Error('پیش‌نمایش حداکثر ۱۰۰ کالای متمایز را پشتیبانی می‌کند.');
  }
  const response = record(await api.callQuotationRoute({
    action: 'catalog-picker-transition-preview', payload: { currencyCode: 'IRR', priceListId, itemIds },
  }));
  const body = record(response?.data) ?? response;
  if (!body || body.success !== true || body.priceListId !== priceListId ||
      typeof body.pricingDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.pricingDay) ||
      body.hasNextPage !== false || !Array.isArray(body.items) || body.items.length > itemIds.length) {
    throw new Error(typeof body?.message === 'string' ? body.message : 'پیش‌نمایش قیمت معتبر نیست.');
  }
  const rows: TransitionPrice[] = [];
  const seen = new Set<string>();
  for (const value of body.items) {
    const row = record(value);
    if (!row || typeof row.id !== 'string' || !itemIds.includes(row.id) || seen.has(row.id) ||
        (row.unitPriceExact !== null && (typeof row.unitPriceExact !== 'string' || !/^\d+\.\d{6}$/.test(row.unitPriceExact))) ||
        (row.selectedPriceId !== null && typeof row.selectedPriceId !== 'string') ||
        (row.selectedPriceValidFrom !== null && typeof row.selectedPriceValidFrom !== 'string') ||
        (row.unitPriceExact !== null && (priceListId === null ? row.selectedPriceId !== null : !row.selectedPriceId))) {
      throw new Error('پاسخ قیمت ردیف‌ها معتبر نیست.');
    }
    seen.add(row.id);
    rows.push({ id: row.id, unitPriceExact: row.unitPriceExact as string | null,
      selectedPriceId: row.selectedPriceId as string | null, selectedPriceValidFrom: row.selectedPriceValidFrom as string | null });
  }
  return { pricingDay: body.pricingDay, rows };
};
