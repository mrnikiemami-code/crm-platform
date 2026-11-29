// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QuotationCurrencySettingsSection } from 'src/components/quotation-currency-settings-section';

const { currenciesActionMock, snackbarMock } = vi.hoisted(() => ({
  currenciesActionMock: vi.fn(),
  snackbarMock: vi.fn(),
}));

vi.mock('src/components/quotation-api', () => ({
  callQuotationCurrenciesNestAction: currenciesActionMock,
}));

vi.mock('twenty-sdk/front-component', () => ({
  enqueueSnackbar: snackbarMock,
}));

const listResponse = {
  data: {
    success: true,
    currencies: [
      {
        recordId: 'currency-1',
        code: 'IRR',
        name: 'ریال ایران',
        isDefault: true,
        isActive: true,
        accountingCode: '888',
      },
    ],
  },
};

const refusalResponse = {
  data: {
    success: false,
    message: 'کد حسابداری این ارز پس از استفاده در پیش‌فاکتور قفل شده است',
  },
};

const renderSection = async () => {
  render(<QuotationCurrencySettingsSection alwaysOpen />);
  await screen.findByText('ریال ایران');
};

const openEditor = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'ویرایش' }));
  await screen.findByRole('dialog');
};

const setCode = (value: string) => {
  fireEvent.change(document.querySelector('#currency-accounting-code') as HTMLInputElement, {
    target: { value },
  });
};

beforeEach(() => {
  currenciesActionMock.mockReset();
  snackbarMock.mockReset();
  currenciesActionMock.mockResolvedValue(listResponse);
});

afterEach(cleanup);

describe('quotation currency settings section', () => {
  it('keeps the dossier and its edit control after a refused accounting code', async () => {
    currenciesActionMock.mockImplementation(async (body: { action: string }) =>
      body.action === 'list' ? listResponse : refusalResponse,
    );

    await renderSection();
    await openEditor();
    setCode('999');
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره' }));

    // The refusal belongs to the draft, so the dialog stays open and the
    // operator can correct it; the dossier behind it must survive.
    await screen.findByText('کد حسابداری این ارز پس از استفاده در پیش‌فاکتور قفل شده است');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.querySelector('.ch-dossier')).not.toBeNull();
    expect(document.querySelectorAll('.ch-err')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(screen.getByRole('button', { name: 'ویرایش' })).toBeTruthy();
    expect(document.querySelector('.ch-dossier')).not.toBeNull();
    expect(document.querySelectorAll('.ch-err')).toHaveLength(0);
  });

  it('still blocks the dossier when the roster itself cannot be read', async () => {
    currenciesActionMock.mockResolvedValue({
      data: { success: false, message: 'فهرست ارزها خوانده نشد' },
    });

    render(<QuotationCurrencySettingsSection alwaysOpen />);

    await waitFor(() => expect(document.querySelector('.ch-err')).not.toBeNull());
    expect(screen.queryByRole('button', { name: 'ویرایش' })).toBeNull();
  });
});
