import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { RecordTableOwnershipDialog } from '@/object-record/record-table/components/RecordTableOwnershipDialog';
import { type RecordOwnershipRoleOptionsState } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';

const mockUpdateManyRecords = jest.fn();
const mockRefetchAggregateQueries = jest.fn();
const mockEnqueueToast = jest.fn();
const mockUseRecordsForSelect = jest.fn();
let mockMaximumAffectedRecords = 100;

jest.mock('@/object-record/hooks/useRefetchAggregateQueries', () => ({
  useRefetchAggregateQueries: () => ({
    refetchAggregateQueries: mockRefetchAggregateQueries,
  }),
}));
jest.mock('twenty-ui/primitives/feedback', () => ({
  useEnqueueToast: () => ({ enqueueToast: mockEnqueueToast }),
}));
jest.mock('@/object-record/hooks/useUpdateManyRecords', () => ({
  useUpdateManyRecords: () => ({ updateManyRecords: mockUpdateManyRecords }),
}));
jest.mock(
  '@/object-record/record-table/hooks/internal/useResetTableRowSelection',
  () => ({
    useResetTableRowSelection: () => ({ resetTableRowSelection: jest.fn() }),
  }),
);
jest.mock('@/object-record/select/hooks/useRecordsForSelect', () => ({
  useRecordsForSelect: (args: { skip?: boolean }) => {
    mockUseRecordsForSelect(args);
    return {
      selectedRecords: [],
      recordsToSelect: args.skip
        ? []
        : [{ id: 'member-id', name: 'Example Member' }],
      loading: false,
      hasNextPage: false,
    };
  },
}));
// Keep this suite focused on the bulk mutation. The native Select itself is
// exercised in its own suite with the real dropdown and scrolling behavior.
jest.mock('@/ui/input/components/Select', () => ({
  Select: ({
    label,
    options,
    onChange,
    remoteSearch,
    disabled,
    optionsStatus,
  }: {
    label: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
    remoteSearch?: { onOpenChange: (open: boolean) => void };
    disabled?: boolean;
    optionsStatus?: { loading: boolean };
  }) => {
    const { useState } = jest.requireActual<typeof import('react')>('react');
    const [open, setOpen] = useState(false);
    return (
      <>
        <button
          type="button"
          role="combobox"
          aria-label={label}
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            remoteSearch?.onOpenChange(true);
          }}
        >
          {label}
        </button>
        {open && optionsStatus?.loading && (
          <span role="status">Loading…</span>
        )}
        {open &&
          options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                remoteSearch?.onOpenChange(false);
              }}
            >
              {option.label}
            </button>
          ))}
      </>
    );
  },
}));
jest.mock('@/ui/layout/dialog/components/DialogInstance', () => ({
  DialogInstance: ({ children }: { children: () => ReactNode }) => children(),
}));
jest.mock('@/ui/layout/dialog/hooks/useDialog', () => ({
  useDialog: () => ({ closeDialog: jest.fn() }),
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: () => ({
    mutationMaximumAffectedRecords: mockMaximumAffectedRecords,
  }),
}));
jest.mock('twenty-ui/primitives/surfaces', () => ({
  Dialog: {
    Popup: 'section',
    Header: 'header',
    Body: 'div',
    Footer: 'footer',
    Title: 'h2',
    Description: 'p',
  },
}));

