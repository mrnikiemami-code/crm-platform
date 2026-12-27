import { renderHook } from '@testing-library/react';
import { type ReactNode } from 'react';

import {
  InvalidNumberFieldsContext,
  useReportInvalidNumber,
} from '@/object-record/record-field/ui/form-types/contexts/InvalidNumberFieldsContext';

it('keeps the role blocked until every invalid input is corrected or removed', () => {
  const invalidFields = new Set<string>();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <InvalidNumberFieldsContext.Provider value={invalidFields}>
      {children}
    </InvalidNumberFieldsContext.Provider>
  );
  const first = renderHook(
    (invalid: boolean) => useReportInvalidNumber('one', invalid),
    { wrapper, initialProps: false },
  );
  const second = renderHook(() => useReportInvalidNumber('two', true), {
    wrapper,
  });

  expect([...invalidFields]).toEqual(['two']);
  first.rerender(true);
  expect(invalidFields.size).toBe(2);
  first.rerender(false);
  expect([...invalidFields]).toEqual(['two']);
  second.unmount();
  expect(invalidFields.size).toBe(0);
  first.unmount();
});

it('has no registration requirement outside the permissions form', () => {
  const field = renderHook(() => useReportInvalidNumber('other', true));

  field.unmount();
});
