// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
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

  it('drops a rejected character without losing the digits typed around it', () => {
    const onValueChange = vi.fn();

    render(
      <MoneyAmountInput
        value="۱۲"
        onValueChange={onValueChange}
        aria-label="قیمت واحد"
      />,
    );

    // The host inserts the letter no matter what we refuse, so the contract is the
    // reported figure: junk leaves, every digit stays — including the one typed right
    // after the letter, which a per-keystroke correction used to swallow.
    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '۱۲a' },
    });
    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '۱۲a۳' },
    });
    fireEvent.change(screen.getByLabelText('قیمت واحد'), {
      target: { value: '۱۲۳٫۴٫۵' },
    });

    const reported = onValueChange.mock.calls.map(([next]) => next);

    // '۱۲a' cleans back to the figure the field already held, so nothing is reported;
    // a second separator is dropped while its digits stay.
    expect(reported).toEqual(['۱۲۳', '۱۲۳٫۴۵']);
    for (const next of reported) {
      expect(next).not.toMatch(/[a-zA-Z]/);
    }

    expect(reported.at(-1)).toContain('۵');
  });

  it('shows the rejected character for one settle window, then the clean figure', () => {
    vi.useFakeTimers();

    try {
      const onValueChange = vi.fn();

      render(
        <MoneyAmountInput
          value="۱۲"
          onValueChange={onValueChange}
          aria-label="قیمت واحد"
        />,
      );

      const input = screen.getByLabelText('قیمت واحد') as HTMLInputElement;

      fireEvent.change(input, { target: { value: '۱۲۳a' } });

      // Holding the raw text is what keeps the host from rewriting the field in the
      // middle of a burst; the figure the parent sees is already clean.
      expect(input.value).toBe('۱۲۳a');
      expect(onValueChange).toHaveBeenCalledWith('۱۲۳');

      act(() => {
        vi.advanceTimersByTime(250);
      });

      // Back to the figure the parent holds, with no rejected character left on screen.
      expect(input.value).toBe('۱۲');
    } finally {
      vi.useRealTimers();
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

