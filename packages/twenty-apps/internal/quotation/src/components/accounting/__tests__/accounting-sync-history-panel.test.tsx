// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callAccountingSyncHistoryNestAction = vi.fn();
const callAccountingSyncHistoryConnectionsNestAction = vi.fn();

vi.mock('src/components/quotation-api', () => ({
  callAccountingSyncHistoryNestAction: (body: Record<string, unknown>) =>
    callAccountingSyncHistoryNestAction(body),
  callAccountingSyncHistoryConnectionsNestAction: (body: Record<string, unknown>) =>
    callAccountingSyncHistoryConnectionsNestAction(body),
}));

import { AccountingSyncHistoryPanel } from 'src/components/accounting/accounting-sync-history-panel';

const connectionId = '11111111-1111-4111-8111-111111111111';
const operationId = '99999999-9999-5999-8999-999999999999';
const internalEntityId = '22222222-2222-4222-8222-222222222222';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: operationId,
  kind: 'CATALOG_ITEM_CREATE',
  state: 'SUCCEEDED',
  attempts: 1,
  referenceCode: '912999921',
  connection: { status: 'FOUND', name: 'اتصال آسان' },
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:01.000Z',
  errorCode: null,
  subject: { family: 'ITEM', status: 'FOUND', name: 'پیچ ۱۰' },
  technical: {
    internalEntityId,
    internalRevision: 3,
    correlationId: 'corr-abc',
    payloadFingerprint: 'fingerprint-1',
  },
  ...overrides,
});

const respond = (operations: Record<string, unknown>[], total = operations.length) =>
  callAccountingSyncHistoryNestAction.mockResolvedValue({
    ok: true,
    status: 200,
    data: { success: true, total, operations },
  });

const respondConnections = (hasMore = false) =>
  callAccountingSyncHistoryConnectionsNestAction.mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      success: true,
      hasMore,
      connections: [
        { id: connectionId, name: 'اتصال آسان', deleted: false },
        { id: '33333333-3333-4333-8333-333333333333', name: 'اتصال قدیمی', deleted: true },
      ],
    },
  });

beforeEach(() => {
  callAccountingSyncHistoryNestAction.mockReset();
  callAccountingSyncHistoryConnectionsNestAction.mockReset();
  respondConnections();
});

afterEach(cleanup);

