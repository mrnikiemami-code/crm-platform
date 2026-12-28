import { RecordTableSelectionActions } from '@/object-record/record-table/components/RecordTableSelectionActions';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EngineComponentKey } from '~/generated-metadata/graphql';

const mockMountCommand = jest.fn();
const mockOpenDialog = jest.fn();
let mockSelectedRowIds: string[] = [];
let mockHasUserSelectedAllRows = false;
let mockIsDeletedView = false;
let mockIsSystem = false;
let mockCanUpdate = true;
let mockCanDelete = true;

jest.mock('@/command-menu-item/engine-command/hooks/useMountCommand', () => ({
  useMountCommand: () => mockMountCommand,
}));
jest.mock(
  '@/object-record/record-table/components/RecordTableOwnershipDialog',
  () => ({
    RecordTableOwnershipDialog: ({ recordIds }: { recordIds: string[] }) => (
      <div role="dialog" aria-label="Edit ownership">
        {recordIds.join(', ')}
      </div>
    ),
  }),
);
jest.mock('@/object-record/record-table/contexts/RecordTableContext', () => ({
  useRecordTableContextOrThrow: () => ({
    recordTableId: 'table-id',
    objectMetadataItem: {
      nameSingular: 'company',
      isActive: true,
      isSystem: mockIsSystem,
      isUIEditable: true,
      isRemote: false,
      fields: [
        {
          id: 'role-field',
          name: 'responsibleRoleId',
          type: 'UUID',
          isSystem: true,
          isActive: true,
        },
        {
          id: 'member-field',
          name: 'accountOwner',
          type: 'RELATION',
          isUIEditable: true,
          isActive: true,
          relation: {
            type: 'MANY_TO_ONE',
            targetObjectMetadata: { nameSingular: 'workspaceMember' },
          },
        },
      ],
    },
    objectPermissions: {
      canReadObjectRecords: true,
      canUpdateObjectRecords: mockCanUpdate,
      canSoftDeleteObjectRecords: mockCanDelete,
      restrictedFields: {},
    },
  }),
}));
jest.mock('@/ui/layout/dialog/hooks/useDialog', () => ({
  useDialog: () => ({ openDialog: mockOpenDialog }),
}));
jest.mock(
  '@/ui/utilities/state/component-state/hooks/useAvailableComponentInstanceIdOrThrow',
  () => ({
    useAvailableComponentInstanceIdOrThrow: () => 'table-context-id',
  }),
);
jest.mock(
  '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorValue',
  () => ({
    useAtomComponentSelectorValue: (selector: { key: string }) =>
      selector.key === 'selectedRowIdsComponentSelector'
        ? mockSelectedRowIds
        : mockIsDeletedView,
  }),
);
jest.mock(
  '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue',
  () => ({
    useAtomComponentStateValue: () => mockHasUserSelectedAllRows,
  }),
);
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: (state: { key: string }) =>
    state.key === 'headlessCommandContextApisState' ? new Map() : false,
}));

const renderActions = (showDeleteButton = true) => (
  <I18nProvider i18n={i18n}>
    <RecordTableSelectionActions showDeleteButton={showDeleteButton} />
  </I18nProvider>
);

describe('RecordTableSelectionActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedRowIds = ['first', 'second'];
    mockHasUserSelectedAllRows = false;
    mockIsDeletedView = false;
    mockIsSystem = false;
    mockCanUpdate = true;
    mockCanDelete = true;
  });

  it('opens ownership for a snapshot of the explicitly selected IDs', async () => {
    const { rerender } = render(renderActions());
    await userEvent.click(screen.getByRole('button', { name: 'Access' }));
    mockSelectedRowIds = ['another'];
    rerender(renderActions());

    expect(
      screen.getByRole('dialog', { name: 'Edit ownership' }),
    ).toHaveTextContent('first, second');
  });

  it('launches system Delete with only the explicit table selection', async () => {
    render(renderActions());
    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    expect(deleteButton).toHaveAttribute('data-color', 'danger');
    await userEvent.click(deleteButton);

    expect(mockMountCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        engineComponentKey: EngineComponentKey.DELETE_RECORDS,
        explicitTableSelection: {
          recordIndexId: 'table-id',
          recordIds: ['first', 'second'],
        },
      }),
    );
  });

  it('does not duplicate the delete button when the index header owns it', () => {
    render(renderActions(false));

    expect(
      screen.getByRole('button', { name: 'Access' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    'select all',
    'deleted view',
    'system object',
    'missing permissions',
    'empty selection',
  ])('does not offer table write actions for %s', (scenario) => {
    mockHasUserSelectedAllRows = scenario === 'select all';
    mockIsDeletedView = scenario === 'deleted view';
    mockIsSystem = scenario === 'system object';
    mockCanUpdate = scenario !== 'missing permissions';
    mockCanDelete = scenario !== 'missing permissions';
    if (scenario === 'empty selection') {
      mockSelectedRowIds = [];
    }
    render(renderActions());

    expect(
      screen.queryByRole('button', { name: 'Access' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });
});
