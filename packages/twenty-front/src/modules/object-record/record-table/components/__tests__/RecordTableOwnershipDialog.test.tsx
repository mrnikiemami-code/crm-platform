import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { RecordTableOwnershipDialog } from '@/object-record/record-table/components/RecordTableOwnershipDialog';
import { type RecordOwnershipRoleOptionsState } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';

const mockUpdateManyRecords = jest.fn();
const mockRefetchAggregateQueries = jest.fn();
const mockEnqueueToast = jest.fn();
const mockUseRecordsForSelect = jest.fn();
const mockFindOneRecord = jest.fn();
const mockExactRoleQuery = jest.fn();

jest.mock('@/object-record/hooks/useFindOneRecord', () => ({
  useFindOneRecord: (...args: unknown[]) => mockFindOneRecord(...args),
}));
jest.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => mockExactRoleQuery(...args),
}));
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
    emptyOption,
    pinnedOption,
    value,
  }: {
    label: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
    remoteSearch?: { onOpenChange: (open: boolean) => void; loading: boolean };
    disabled?: boolean;
    emptyOption?: { value: string; label: string };
    pinnedOption?: { value: string; label: string };
    value?: string;
  }) => {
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
          {(pinnedOption?.value === value ? pinnedOption : undefined)?.label ??
            options.find((option) => option.value === value)?.label ??
            emptyOption?.label ??
            label}
        </button>
        {open && remoteSearch?.loading && <span role="status">Loading…</span>}
        {open &&
          [...(pinnedOption ? [pinnedOption] : []), ...options].map(
            (option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  remoteSearch?.onOpenChange(false);
                }}
              >
                {option.label}
              </button>
            ),
          )}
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

const createRoleOptions = (
  options: RecordOwnershipRoleOptionsState['options'],
  loading = false,
): RecordOwnershipRoleOptionsState => ({
  options,
  firstPageOptions: options,
  remoteSearch: {
    loading,
    hasError: false,
    hasMore: false,
    onOpenChange: jest.fn(),
    onSearchChange: jest.fn(),
    onLoadMore: jest.fn(),
    onRetry: jest.fn(),
  },
});

