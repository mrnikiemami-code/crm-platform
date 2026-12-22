// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountingCatalogSection } from 'src/components/accounting/accounting-catalog-section';

const { route, snackbar } = vi.hoisted(() => ({ route: vi.fn(), snackbar: vi.fn() }));
vi.mock('src/components/quotation-api', () => ({
  ACCOUNTING_IMPORT_ROUTE: '/quotation/accounting-import',
  QUOTATION_UNITS_ROUTE: '/quotation/units',
  callAppRoute: route,
}));
vi.mock('twenty-sdk/front-component', () => ({ enqueueSnackbar: snackbar }));

const unit = 'unit-master-id';
const row = (id: string, decision: string) => ({
  externalItemId: id, code: id, name: 'Item ' + id, decision, remoteVersion: 'v1',
  suggestedInternalItemId: 'crm-' + id, suggestedInternalItemName: 'CRM ' + id,
  suggestedUnitRecordId: unit, vendorUnitName: 'عدد', priceMicros: '1000000', warnings: [],
});
const ROWS_BY_FILTER: Record<string, ReturnType<typeof row>[]> = {
  ALL: [row('one', 'LINK_SUGGESTED'), row('two', 'LINK_SUGGESTED')],
  NEEDS_ACTION: [row('far', 'LINK_AMBIGUOUS')],
  DUPLICATE: [],
};
const reply = (data: Record<string, unknown>) => ({ ok: true, status: 200, data: { success: true, ...data } });
const pageFor = (filter: string, overrides: Record<string, unknown> = {}) => ({ page: {
  rows: ROWS_BY_FILTER[filter] ?? [], hasNextPage: false, pageSize: 25, totalKnown: (ROWS_BY_FILTER[filter] ?? []).length,
  statusFilter: filter, snapshot: { snapshotId: 'snap', syncStatus: 'COMPLETE', readStrategy: 'REMOTE_UNPAGED' }, summary: { unlinked: 2 },
  ...overrides,
} });
const pageCalls = () => route.mock.calls.filter(([, body]) => body.action === 'preview-items-page').map(([, body]) => body);

beforeEach(() => {
  route.mockReset();
  snackbar.mockReset();
  snackbar.mockResolvedValue(undefined);
  route.mockImplementation(async (_path, body) => {
    if (body.action === 'list') return reply({ units: [{ recordId: unit, name: 'عدد', accountingCode: '001', isActive: true }] });
    if (body.action === 'preview-items-page') return reply(pageFor(body.statusFilter ?? 'ALL'));
    throw new Error('Unexpected action: ' + body.action);
  });
});
afterEach(cleanup);

const renderReady = async () => {
  render(<AccountingCatalogSection connectionId="mock-connection" canManage moneyUnitLabel="ریال" />);
  await screen.findByRole('checkbox', { name: 'انتخاب Item one' });
  await waitFor(() => expect((screen.getByRole('checkbox', { name: 'انتخاب Item one' }) as HTMLInputElement).disabled).toBe(false));
};

describe('catalog status filter', () => {
  it('asks the server for the whole filtered result from page one and drops the hidden selection', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('checkbox', { name: 'انتخاب Item one' }));
    await screen.findByText(/کالای انتخاب‌شده/);
    fireEvent.click(screen.getByRole('button', { name: 'نیازمند رسیدگی' }));
    await screen.findByText('Item far');
    expect(pageCalls().at(-1)).toMatchObject({ statusFilter: 'NEEDS_ACTION', cursor: null, search: '' });
    expect(pageCalls().at(-1)).not.toHaveProperty('pageNumber');
    expect(screen.queryByText('Item one')).toBeNull();
    expect(screen.getByText('برای دریافت انتخابی، کالاها را علامت بزنید.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'کد تکراری' }));
    await screen.findByText('کالایی با وضعیت «کد تکراری» پیدا نشد');
    fireEvent.click(screen.getByRole('button', { name: 'همه' }));
    await screen.findByText('Item one');
    expect(pageCalls().at(-1)).not.toHaveProperty('statusFilter');
  });

  it('keeps the filter with a new search', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('button', { name: 'نیازمند رسیدگی' }));
    await screen.findByText('Item far');
    fireEvent.change(screen.getByPlaceholderText('نام یا کد کالا'), { target: { value: 'far' } });
    fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }));
    await waitFor(() => expect(pageCalls().at(-1)).toMatchObject({ statusFilter: 'NEEDS_ACTION', search: 'far', cursor: null }));
  });

  it('never shows rows from a response that did not apply the requested filter', async () => {
    await renderReady();
    route.mockImplementation(async (_path, body) => body.action === 'preview-items-page' ? reply(pageFor('ALL', { statusFilter: undefined })) : reply({ units: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'نیازمند رسیدگی' }));
    await screen.findByText('فیلتر وضعیت روی کل فهرست اعمال نشد؛ فیلتر «همه» را انتخاب کنید.');
    expect(screen.queryByText('Item one')).toBeNull();
  });

  it('shows only the latest filter when responses arrive out of order', async () => {
    await renderReady();
    let releaseSlow: () => void = () => undefined;
    route.mockImplementation(async (_path, body) => {
      if (body.action !== 'preview-items-page') return reply({ units: [] });
      if (body.statusFilter === 'NEEDS_ACTION') await new Promise<void>((resolve) => { releaseSlow = resolve; });
      return reply(pageFor(body.statusFilter ?? 'ALL'));
    });
    fireEvent.click(screen.getByRole('button', { name: 'نیازمند رسیدگی' }));
    fireEvent.click(screen.getByRole('button', { name: 'کد تکراری' }));
    await screen.findByText('کالایی با وضعیت «کد تکراری» پیدا نشد');
    releaseSlow();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText('Item far')).toBeNull();
    expect(screen.getByText('کالایی با وضعیت «کد تکراری» پیدا نشد')).toBeTruthy();
  });

  it('transfer-all walks the full list without the status filter', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('button', { name: 'نیازمند رسیدگی' }));
    await screen.findByText('Item far');
    const before = pageCalls().length;
    fireEvent.click(screen.getByRole('button', { name: 'دریافت همه از حسابداری' }));
    await screen.findByRole('dialog', { name: 'دریافت کالا از حسابداری' });
    const transferCalls = pageCalls().slice(before);
    expect(transferCalls.length).toBeGreaterThan(0);
    for (const body of transferCalls) expect(body).not.toHaveProperty('statusFilter');
    expect(screen.getByText('۲ کالا برای دریافت')).toBeTruthy();
  });
});
