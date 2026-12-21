// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { route } = vi.hoisted(() => ({ route: vi.fn() }));
vi.mock('src/components/quotation-api', async (importOriginal) => ({
  ...await importOriginal<typeof import('src/components/quotation-api')>(),
  callAppRoute: (...args: unknown[]) => route(...args),
}));
vi.mock('src/components/accounting/confirm-accounting-action', () => ({
  confirmAccountingAction: vi.fn(async () => true),
}));
vi.mock('twenty-sdk/front-component', () => ({
  enqueueSnackbar: vi.fn(async () => undefined),
  openCommandConfirmationModal: vi.fn(async () => 'confirm'),
}));

import { CustomerOutboundGrid, executeReviewedCustomer, previewOutboundCustomer } from 'src/components/accounting/accounting-customer-outbound-grid';

const connectionId = 'conn-1';
const fingerprint = 'a'.repeat(64);
const company = { id: 'company-1', label: 'شرکت نخست', detail: null, type: 'COMPANY' as const };
const secondCompany = { id: 'company-2', label: 'شرکت دوم', detail: null, type: 'COMPANY' as const };
const reply = (data: Record<string, unknown>) => ({ ok: true, data });
const requests = () => route.mock.calls.map(call => call[1] as Record<string, unknown>);
const preview = (id: string, type = 'COMPANY') => ({
  fingerprint, mode: 'CREATE', partyType: type, connectionId, internalPartyId: id,
  fullName: id, canExecute: true, blockedCode: null, changes: [], preserved: [], candidates: [], unsupportedFields: [],
});

beforeEach(() => {
  route.mockReset();
  route.mockImplementation(async (_path, body: Record<string, unknown>) => {
    if (body.action === 'search-party-candidates') return reply({ success: true, candidates: {
      rows: body.cursor ? [secondCompany] : [company], hasNextPage: !body.cursor, endCursor: body.cursor ? null : 'page-2', totalKnown: 2,
    } });
    if (body.action === 'preview-party-push') return reply({ success: true, preview: preview(String(body.internalPartyId), String(body.partyType)) });
    if (body.action === 'execute-party-push') return reply({ success: true, outcome: { operationId: 'operation-' + String(body.internalPartyId), externalPartyId: '42' } });
    throw new Error('Unexpected action: ' + String(body.action));
  });
});
afterEach(cleanup);

