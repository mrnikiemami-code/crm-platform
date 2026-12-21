// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { route } = vi.hoisted(() => ({ route: vi.fn() }));
vi.mock('src/components/quotation-api', async (importOriginal) => ({
  ...await importOriginal<typeof import('src/components/quotation-api')>(),
  callAppRoute: (...args: unknown[]) => route(...args),
}));
vi.mock('twenty-sdk/front-component', () => ({
  enqueueSnackbar: vi.fn(async () => undefined),
  openCommandConfirmationModal: vi.fn(async () => 'confirm'),
}));

import { AccountingDocumentsSection } from 'src/components/accounting/accounting-documents-section';
import { type ConnectionRecord } from 'src/components/accounting/accounting-shared';

const connectionId = 'conn-1';
const fingerprint = 'b'.repeat(64);
const reply = (data: Record<string, unknown>) => ({ ok: true, data });
const requests = () => route.mock.calls.map((call) => call[1] as Record<string, unknown>);
const queueRow = (id: string, number: string, sendState = 'PENDING', externalDocumentId: string | null = null) => ({
  quotationId: id, quotationNumber: number, status: 'ISSUED', customerName: 'مشتری ' + number,
  issuedAt: '2026-12-20T08:00:00.000Z', totalExact: '1090000.000000', sendState,
  lastErrorCode: sendState === 'ACKNOWLEDGED' ? 'ASAN_DOCUMENT_READBACK_REQUIRED' : null, externalDocumentId,
});
const documentPreview = {
  checks: [{ code: 'CUSTOMER_LINKED', ok: true }, { code: 'AMOUNT_RECONCILED', ok: true }],
  warnings: [], moneyUnit: 'RIAL', customerExternalId: '12',
  document: { CustomerID: 12, UserID: 1, FactorDetails: [] },
  documentError: null,
  lines: [{ lineId: 'line-1', name: 'کالای آزمایشی', description: '', externalItemId: '5', quantity: 2, totalMicros: '1000000.000000', taxMicros: '90000.000000', problem: null }],
  totals: { total: '1090000.000000', tax: '90000.000000', discount: '0.000000' },
  outboundEnabled: true, documentExportEnabled: true,
};

const renderSection = () => render(
  <AccountingDocumentsSection connection={{ id: connectionId } as ConnectionRecord} operations={[]} busy={false} canManage
    onReload={() => {}} outboundEnabled documentExportEnabled taxMappingCount={0} taxHandling="NONE" />,
);

beforeEach(() => {
  route.mockReset();
  route.mockImplementation(async (_path, body: Record<string, unknown>) => {
    if (body.action === 'list-exportable-quotations') return reply({
      success: true,
      page: { rows: [queueRow('q-1', 'Q-1'), queueRow('q-2', 'Q-2', 'ACKNOWLEDGED', '77')], hasNextPage: false },
      readiness: { connectionId, outboundEnabled: true, documentExportEnabled: true, destinationWritable: true },
    });
    if (body.action === 'preview-quotation-export') return reply({ success: true, preview: {
      decision: { kind: 'READY' }, documentPreview, expectedFingerprint: fingerprint,
    } });
    if (body.action === 'execute-quotation-export') return reply({ success: true, outcome: {
      operationId: 'op-1', externalDocumentId: '501', documentNumber: '501',
    } });
    throw new Error('Unexpected action: ' + String(body.action));
  });
});
afterEach(cleanup);

describe('quotation document export', () => {
  it('sends only after the operator reviews the exact sealed document and binds the reviewed fingerprint', async () => {
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'ارسال' }));
    const dialog = await screen.findByRole('dialog', { name: 'ارسال پیش‌فاکتور Q-1 به حسابداری' });
    expect(await within(dialog).findByText('کالای آزمایشی')).toBeTruthy();
    expect(within(dialog).getByText('برابر با پیش‌فاکتور')).toBeTruthy();
    expect(requests().some((body) => body.action === 'execute-quotation-export')).toBe(false);

    fireEvent.click(within(dialog).getByRole('button', { name: /تأیید و ارسال/ }));
    expect(await within(dialog).findByText('ثبت شد — شماره سند 501')).toBeTruthy();
    expect(requests().filter((body) => body.action === 'execute-quotation-export')).toEqual([
      { action: 'execute-quotation-export', connectionId, quotationId: 'q-1', expectedFingerprint: fingerprint },
    ]);
  });

  it('never offers to resend an acknowledged document and shows its retained number', async () => {
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'نیازمند بررسی' }));
    expect(await screen.findByText('شماره دریافت شد؛ نیازمند تطبیق')).toBeTruthy();
    expect(screen.getByText('77')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'ارسال' })).toBeNull();
  });

  it('keeps a blocked document unsendable and explains why', async () => {
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body: Record<string, unknown>) =>
      body.action === 'preview-quotation-export'
        ? reply({ success: true, preview: { decision: { kind: 'BLOCKED', code: 'CUSTOMER_NOT_LINKED' },
            documentPreview: { ...documentPreview, document: null, documentError: { code: 'CUSTOMER_NOT_LINKED', detail: '' } }, expectedFingerprint: null } })
        : original(path, body));
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'ارسال' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('این سند قابل ارسال نیست')).toBeTruthy());
    expect(within(dialog).queryByRole('button', { name: /تأیید و ارسال/ })).toBeNull();
    expect(requests().some((body) => body.action === 'execute-quotation-export')).toBe(false);
  });

  it('names a live Asan destination and points to the test connection while real sends are not approved', async () => {
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body: Record<string, unknown>) =>
      body.action === 'preview-quotation-export'
        ? reply({ success: true, preview: { decision: { kind: 'BLOCKED', code: 'TRANSPORT_NOT_APPROVED' },
            documentPreview: { ...documentPreview, document: null }, expectedFingerprint: null } })
        : original(path, body));
    render(
      <AccountingDocumentsSection connection={{ id: connectionId, name: 'آسان شرکت', adapterId: 'asan' } as ConnectionRecord} operations={[]}
        busy={false} canManage onReload={() => {}} outboundEnabled documentExportEnabled taxMappingCount={0} taxHandling="NONE" />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'ارسال' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/مقصد: آسان شرکت — آسان واقعی/)).toBeTruthy();
    expect(await within(dialog).findByText(/ارسال واقعی به آسان هنوز مجاز نیست/)).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /تأیید و ارسال/ })).toBeNull();
    expect(requests().some((body) => body.action === 'execute-quotation-export')).toBe(false);
  });
});
