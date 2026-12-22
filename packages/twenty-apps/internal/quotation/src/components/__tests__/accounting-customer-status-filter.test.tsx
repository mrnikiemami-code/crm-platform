// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountingCustomerSection } from 'src/components/accounting/accounting-customer-section';

const { route, snackbar, confirm } = vi.hoisted(() => ({ route: vi.fn(), snackbar: vi.fn(), confirm: vi.fn() }));
vi.mock('src/components/quotation-api', () => ({
  ACCOUNTING_IMPORT_ROUTE: '/quotation/accounting-import',
  callAppRoute: route,
}));
vi.mock('twenty-sdk/front-component', () => ({ enqueueSnackbar: snackbar }));
vi.mock('src/components/accounting/confirm-accounting-action', () => ({ confirmAccountingAction: confirm }));

const row = (id: string, decision: string, overrides: Record<string, unknown> = {}) => ({
  externalPartyId: id, code: id, fullName: 'Customer ' + id, mobile: null, nationalCode: null, remoteVersion: 'v1',
  autoEligible: decision === 'LINK_SUGGESTED', decision, existingLinkId: null, suggestedInternalPartyId: null,
  resolvedPartyType: 'PERSON', conflictCode: null, warnings: [], profileChanges: [], ...overrides,
});
const ROWS_BY_FILTER: Record<string, ReturnType<typeof row>[]> = {
  ALL: [row('one', 'LINK_SUGGESTED'), row('two', 'LINK_SUGGESTED')],
  CONFLICT: [row('far', 'AMBIGUOUS_CRM_MATCH', { conflictCode: 'AMBIGUOUS_NAME' })],
  DUPLICATE: [],
};
const reply = (data: Record<string, unknown>) => ({ ok: true, status: 200, data: { success: true, ...data } });
const pageFor = (filter: string, overrides: Record<string, unknown> = {}) => ({ page: {
  rows: ROWS_BY_FILTER[filter] ?? [], hasNextPage: false, pageSize: 25, totalKnown: (ROWS_BY_FILTER[filter] ?? []).length,
  statusFilter: filter, snapshot: { snapshotId: 'snap', syncStatus: 'COMPLETE', readStrategy: 'REMOTE_UNPAGED', degradedReason: null },
  summary: { NEEDS_CRM_RECORD: 0 }, ...overrides,
} });
const pageCalls = () => route.mock.calls.filter(([, body]) => body.action === 'preview-parties-page').map(([, body]) => body);

beforeEach(() => {
  route.mockReset();
  snackbar.mockReset();
  snackbar.mockResolvedValue(undefined);
  confirm.mockReset();
  confirm.mockResolvedValue(false);
  route.mockImplementation(async (_path, body) => {
    if (body.action === 'preview-parties-page') return reply(pageFor(body.statusFilter ?? 'ALL'));
    throw new Error('Unexpected action: ' + body.action);
  });
});
afterEach(cleanup);

const renderReady = async () => {
  render(<AccountingCustomerSection connectionId="mock-connection" canManage />);
  await screen.findByText('Customer one');
};

describe('customer status filter', () => {
  it('asks the server for the whole filtered result from page one and drops the hidden selection', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('checkbox', { name: 'انتخاب Customer one' }));
    await screen.findByRole('button', { name: 'دریافت انتخاب‌شده‌ها (۱)' });
    fireEvent.click(screen.getByRole('button', { name: 'دارای تعارض' }));
    await screen.findByText('Customer far');
    expect(pageCalls().at(-1)).toMatchObject({ statusFilter: 'CONFLICT', cursor: null, search: '' });
    expect(pageCalls().at(-1)).not.toHaveProperty('pageNumber');
    expect(screen.queryByText('Customer one')).toBeNull();
    expect(screen.getByRole('button', { name: 'دریافت همه از حسابداری' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'شناسهٔ تکراری' }));
    await screen.findByText('مشتری‌ای با وضعیت «شناسهٔ تکراری» پیدا نشد');
    fireEvent.click(screen.getByRole('button', { name: 'همه' }));
    await screen.findByText('Customer one');
    expect(pageCalls().at(-1)).not.toHaveProperty('statusFilter');
  });

  it('keeps the filter with a new search', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('button', { name: 'دارای تعارض' }));
    await screen.findByText('Customer far');
    fireEvent.change(screen.getByPlaceholderText('نام، کد ملی یا شناسه'), { target: { value: 'far' } });
    fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }));
    await waitFor(() => expect(pageCalls().at(-1)).toMatchObject({ statusFilter: 'CONFLICT', search: 'far', cursor: null }));
    expect(screen.getByRole('button', { name: 'دارای تعارض' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the server refusal and never rows from a response that ignored the filter', async () => {
    await renderReady();
    route.mockImplementation(async (_path, body) => body.statusFilter === 'NEEDS_PICK'
      ? { ok: true, status: 200, data: { success: false, code: 'STATUS_FILTER_TOO_BROAD', message: 'این فیلتر برای تعداد زیادی مشتری نیاز به تطبیق با CRM دارد' } }
      : reply(pageFor('ALL', { statusFilter: undefined })));
    fireEvent.click(screen.getByRole('button', { name: 'نیازمند انتخاب' }));
    await screen.findByText(/این فیلتر برای تعداد زیادی مشتری/);
    expect(screen.queryByText('Customer one')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'وصل‌شده' }));
    await screen.findByText('فیلتر وضعیت روی کل فهرست اعمال نشد؛ فیلتر «همه» را انتخاب کنید.');
    expect(screen.queryByText('Customer one')).toBeNull();
  });

  it('shows only the latest filter when responses arrive out of order', async () => {
    await renderReady();
    let releaseSlow: () => void = () => undefined;
    route.mockImplementation(async (_path, body) => {
      if (body.statusFilter === 'CONFLICT') await new Promise<void>((resolve) => { releaseSlow = resolve; });
      return reply(pageFor(body.statusFilter ?? 'ALL'));
    });
    fireEvent.click(screen.getByRole('button', { name: 'دارای تعارض' }));
    fireEvent.click(screen.getByRole('button', { name: 'شناسهٔ تکراری' }));
    await screen.findByText('مشتری‌ای با وضعیت «شناسهٔ تکراری» پیدا نشد');
    releaseSlow();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText('Customer far')).toBeNull();
  });

  it('transfer-all walks the full list without the status filter', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('button', { name: 'دارای تعارض' }));
    await screen.findByText('Customer far');
    const before = pageCalls().length;
    fireEvent.click(screen.getByRole('button', { name: 'دریافت همه از حسابداری' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    const transferCalls = pageCalls().slice(before);
    expect(transferCalls.length).toBeGreaterThan(0);
    for (const body of transferCalls) expect(body).not.toHaveProperty('statusFilter');
    expect(confirm.mock.calls[0][0]).toContain('۲ مشتری آماده دریافت');
    expect(route.mock.calls.some(([, body]) => body.action === 'apply-parties')).toBe(false);
  });
});