const renderDialog = (
  initialRoleOptions = createRoleOptions([{ id: 'role-id', label: 'Sales' }]),
  recordIds = ['first-record', 'second-record'],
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
        recordIds={recordIds}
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
    mockFindOneRecord.mockReset().mockReturnValue({ loading: false });
    mockExactRoleQuery.mockReset().mockReturnValue({ loading: false });
  });

  it('opens the role picker immediately and displays roles as the preload completes', async () => {
    const { updateRoleOptions } = renderDialog(
      createRoleOptions(undefined, true),
    );

    const combo = screen.getByRole('combobox', { name: 'Responsible role' });
    expect(combo).toBeEnabled();
    await userEvent.click(combo);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(
      screen.queryByRole('option', { name: 'Clear role' }),
    ).not.toBeInTheDocument();

    updateRoleOptions(createRoleOptions([{ id: 'role-id', label: 'Sales' }]));

    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(mockUpdateManyRecords).toHaveBeenCalledTimes(1);
  });

  it('keeps the warm role options selectable during a background refresh', async () => {
    renderDialog(createRoleOptions([{ id: 'role-id', label: 'Sales' }], true));
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    await userEvent.click(screen.getByRole('option', { name: 'Sales' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('shows current ownership for one record, including both selections outside the loaded page', async () => {
    mockFindOneRecord.mockReturnValue({
      loading: false,
      record: {
        id: 'first-record',
        responsibleRoleId: 'current-role',
        accountOwnerId: 'current-member',
        accountOwner: {
          id: 'current-member',
          name: { firstName: 'Current', lastName: 'Member' },
        },
      },
    });
    mockExactRoleQuery.mockReturnValue({
      loading: false,
      data: {
        recordOwnershipRoleOption: {
          id: 'current-role',
          label: 'Current role',
        },
      },
    });
    mockUpdateManyRecords.mockResolvedValueOnce([{ id: 'first-record' }]);
    renderDialog(undefined, ['first-record']);

    expect(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    ).toHaveTextContent('Current role');
    expect(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    ).toHaveTextContent('Current Member');
    expect(mockExactRoleQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        skip: false,
        variables: { objectMetadataId: 'object-id', roleId: 'current-role' },
      }),
    );
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mockFindOneRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        objectNameSingular: 'company',
        objectRecordId: 'first-record',
        fetchPolicy: 'network-only',
      }),
    );

    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    );
    expect(
      screen.getByRole('option', { name: 'Current role' }),
    ).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('option', { name: 'Current role' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    );
    expect(
      screen.getByRole('option', { name: 'Current Member' }),
    ).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(
      screen.getByRole('option', { name: 'Example Member' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(mockUpdateManyRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        recordIdsToUpdate: ['first-record'],
        updateOneRecordInput: { accountOwnerId: 'member-id' },
      }),
    );
  });

  it('looks up the stored member by exact ID when the relation label is absent', async () => {
    mockFindOneRecord.mockImplementation(({ objectNameSingular, skip }) =>
      skip
        ? { loading: false }
        : objectNameSingular === 'workspaceMember'
          ? {
              loading: false,
              record: {
                id: 'assigned-member',
                name: { firstName: 'Assigned', lastName: 'Person' },
              },
            }
          : {
              loading: false,
              record: {
                id: 'first-record',
                responsibleRoleId: 'role-id',
                accountOwnerId: 'assigned-member',
                accountOwner: null,
              },
            },
    );

    renderDialog(undefined, ['first-record']);

    expect(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    ).toHaveTextContent('Sales');
    expect(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    ).toHaveTextContent('Assigned Person');
    expect(mockFindOneRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        objectNameSingular: 'workspaceMember',
        objectRecordId: 'assigned-member',
        skip: false,
        fetchPolicy: 'network-only',
      }),
    );
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    );
    expect(
      screen.getByRole('option', { name: 'Assigned Person' }),
    ).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(
      screen.getByRole('option', { name: 'Assigned Person' }),
    );
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mockUpdateManyRecords).not.toHaveBeenCalled();
  });

  it('does not auto-assign the only available role or member to an unassigned record', async () => {
    mockFindOneRecord.mockReturnValue({
      loading: false,
      record: {
        id: 'first-record',
        responsibleRoleId: null,
        accountOwnerId: null,
        accountOwner: null,
      },
    });

    renderDialog(undefined, ['first-record']);

    expect(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    ).toHaveTextContent('Leave unchanged');
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    );
    expect(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    ).toHaveTextContent('Leave unchanged');
    expect(
      screen.getByRole('option', { name: 'Example Member' }),
    ).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mockUpdateManyRecords).not.toHaveBeenCalled();
  });

  it('waits for the fresh record before showing or changing saved ownership', async () => {
    mockFindOneRecord.mockReturnValue({
      loading: true,
      record: {
        id: 'first-record',
        responsibleRoleId: 'stale-role',
        accountOwnerId: 'stale-member',
      },
    });
    const { updateRoleOptions } = renderDialog(undefined, ['first-record']);

    expect(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    ).toHaveTextContent('Loading');
    expect(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    ).toHaveTextContent('Loading');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    mockFindOneRecord.mockReturnValue({
      loading: false,
      record: {
        id: 'first-record',
        responsibleRoleId: 'role-id',
        accountOwnerId: 'new-member',
        accountOwner: {
          id: 'new-member',
          name: { firstName: 'New', lastName: 'Member' },
        },
      },
    });
    updateRoleOptions(createRoleOptions([{ id: 'role-id', label: 'Sales' }]));

    expect(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    ).toHaveTextContent('Sales');
    expect(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    ).toHaveTextContent('New Member');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('leaves both fields unchanged for multiple records', async () => {
    mockFindOneRecord.mockReturnValue({
      loading: false,
      record: {
        id: 'first-record',
        responsibleRoleId: 'role-id',
        accountOwnerId: 'member-id',
      },
    });
    renderDialog();

    expect(
      screen.getByRole('combobox', { name: 'Responsible role' }),
    ).toHaveTextContent('Leave unchanged');
    expect(
      screen.getByRole('combobox', { name: 'Responsible member' }),
    ).toHaveTextContent('Leave unchanged');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mockUpdateManyRecords).not.toHaveBeenCalled();
  });

  it('closes without saving when ownership is unchanged', async () => {
    mockFindOneRecord.mockReturnValue({
      loading: false,
      record: {
        id: 'first-record',
        responsibleRoleId: 'role-id',
        accountOwnerId: 'member-id',
        accountOwner: { id: 'member-id', name: 'Example Member' },
      },
    });
    const { onClose } = renderDialog(undefined, ['first-record']);

    const saveButton = screen.getByRole('button', { name: 'Save changes' });
    expect(saveButton).toBeDisabled();
    await userEvent.click(saveButton);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockUpdateManyRecords).not.toHaveBeenCalled();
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
    await userEvent.click(
      screen.getByRole('option', { name: 'Example Member' }),
    );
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
    mockRefetchAggregateQueries.mockRejectedValueOnce(
      new Error('Refresh failed'),
    );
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
