import { useEffect, useRef } from 'react';

import { SEARCH_CUSTOMERS_ROUTE, callAppRoute } from 'src/components/quotation-api';
import {
  SearchableCombobox,
  type ComboboxLoader,
  type ComboboxOption,
} from 'src/components/shared/searchable-combobox';

// The customer of a quotation is a real CRM record, so the form asks the server
// for real records. Nothing here invents an id or a name: the operator picks a
// row, and the id it carries is the id the save posts.

export type CustomerSelection = {
  id: string;
  label: string;
};

type CustomerPickerProps = {
  customerType: 'PERSON' | 'COMPANY';
  selected: CustomerSelection | null;
  onSelect: (selection: CustomerSelection) => void;
  disabled?: boolean;
  // Visible label for the field (حقیقی / حقوقی). Defaults keep older callers working.
  fieldLabel?: string;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readOptions = (payload: Record<string, unknown>): ComboboxOption[] =>
  Array.isArray(payload.rows)
    ? payload.rows.flatMap((row) => {
        const record = asRecord(row);
        const id = typeof record?.id === 'string' ? record.id : '';
        const label = typeof record?.label === 'string' ? record.label : '';
        const detail =
          typeof record?.detail === 'string' && record.detail.trim() !== ''
            ? record.detail
            : undefined;
        return id === '' || label === '' ? [] : [{ id, label, ...(detail ? { detail } : {}) }];
      })
    : [];

// The shared combobox pages by offset and opens as a host overlay, so the form never
// grows when the list opens. The server pages by cursor; offsets are mapped here.
export const CustomerPicker = ({
  customerType,
  selected,
  onSelect,
  disabled = false,
  fieldLabel,
}: CustomerPickerProps) => {
  const cursorsByOffset = useRef(new Map<string, string>());

  useEffect(() => {
    cursorsByOffset.current.clear();
  }, [customerType]);

  const noun =
    fieldLabel ??
    (customerType === 'PERSON' ? 'شخص حقیقی' : 'شخص حقوقی / شرکت');

  const loadPage: ComboboxLoader = async (search, offset) => {
    const cursorKey = (pageOffset: number) => `${search}\u0000${pageOffset}`;
    const afterCursor =
      offset === 0 ? null : (cursorsByOffset.current.get(cursorKey(offset)) ?? null);

    if (offset > 0 && afterCursor === null) {
      return { options: [], nextOffset: null };
    }

    const response = await callAppRoute(SEARCH_CUSTOMERS_ROUTE, {
      customerType,
      search,
      afterCursor,
    });

    if (!response.ok || response.data.success === false) {
      throw new Error(
        typeof response.data.message === 'string'
          ? response.data.message
          : 'بارگذاری فهرست مشتریان انجام نشد',
      );
    }

    const options = readOptions(response.data);
    const endCursor =
      typeof response.data.endCursor === 'string' && response.data.endCursor.trim() !== ''
        ? response.data.endCursor
        : null;
    const nextOffset =
      response.data.hasNextPage === true && endCursor !== null && options.length > 0
        ? offset + options.length
        : null;

    if (nextOffset !== null && endCursor !== null) {
      cursorsByOffset.current.set(cursorKey(nextOffset), endCursor);
    }

    return { options, nextOffset };
  };

  return (
    <div className="qd-customer-picker" style={{ minWidth: 0 }}>
      <SearchableCombobox
        key={customerType}
        label={`مشتری ${noun}`}
        value={selected?.id ?? ''}
        selectedLabel={selected?.label}
        placeholder={`انتخاب مشتری ${noun}…`}
        disabled={disabled}
        loadPage={loadPage}
        onChange={(option) => onSelect({ id: option.id, label: option.label })}
      />
    </div>
  );
};
