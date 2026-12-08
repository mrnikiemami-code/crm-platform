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