describe('AccountingSyncHistoryPanel', () => {
  it('shows readable Persian rows without technical identifiers in the main table', async () => {
    respond([
      row(),
      row({
        id: 'op-2',
        state: 'FAILED_FINAL',
        errorCode: 'MONEY_UNIT_UNCONFIRMED',
        subject: { family: 'ITEM', status: 'MISSING', name: null },
      }),
    ]);

    render(<AccountingSyncHistoryPanel />);

    const table = await screen.findByRole('table', { name: 'سوابق تبادل اطلاعات حسابداری' });
    const headers = within(table).getAllByRole('columnheader').map((cell) => cell.textContent);

    expect(headers).toEqual([
      'نام',
      'نوع عملیات',
      'اتصال حسابداری',
      'نتیجه',
      'زمان عملیات',
      'تعداد تلاش',
      'کد مرجع حسابداری',
      'عملیات',
    ]);
    expect(within(table).getByText('پیچ ۱۰')).toBeTruthy();
    expect(within(table).getByText('کالای حذف‌شده (کد حسابداری 912999921)')).toBeTruthy();
    expect(within(table).getAllByText('ارسال کالای جدید به حسابداری')).toHaveLength(2);
    expect(within(table).getByText('خطای قطعی')).toBeTruthy();
    expect(table.textContent).not.toContain(internalEntityId);
    expect(table.textContent).not.toContain('corr-abc');
    expect(table.textContent).not.toContain('CATALOG_ITEM_CREATE');
    expect(table.textContent).not.toContain('MONEY_UNIT_UNCONFIRMED');
    expect(screen.queryByRole('button', { name: /حذف|ویرایش|ایجاد|تلاش مجدد/ })).toBeNull();
  });

  it('opens success and failure details with the technical section folded apart', async () => {
    respond([
      row(),
      row({
        id: 'op-2',
        state: 'FAILED_FINAL',
        errorCode: 'MONEY_UNIT_UNCONFIRMED',
        attempts: 2,
      }),
    ]);

    render(<AccountingSyncHistoryPanel />);

    const buttons = await screen.findAllByRole('button', { name: 'مشاهده جزئیات' });

    fireEvent.click(buttons[0]);
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('این عملیات در نرم‌افزار حسابداری با موفقیت انجام شد.')).toBeTruthy();
    expect(within(dialog).getByText('اطلاعات فنی')).toBeTruthy();
    expect(within(dialog).getByText('corr-abc')).toBeTruthy();
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'بستن' }).at(-1)!);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(buttons[1]);
    dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(
        'واحد پول نرم‌افزار حسابداری (ریال یا تومان) تأیید نشده است؛ انتقال مبلغ تا تأیید آن ممنوع است.',
      ),
    ).toBeTruthy();
    expect(dialog.textContent).not.toMatch(/password|token|secret/i);
  });

  it('sends search, filters and paging to the server instead of filtering loaded rows', async () => {
    respond([row()], 60);

    render(<AccountingSyncHistoryPanel />);
    await screen.findByRole('table');

    expect(callAccountingSyncHistoryNestAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, pageSize: 25, kinds: [], states: [], search: '' }),
    );

    // Each control starts its read synchronously; the register is settled once no
    // read is in flight.
    const settled = () =>
      waitFor(() => {
        if (document.querySelector('[aria-busy="true"]') !== null) {
          throw new Error('register still reading');
        }
      });

    fireEvent.change(screen.getByRole('combobox', { name: 'نتیجه' }), {
      target: { value: 'FAILED_FINAL' },
    });
    expect(callAccountingSyncHistoryNestAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ states: ['FAILED_FINAL'], page: 1 }),
    );
    await settled();

    fireEvent.change(screen.getByRole('combobox', { name: 'اتصال حسابداری' }), {
      target: { value: connectionId },
    });
    await settled();
    fireEvent.change(screen.getByRole('searchbox', { name: 'جست‌وجو' }), {
      target: { value: '912999921' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }));
    expect(callAccountingSyncHistoryNestAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        search: '912999921',
        connectionId,
        states: ['FAILED_FINAL'],
      }),
    );
    await settled();

    fireEvent.change(screen.getByRole('combobox', { name: 'بازهٔ زمانی' }), {
      target: { value: 'DAYS_7' },
    });
    const rangeBody = callAccountingSyncHistoryNestAction.mock.lastCall?.[0] as {
      createdFrom: string;
    };
    expect(Date.parse(rangeBody.createdFrom)).toBeLessThan(
      Date.now() - 6 * 86_400_000,
    );
    await settled();

    fireEvent.click(screen.getByRole('button', { name: 'بعدی' }));
    expect(callAccountingSyncHistoryNestAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 }),
    );
  });

  it('states a refusal in Persian instead of showing an empty register', async () => {
    callAccountingSyncHistoryNestAction.mockResolvedValue({
      ok: true,
      status: 200,
      data: { success: false, code: 'PERMISSION_DENIED' },
    });

    render(<AccountingSyncHistoryPanel />);

    expect(
      await screen.findByText('شما به سوابق تبادل اطلاعات حسابداری دسترسی ندارید.'),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('names the rejected filter in Persian', async () => {
    callAccountingSyncHistoryNestAction.mockResolvedValue({
      ok: true,
      status: 200,
      data: { success: false, code: 'INVALID_INPUT', field: 'dateRange' },
    });

    render(<AccountingSyncHistoryPanel />);

    expect(
      await screen.findByText('تاریخ شروع بازهٔ زمانی نمی‌تواند بعد از تاریخ پایان باشد.'),
    ).toBeTruthy();
  });

  it('keeps technical details away from readers the server did not authorize', async () => {
    respond([
      row({ technical: null, state: 'FAILED_FINAL', errorCode: 'SOMETHING_NEW' }),
    ]);

    render(<AccountingSyncHistoryPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'مشاهده جزئیات' }));
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).queryByText('اطلاعات فنی')).toBeNull();
    expect(dialog.textContent).not.toContain('SOMETHING_NEW');
    expect(dialog.textContent).not.toContain(operationId);
    expect(
      within(dialog).getByText(
        'برای این خطا توضیح فارسی ثبت نشده است؛ برای جزئیات با مدیر تنظیمات حسابداری تماس بگیرید.',
      ),
    ).toBeTruthy();
  });

  it('separates unavailable information from confirmed deletion', async () => {
    respond([
      row({ id: 'op-1', subject: { family: 'CUSTOMER', status: 'UNAVAILABLE', name: null } }),
      row({ id: 'op-2', subject: { family: 'CUSTOMER', status: 'MISSING', name: null }, referenceCode: null }),
      row({ id: 'op-3', connection: { status: 'DELETED', name: 'اتصال قدیمی' } }),
      row({ id: 'op-4', connection: { status: 'UNAVAILABLE', name: null } }),
    ]);

    render(<AccountingSyncHistoryPanel />);

    const table = await screen.findByRole('table');

    expect(within(table).getByText('مشتری (اطلاعات آن برای شما در دسترس نیست)')).toBeTruthy();
    expect(within(table).getByText('مشتری حذف‌شده')).toBeTruthy();
    expect(within(table).getByText('اتصال قدیمی (غیرفعال‌شده)')).toBeTruthy();
    expect(within(table).getByText('اتصال (اطلاعات آن برای شما در دسترس نیست)')).toBeTruthy();
  });

  it('lists deactivated connections and offers a connection search when the list is longer', async () => {
    respondConnections(true);
    respond([row()]);

    render(<AccountingSyncHistoryPanel />);
    await screen.findByRole('table');

    expect(await screen.findByRole('option', { name: 'اتصال قدیمی (غیرفعال‌شده)' })).toBeTruthy();
    const connectionSearch = screen.getByRole('textbox', { name: 'جست‌وجوی اتصال حسابداری' });

    fireEvent.change(connectionSearch, { target: { value: 'آسان' } });
    fireEvent.keyDown(connectionSearch, { key: 'Enter' });
    expect(callAccountingSyncHistoryConnectionsNestAction).toHaveBeenLastCalledWith({ search: 'آسان' });
  });
});
