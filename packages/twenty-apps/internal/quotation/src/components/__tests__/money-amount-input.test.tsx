// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { MoneyAmountInput } from 'src/components/money-amount-input';
import { PersianPlainNumberInput } from 'src/components/persian-plain-number-input';

afterEach(cleanup);

const localized = (text: string) => text.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]).replace(/\./g, '٫');

const Field = ({ initial = '', plain = false }: { initial?: string; plain?: boolean }) => {
  const [value, setValue] = useState(initial);
  const Input = plain ? PersianPlainNumberInput : MoneyAmountInput;
  return <Input value={value} onValueChange={setValue} aria-label="figure" />;
};

describe('exact decimal input', () => {
  it('localizes rapid digits during editing and groups only on blur', () => {
    render(<Field />);
    const input = screen.getByLabelText('figure') as HTMLInputElement;
    for (const value of ['1', '12', '123', '1234567', '12345678']) {
      fireEvent.change(input, { target: { value } });
      expect(input.value).toBe(localized(value));
    }
    fireEvent.blur(input);
    expect(input.value).toBe('۱۲٬۳۴۵٬۶۷۸');
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });

  it.each(['-1000', '1e3', '12.3.4', '1.1234567', '1,00', '1 00', '12a3'])(
    'does not silently change malformed pasted or typed text %s',
    (value) => {
      render(<Field />);
      const input = screen.getByLabelText('figure') as HTMLInputElement;
      fireEvent.change(input, { target: { value } });
      expect(input.value).toBe(localized(value));
      expect(input.getAttribute('aria-invalid')).toBe('true');
      fireEvent.blur(input);
      expect(input.value).toBe(localized(value));
    },
  );

  it('keeps incomplete decimal visible until corrected', () => {
    render(<Field initial="۱٫" />);
    const input = screen.getByLabelText('figure') as HTMLInputElement;
    fireEvent.blur(input);
    expect(input.value).toBe('۱٫');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(input, { target: { value: '۱٫۵' } });
    fireEvent.blur(input);
    expect(input.value).toBe('۱٫۵');
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });

  it('accepts fractional quantity without grouping and refuses malformed grouping', () => {
    render(<Field plain />);
    const input = screen.getByLabelText('figure') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1.5' } });
    fireEvent.blur(input);
    expect(input.value).toBe('۱٫۵');
    fireEvent.change(input, { target: { value: '1,2' } });
    fireEvent.blur(input);
    expect(input.value).toBe('۱,۲');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });
});
