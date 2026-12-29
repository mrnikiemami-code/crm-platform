import { RecordTableSelectionActions, RecordTableSelectionActionsContent } from '@/object-record/record-table/components/RecordTableSelectionActions';
import { useRecordTableContextOrThrow } from '@/object-record/record-table/contexts/RecordTableContext';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EngineComponentKey } from '~/generated-metadata/graphql';

const mockMountCommand = jest.fn();
const mockOpenDialog = jest.fn();
const mockRoleOptionsQuery = jest.fn();
const mockRefetchRoleOptions = jest.fn();
let mockSelectedRowIds: string[] = [];
let mockHasUserSelectedAllRows = false;
let mockIsDeletedView = false;
let mockIsSystem = false;
let mockCanUpdate = true;
let mockCanDelete = true;

jest.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => mockRoleOptionsQuery(...args),
}));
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
      id: 'company-object-id',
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
    mockRefetchRoleOptions.mockResolvedValue(undefined);
    mockRoleOptionsQuery.mockReturnValue({
      data: { recordOwnershipRoleOptionsPage: { nodes: [{ id: 'role-id', label: 'Sales' }], hasNextPage: false } },
      loading: false,
      refetch: mockRefetchRoleOptions,
    });
  });

  it('starts only a bounded authorized first page after an explicit selection', async () => {
    mockSelectedRowIds = [];
    const { rerender } = render(renderActions());

    expect(mockRoleOptionsQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        skip: true,
        variables: { objectMetadataId: 'company-object-id', first: 200, search: '' },
        fetchPolicy: 'network-only',
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    mockSelectedRowIds = ['first'];
    rerender(renderActions());
    expect(mockRoleOptionsQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        skip: false,
        variables: { objectMetadataId: 'company-object-id', first: 200, search: '' },
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Edit ownership' }));

    expect(mockRefetchRoleOptions).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('does not request ownership roles for an unauthorized table', () => {
    mockCanUpdate = false;
    render(renderActions());

    expect(mockRoleOptionsQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ skip: true }),
    );
  });

  it('opens ownership for a snapshot of the explicitly selected IDs', async () => {
    const { rerender } = render(renderActions());
    await userEvent.click(screen.getByRole('button', { name: 'Edit ownership' }));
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

  it('can omit the delete button when it is rendered separately', () => {
    render(renderActions(false));

    expect(
      screen.getByRole('button', { name: 'Edit ownership' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    'deleted view',
    'system object',
    'missing permissions',
  ])('does not offer table write actions for %s', (scenario) => {
    mockHasUserSelectedAllRows = false;
    mockIsDeletedView = scenario === 'deleted view';
    mockIsSystem = scenario === 'system object';
    mockCanUpdate = scenario !== 'missing permissions';
    mockCanDelete = scenario !== 'missing permissions';
    render(renderActions());

    expect(
      screen.queryByRole('button', { name: 'Edit ownership' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });

  it('renders the header action without a selection bar or a layout change', () => {
    const HeaderActions = () => {
      const context = useRecordTableContextOrThrow();
      return (
        <RecordTableSelectionActionsContent
          {...context}
          placement="header"
          showDeleteButton={false}
        />
      );
    };
    const content = (
      <I18nProvider i18n={i18n}>
        <HeaderActions />
      </I18nProvider>
    );
    mockSelectedRowIds = [];
    const { rerender } = render(content);
    const button = screen.getByRole('button', { name: 'Edit ownership' });
    expect(button).toBeDisabled();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();

    mockSelectedRowIds = ['first'];
    rerender(
      <I18nProvider i18n={i18n}>
        <HeaderActions />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: 'Edit ownership' })).toBe(button);
    expect(button).toBeEnabled();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it.each(['select all', 'empty selection'])(
    'keeps the action positions stable but disabled for %s',
    (scenario) => {
      mockHasUserSelectedAllRows = scenario === 'select all';
      if (scenario === 'empty selection') {
        mockSelectedRowIds = [];
      }
      render(renderActions());

      expect(
        screen.getByRole('button', { name: 'Edit ownership' }),
      ).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    },
  );
});
