// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  QuotationUnitSettingsSection,
  type QuotationUnitSettingsSectionHandle,
} from 'src/components/quotation-unit-settings-section';

const { unitsActionMock, snackbarMock } = vi.hoisted(() => ({
  unitsActionMock: vi.fn(),
  snackbarMock: vi.fn(),
}));

vi.mock('src/components/quotation-api', () => ({
  callQuotationUnitsNestAction: unitsActionMock,
}));

vi.mock('twenty-sdk/front-component', () => ({
  enqueueSnackbar: snackbarMock,
}));

type UnitFixture = {
  recordId: string;
  code: string;
  name: string;
  isActive: boolean;
  accountingCode: string;
  catalogItemCount: number;
};

const unit = (overrides: Partial<UnitFixture> = {}): UnitFixture => ({
  recordId: 'unit-1',
  code: 'UNIT_1',
  name: 'کیلوگرم',
  isActive: true,
  accountingCode: '1010',
  catalogItemCount: 4,
  ...overrides,
});

const catalog = (units: UnitFixture[]) => ({
  data: { success: true, units },
});

const renderSection = async () => {
  const ref = createRef<QuotationUnitSettingsSectionHandle>();

  render(<QuotationUnitSettingsSection ref={ref} alwaysOpen />);
  await screen.findByText('کیلوگرم');

  return ref;
};

const openRowMenu = async (name: string) => {
  const row = screen.getByText(name).closest<HTMLElement>('.ul-row');

  if (row === null) {
    throw new Error(`row for "${name}" was not rendered as a ledger row`);
  }

  fireEvent.click(within(row).getByRole('button', { name: `عملیات ${name}` }));
  await screen.findByRole('menu');
};

beforeEach(() => {
  unitsActionMock.mockReset();
  snackbarMock.mockReset();
  unitsActionMock.mockResolvedValue(catalog([unit()]));
});

afterEach(cleanup);

describe('quotation unit settings section', () => {
  it('renders units as a ledger row with accounting code and catalog usage', async () => {
    await renderSection();

    const register = document.querySelector('.ul-register');

    expect(register).not.toBeNull();
    expect(document.querySelector('.ul-root table')).toBeNull();

    const row = document.querySelector('.ul-row') as HTMLElement;

    expect(within(row).getByText('1010')).toBeTruthy();
    expect(within(row).getByText('فعال')).toBeTruthy();
    expect(within(row).getByText('در کالاها استفاده شده')).toBeTruthy();
    expect(within(row).getByText('۴')).toBeTruthy();
    // The generated record code is internal plumbing; showing it made operators
    // read a database id as a business field.
    expect(within(row).queryByText('UNIT_1')).toBeNull();
  });

  it('keeps row actions inside the three-dot menu', async () => {
    await renderSection();

    const row = document.querySelector('.ul-row') as HTMLElement;

    expect(within(row).queryByRole('button', { name: 'ویرایش' })).toBeNull();

    await openRowMenu('کیلوگرم');

    expect(screen.getByRole('menuitem', { name: 'ویرایش' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'غیرفعال' })).toBeTruthy();
  });

  // A press that unmounts the open menu leaves the host's dispatch of that press
  // unfinished, which freezes the component. Only a click may dismiss it.
  it('ignores a press on the row and dismisses the menu on click', async () => {
    await renderSection();
    await openRowMenu('کیلوگرم');

    fireEvent.pointerDown(screen.getByText('کیلوگرم'));

    expect(screen.queryByRole('menu')).toBeTruthy();

    const dismiss = document.querySelector(
      '[data-ledger-menu-dismiss="true"]',
    ) as HTMLElement;

    expect(dismiss).not.toBeNull();
    expect(dismiss.getAttribute('aria-label')).toBe('بستن منو');

    fireEvent.click(dismiss);

    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('opens a styled editor with the shared field markup and closes on Escape', async () => {
    await renderSection();
    await openRowMenu('کیلوگرم');
    fireEvent.click(screen.getByRole('menuitem', { name: 'ویرایش' }));

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByLabelText('نام واحد')).toBeTruthy();
    expect(
      within(dialog).getByLabelText('کد حسابداری (اختیاری)'),
    ).toBeTruthy();
    expect(document.querySelector('.fs-dialog-body .tax-field')).not.toBeNull();
    expect(within(dialog).getByRole('button', { name: 'ذخیره' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('saves the trimmed name and closes the dialog', async () => {
    await renderSection();
    await openRowMenu('کیلوگرم');
    fireEvent.click(screen.getByRole('menuitem', { name: 'ویرایش' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('نام واحد'), {
      target: { value: '  تن  ' },
    });
    fireEvent.change(
      within(dialog).getByLabelText('کد حسابداری (اختیاری)'),
      { target: { value: '1020' } },
    );
    unitsActionMock.mockResolvedValue(
      catalog([unit({ name: 'تن', accountingCode: '1020' })]),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیره' }));

    await waitFor(() => {
      expect(unitsActionMock).toHaveBeenCalledWith({
        action: 'save',
        recordId: 'unit-1',
        name: 'تن',
        accountingCodeText: '1020',
        isActive: true,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByText('تن')).toBeTruthy();
  });

  it('refuses to save an empty name without calling the server', async () => {
    const ref = await renderSection();

    ref.current?.openCreate();
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد' }));

    expect(within(dialog).getByRole('alert').textContent).toBe(
      'نام واحد را وارد کنید',
    );
    expect(unitsActionMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'save' }),
    );
  });

  it('deactivates the row from the menu and reloads through the shell handle', async () => {
    const ref = await renderSection();

    await openRowMenu('کیلوگرم');
    unitsActionMock.mockResolvedValue(
      catalog([unit({ isActive: false })]),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'غیرفعال' }));

    await waitFor(() => {
      expect(unitsActionMock).toHaveBeenCalledWith({
        action: 'deactivate',
        recordId: 'unit-1',
      });
    });
    expect(await screen.findByText('غیرفعال')).toBeTruthy();

    unitsActionMock.mockClear();
    ref.current?.reload();

    await waitFor(() => {
      expect(unitsActionMock).toHaveBeenCalledWith({ action: 'list' });
    });
  });
});