describe('customer outbound multi-selection', () => {
  it('retains selected customers across pages, confirms reviewed identities and never requests price-group settings', async () => {
    render(<CustomerOutboundGrid connectionId={connectionId} canManage onBack={() => {}} onFinance={() => {}} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'انتخاب شرکت نخست' }));
    fireEvent.click(screen.getByRole('button', { name: 'بعدی' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'انتخاب شرکت دوم' }));
    fireEvent.click(screen.getByRole('button', { name: /ارسال انتخاب‌شده‌ها/ }));
    const dialog = await screen.findByRole('dialog', { name: 'ارسال مشتریان به حسابداری' });
    expect(requests().filter(body => body.action === 'execute-party-push')).toHaveLength(0);
    expect(within(dialog).getByText('شرکت نخست')).toBeTruthy();
    expect(within(dialog).getByText('شرکت دوم')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /تأیید و ارسال/ }));
    await screen.findByRole('dialog', { name: 'نتیجه ارسال مشتریان' });
    expect(requests().filter(body => body.action === 'execute-party-push')).toEqual([
      { action: 'execute-party-push', connectionId, partyType: 'COMPANY', internalPartyId: company.id, expectedFingerprint: fingerprint },
      { action: 'execute-party-push', connectionId, partyType: 'COMPANY', internalPartyId: secondCompany.id, expectedFingerprint: fingerprint },
    ]);
    expect(requests().some(body => body.action === 'customer-price-list' || body.action === 'map-customer-price-group')).toBe(false);
  });

  it('checks a single customer immediately and never opens an empty preview for missing identity', async () => {
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body: Record<string, unknown>) =>
      body.action === 'preview-party-push' ? reply({ success: false, code: 'ACCOUNTING_PARTY_IDENTITY_MISSING' }) : original(path, body));
    render(<CustomerOutboundGrid connectionId={connectionId} canManage onBack={() => {}} onFinance={() => {}} />);
    await screen.findByRole('checkbox', { name: 'انتخاب شرکت نخست' });
    fireEvent.click(screen.getByRole('button', { name: /^ارسال$/ }));
    await waitFor(() => expect(requests().filter(body => body.action === 'preview-party-push')).toHaveLength(1));
    expect((await screen.findAllByText(/شماره همراه/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests().filter(body => body.action === 'execute-party-push')).toHaveLength(0);
  });

  it('requires explicitly approving all discovered CRM candidates before sending', async () => {
    render(<CustomerOutboundGrid connectionId={connectionId} canManage onBack={() => {}} onFinance={() => {}} />);
    await screen.findByRole('checkbox', { name: 'انتخاب شرکت نخست' });
    fireEvent.click(screen.getByRole('button', { name: 'ارسال همه به حسابداری' }));
    const dialog = await screen.findByRole('dialog', { name: 'ارسال مشتریان به حسابداری' });
    const send = within(dialog).getByRole('button', { name: /تأیید و ارسال/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(requests().filter(body => body.action === 'preview-party-push')).toHaveLength(2);
    expect(requests().filter(body => body.action === 'execute-party-push')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأیید همه موارد قابل ارسال' }));
    await waitFor(() => expect((within(dialog).getByRole('button', { name: /تأیید و ارسال/ }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('does not offer confirmation when every selected customer is blocked', async () => {
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body: Record<string, unknown>) =>
      body.action === 'preview-party-push' ? reply({ success: false, code: 'ACCOUNTING_PARTY_IDENTITY_MISSING' }) : original(path, body));
    render(<CustomerOutboundGrid connectionId={connectionId} canManage onBack={() => {}} onFinance={() => {}} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'انتخاب شرکت نخست' }));
    fireEvent.click(screen.getByRole('button', { name: /ارسال انتخاب‌شده‌ها/ }));
    const dialog = await screen.findByRole('dialog', { name: 'ارسال مشتریان به حسابداری' });
    expect(within(dialog).getByText('علت خطا')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /تأیید و ارسال/ })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'تأیید همه موارد قابل ارسال' })).toBeNull();
    expect(requests().filter(body => body.action === 'execute-party-push')).toHaveLength(0);
  });

  it('never dispatches the remaining customers after an unconfirmed result', async () => {
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body: Record<string, unknown>) =>
      body.action === 'execute-party-push' ? reply({ success: true, outcome: {} }) : original(path, body));
    render(<CustomerOutboundGrid connectionId={connectionId} canManage onBack={() => {}} onFinance={() => {}} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'انتخاب شرکت نخست' }));
    fireEvent.click(screen.getByRole('button', { name: 'بعدی' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'انتخاب شرکت دوم' }));
    fireEvent.click(screen.getByRole('button', { name: /ارسال انتخاب‌شده‌ها/ }));
    const dialog = await screen.findByRole('dialog', { name: 'ارسال مشتریان به حسابداری' });
    fireEvent.click(within(dialog).getByRole('button', { name: /تأیید و ارسال/ }));
    const result = await screen.findByRole('dialog', { name: 'نتیجه ارسال مشتریان' });
    expect(within(result).getByText('نتیجه نامشخص')).toBeTruthy();
    expect(within(result).getByText('ارسال نشد')).toBeTruthy();
    expect(requests().filter(body => body.action === 'execute-party-push')).toHaveLength(1);
  });

  it('validates preview identity and keeps known refusal separate from uncertain outcome', async () => {
    route.mockResolvedValueOnce(reply({ success: true, preview: preview('another-customer') }));
    const mismatch = await previewOutboundCustomer(connectionId, company);
    expect(mismatch.preview).toBeNull();
    expect((await executeReviewedCustomer(connectionId, mismatch)).state).toBe('NOT_PROCESSED');
    const reviewed = await previewOutboundCustomer(connectionId, company);
    route.mockResolvedValueOnce(reply({ success: false, code: 'ACCOUNTING_PARTY_IDENTITY_MISSING' }));
    const refused = await executeReviewedCustomer(connectionId, reviewed);
    expect(refused.state).toBe('REFUSED');
    expect(refused.message).toContain('شماره همراه');
    route.mockRejectedValueOnce(new Error('timeout'));
    expect((await executeReviewedCustomer(connectionId, reviewed)).state).toBe('UNKNOWN');
  });
});
