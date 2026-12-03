// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MoneyAmountInput } from 'src/components/money-amount-input';
import { PersianPlainNumberInput } from 'src/components/persian-plain-number-input';
import { normalizeMoneyFigureText } from 'src/domain/money/money-input-text';

afterEach(() => {
  cleanup();
});

describe('money amount input typing', () => {
  it('maps typed characters one for one so the caret never moves', () => {
    const onValueChange = vi.fn();

    render(
      <MoneyAmountInput
        value=""
        onValueChange={onValueChange}
        aria-label="قیمت واحد"
      />,
    );

    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '1200000' },
    });

    // Same length as typed: regrouping while typing is what dropped the caret
    // inside the figure and corrupted the invoice totals.
    expect(onValueChange).toHaveBeenCalledWith('۱۲۰۰۰۰۰');
  });

  it('refuses letters and a second decimal separator without changing the figure', () => {
    const onValueChange = vi.fn();

    render(
      <MoneyAmountInput
        value="۱۲"
        onValueChange={onValueChange}
        aria-label="قیمت واحد"
      />,
    );

    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '12a3' },
    });
    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '1.2.3' },
    });

    // A refused keystroke re-renders the field from state, so the figure it reports
    // is always the one before the rejected character.
    for (const [reported] of onValueChange.mock.calls) {
      expect(reported).toBe('۱۲');
    }
  });

  it('accepts one decimal separator with at most six fraction digits', () => {
    const onValueChange = vi.fn();

    render(
      <MoneyAmountInput
        value=""
        onValueChange={onValueChange}
        aria-label="قیمت واحد"
      />,
    );

    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '1200.75' },
    });

    expect(onValueChange).toHaveBeenCalledWith('۱۲۰۰٫۷۵');
  });

  it('groups the figure and drops a trailing separator on blur', () => {
    const onValueChange = vi.fn();

    render(
      <MoneyAmountInput
        value="۱۲۰۰۰۰۰٫"
        onValueChange={onValueChange}
        aria-label="قیمت واحد"
      />,
    );

    fireEvent.blur(screen.getByLabelText('قیمت واحد'));

    expect(onValueChange).toHaveBeenCalledWith('۱٬۲۰۰٬۰۰۰');
    expect(normalizeMoneyFigureText('۱٬۲۰۰٬۰۰۰').ok).toBe(true);
  });

  it('groups a complete decimal figure on blur without losing the fraction', () => {
    const onValueChange = vi.fn();

    render(
      <MoneyAmountInput
        value="۱۲۰۰٫۵"
        onValueChange={onValueChange}
        aria-label="قیمت واحد"
      />,
    );

    fireEvent.blur(screen.getByLabelText('قیمت واحد'));

    expect(onValueChange).toHaveBeenCalledWith('۱٬۲۰۰٫۵');
  });
});

describe('quantity input typing', () => {
  it('accepts a decimal and refuses letters', () => {
    const onValueChange = vi.fn();

    render(
      <PersianPlainNumberInput
        value=""
        onValueChange={onValueChange}
        aria-label="تعداد"
      />,
    );

    fireEvent.change(screen.getByLabelText('تعداد'), {
      target: { value: '1.5' },
    });
    fireEvent.change(screen.getByLabelText('تعداد'), {
      target: { value: '1.5abc' },
    });

    expect(onValueChange.mock.calls.flat()).toContain('۱٫۵');
    for (const [reported] of onValueChange.mock.calls) {
      expect(reported).not.toMatch(/[a-zA-Z]/);
    }
  });

  it('drops a bare trailing separator on blur', () => {
    const onValueChange = vi.fn();

    render(
      <PersianPlainNumberInput
        value="۱٫"
        onValueChange={onValueChange}
        aria-label="تعداد"
      />,
    );

    fireEvent.blur(screen.getByLabelText('تعداد'));

    expect(onValueChange).toHaveBeenCalledWith('۱');
  });
});
