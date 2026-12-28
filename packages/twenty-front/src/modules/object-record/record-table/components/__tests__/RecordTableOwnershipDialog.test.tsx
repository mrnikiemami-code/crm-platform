import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { RecordTableOwnershipDialog } from '@/object-record/record-table/components/RecordTableOwnershipDialog';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';

const mockUpdateManyRecords = jest.fn();
let mockMaximumAffectedRecords = 100;

jest.mock('@apollo/client/react', () => ({
  useQuery: () => ({
    data: {
      recordOwnershipRoleOptions: [{ id: 'role-id', label: 'Sales' }],
    },
  }),
}));
jest.mock('@/object-record/hooks/useUpdateManyRecords', () => ({
  useUpdateManyRecords: () => ({ updateManyRecords: mockUpdateManyRecords }),
}));
jest.mock('@/object-record/record-table/contexts/RecordTableContext', () => ({
  useRecordTableContextOrThrow: () => ({ recordTableId: 'table-id' }),
}));
jest.mock(
  '@/object-record/record-table/hooks/internal/useResetTableRowSelection',
  () => ({
    useResetTableRowSelection: () => ({ resetTableRowSelection: jest.fn() }),
  }),
);
jest.mock('@/object-record/select/hooks/useRecordsForSelect', () => ({
  useRecordsForSelect: () => ({
    selectedRecords: [],
    recordsToSelect: [{ id: 'member-id', name: 'Example Member' }],
  }),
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
  Dialog: { Popup: 'section', Title: 'h2', Description: 'p' },
}));

const renderDialog = () => {
  const onClose = jest.fn();
  render(
    <I18nProvider i18n={i18n}>
      <RecordTableOwnershipDialog
        dialogId="ownership-dialog-id"
        objectMetadataItem={
          {
            id: 'object-id',
            nameSingular: 'company',
          } as EnrichedObjectMetadataItem
        }
        recordIds={['first-record', 'second-record']}
        roleField={
          { name: 'responsibleRoleId', isNullable: true } as FieldMetadataItem
        }
        memberField={
          { name: 'accountOwner', isNullable: true } as FieldMetadataItem
        }
        onClose={onClose}
      />
    </I18nProvider>,
  );
  return { onClose };
};

describe('RecordTableOwnershipDialog', () => {
  beforeEach(() => {
    mockUpdateManyRecords
      .mockReset()
      .mockResolvedValue([{ id: 'first-record' }, { id: 'second-record' }]);
    mockMaximumAffectedRecords = 100;
  });

  it('sends the selected IDs and role in one request without changing the member', async () => {
    const { onClose } = renderDialog();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Responsible role' }),
      'Sales',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(mockUpdateManyRecords).toHaveBeenCalledTimes(1);
    expect(mockUpdateManyRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        recordIdsToUpdate: ['first-record', 'second-record'],
        updateOneRecordInput: { responsibleRoleId: 'role-id' },
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('can clear the role and change the existing member relation together', async () => {
    renderDialog();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Responsible role' }),
      'Clear role',
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Responsible member' }),
      'Example Member',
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

  it('does not submit a selection above the native mutation limit', async () => {
    mockMaximumAffectedRecords = 1;
    renderDialog();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Responsible role' }),
      'Sales',
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Select at most 1 record',
    );
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mockUpdateManyRecords).not.toHaveBeenCalled();
  });
});