const renderDialog = (
  initialRoleOptions: RecordOwnershipRoleOptionsState = {
    options: [{ id: 'role-id', label: 'Sales' }],
    loading: false,
    hasError: false,
    retry: jest.fn(),
  },
) => {
  const onClose = jest.fn();
  const contents = (roleOptions: RecordOwnershipRoleOptionsState) => (
    <I18nProvider i18n={i18n}>
      <RecordTableOwnershipDialog
        dialogId="ownership-dialog-id"
        recordTableId="table-id"
        objectMetadataItem={
          {
            id: 'object-id',
            nameSingular: 'company',
            namePlural: 'companies',
          } as EnrichedObjectMetadataItem
        }
        recordIds={['first-record', 'second-record']}
        roleOptions={roleOptions}
        roleField={
          { name: 'responsibleRoleId', isNullable: true } as FieldMetadataItem
        }
        memberField={
          { name: 'accountOwner', isNullable: true } as FieldMetadataItem
        }
        onClose={onClose}
      />
    </I18nProvider>
  );
  const { rerender } = render(contents(initialRoleOptions));

  return {
    onClose,
    updateRoleOptions: (roleOptions: RecordOwnershipRoleOptionsState) =>
      rerender(contents(roleOptions)),
  };
};

describe('RecordTableOwnershipDialog', () => {
  beforeEach(() => {
    mockUpdateManyRecords
      .mockReset()
      .mockResolvedValue([{ id: 'first-record' }, { id: 'second-record' }]);
    mockMaximumAffectedRecords = 100;
    mockRefetchAggregateQueries.mockReset().mockResolvedValue(undefined);
    mockEnqueueToast.mockClear();
    mockUseRecordsForSelect.mockClear();
  });

  it('opens the role picker immediately and displays roles as the preload completes', async () => {
    const retry = jest.fn();
    const { updateRoleOptions } = renderDialog({
      options: undefined,
      loading: true,
      hasError: false,
      retry,
    });

    const combo = screen.getByRole('combobox', { name: 'Responsible role' });
    expect(combo).toBeEnabled();
    await userEvent.click(combo);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(
      screen.queryByRole('option', { name: 'Clear role' }),
    ).not.toBeInTheDocument();

    updateRoleOptions({
      options: [{ id: 'role-id', label: 'Sales' }],
      loading: false,
      hasError: false,
      retry,
    });

    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(mockUpdateManyRecords).toHaveBeenCalledTimes(1);
  });

  it('keeps the warm role options selectable during a background refresh', async () => {
    renderDialog({
      options: [{ id: 'role-id', label: 'Sales' }],
      loading: true,
      hasError: false,
      retry: jest.fn(),
    });
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('sends the selected IDs and role in one request without changing the member', async () => {
    const { onClose } = renderDialog();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(mockUpdateManyRecords).toHaveBeenCalledTimes(1);
    expect(mockUpdateManyRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        recordIdsToUpdate: ['first-record', 'second-record'],
        skipRefetchAggregateQueries: true,
        updateOneRecordInput: { responsibleRoleId: 'role-id' },
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('can clear the role and change the existing member relation together', async () => {
    renderDialog();
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Clear role' }));
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Example Member' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(mockUpdateManyRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        updateOneRecordInput: {
          responsibleRoleId: null,
          accountOwnerId: 'member-id',
        },
      }),
    );
  });

  it('does not turn a failed count refresh into a failed ownership save', async () => {
    mockRefetchAggregateQueries.mockRejectedValueOnce(new Error('Refresh failed'));
    const { onClose } = renderDialog();

    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockEnqueueToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'warning' }),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not close or refresh when the selected records were not updated', async () => {
    mockUpdateManyRecords.mockResolvedValueOnce([
      { id: 'first-record' },
      { id: 'other-record' },
    ]);
    const { onClose } = renderDialog();

    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onClose).not.toHaveBeenCalled();
    expect(mockRefetchAggregateQueries).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Some selected records could not be updated.',
    );
  });

  it('requests a bounded member page only when its picker is opened', async () => {
    renderDialog();
    expect(mockUseRecordsForSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 200, skip: true }),
    );

    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    );

    expect(mockUseRecordsForSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 200, skip: false }),
    );
  });

  it('does not submit a selection above the native mutation limit', async () => {
    mockMaximumAffectedRecords = 1;
    renderDialog();
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Select at most 1 record',
    );
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mockUpdateManyRecords).not.toHaveBeenCalled();
  });
});
