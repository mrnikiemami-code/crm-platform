// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountingCatalogSection } from 'src/components/accounting/accounting-catalog-section';

const { route, confirm, snackbar } = vi.hoisted(() => ({
  route: vi.fn(), confirm: vi.fn(), snackbar: vi.fn(),
}));
vi.mock('src/components/quotation-api', () => ({
  ACCOUNTING_IMPORT_ROUTE: '/quotation/accounting-import',
  QUOTATION_UNITS_ROUTE: '/quotation/units',
  callAppRoute: route,
}));
vi.mock('src/components/accounting/confirm-accounting-action', () => ({ confirmAccountingAction: confirm }));
vi.mock('twenty-sdk/front-component', () => ({ enqueueSnackbar: snackbar }));

const unit = 'unit-master-id';
const row = (id: string, assigned: string | null) => ({
  externalItemId: id, code: id, name: 'Item ' + id,
  decision: 'LINK_SUGGESTED', remoteVersion: 'v1',
  suggestedInternalItemId: 'crm-' + id, suggestedInternalItemName: 'CRM ' + id,
  suggestedUnitRecordId: assigned, vendorUnitName: 'عدد',
  priceMicros: '1000000', warnings: [],
});
const rows = [row('one', unit), row('two', unit), row('blocked', null)];
const reply = (data: Record<string, unknown>) => ({ ok: true, status: 200, data: { success: true, ...data } });
const writes = () => route.mock.calls.filter(([, body]) => body.action === 'apply-items');
const renderReady = async () => {
  render(<AccountingCatalogSection connectionId="mock-connection" canManage moneyUnitLabel="ریال" />);
  const transfer = await screen.findByRole('button', { name: 'انتقال همه بدون قیمت' });
  await waitFor(() => expect((transfer as HTMLButtonElement).disabled).toBe(false));
  return transfer;
};

beforeEach(() => {
  route.mockReset(); confirm.mockReset(); snackbar.mockReset();
  snackbar.mockResolvedValue(undefined);
  route.mockImplementation(async (_path, body) => {
    if (body.action === 'list') return reply({ units: [{ recordId: unit, name: 'عدد', accountingCode: '001', isActive: true }] });
    if (body.action === 'preview-items-page') return reply({ page: {
      rows, hasNextPage: false, pageSize: 100, totalKnown: rows.length,
      snapshot: { snapshotId: 'mock', syncStatus: 'COMPLETE' }, summary: { unlinked: 3 },
    } });
    if (body.action === 'apply-items') return reply({ outcome: { createdLinks: 2, updatedLinks: 0, refused: [] } });
    throw new Error('Unexpected action: ' + body.action);
  });
});
afterEach(cleanup);

describe('catalog bulk transfer', () => {
  it('holds a single operation through confirmation and writes catalog-only without prices', async () => {
    let resolve!: (value: boolean) => void;
    confirm.mockImplementation(() => new Promise<boolean>(r => { resolve = r; }));
    const transfer = await renderReady();
    fireEvent.click(transfer);
    fireEvent.click(transfer);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(writes()).toHaveLength(0);
    resolve(true);
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][1]).toMatchObject({ connectionId: 'mock-connection', applyPrices: false, selections: [
      { externalItemId: 'one', internalItemId: 'crm-one', expectedRemoteVersion: 'v1', unitRecordId: unit },
      { externalItemId: 'two', internalItemId: 'crm-two', expectedRemoteVersion: 'v1', unitRecordId: unit },
    ] });
    await waitFor(() => expect((screen.getByRole('button', { name: 'انتقال همه بدون قیمت' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('cancellation does not write and releases the operation', async () => {
    confirm.mockResolvedValue(false);
    fireEvent.click(await renderReady());
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() => expect((screen.getByRole('button', { name: 'انتقال همه بدون قیمت' }) as HTMLButtonElement).disabled).toBe(false));
    expect(writes()).toHaveLength(0);
  });

  it('does not advertise a malformed successful response as a completed transfer', async () => {
    confirm.mockResolvedValue(true);
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body) => body.action === 'apply-items' ? reply({}) : original(path, body));
    fireEvent.click(await renderReady());
    await screen.findByText('نتیجه انتقال قابل تأیید نیست؛ قبل از تکرار، فهرست را بارگزاری مجدد کنید.');
    expect(writes()).toHaveLength(1);
    expect(snackbar.mock.calls.some(([arg]) => arg.variant === 'success')).toBe(false);
  });

  it('keeps a visible conflict refusal after the automatic preview refresh', async () => {
    confirm.mockResolvedValue(true);
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body) => body.action === 'apply-items'
      ? reply({ success: false, code: 'ACCOUNTING_LINK_CONFLICT' })
      : original(path, body));
    fireEvent.click(await renderReady());
    const message = 'تعارض اتصال فعال کالا؛ ارتباط کالا با حسابداری را بررسی کنید.';
    await waitFor(() => expect(route.mock.calls.filter(([, body]) => body.action === 'preview-items-page' && body.refresh === true)).toHaveLength(2));
    await waitFor(() => expect((screen.getByRole('button', { name: 'انتقال همه بدون قیمت' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText(message)).toBeTruthy();
    expect(snackbar.mock.calls.some(([arg]) => arg.variant === 'success')).toBe(false);
  });
});
