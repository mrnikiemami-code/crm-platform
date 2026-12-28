import {
  CommandMenuContext,
  type CommandMenuContextType,
} from '@/command-menu-item/contexts/CommandMenuContext';
import { RecordIndexTableDeleteButton } from '@/object-record/record-index/components/RecordIndexTableDeleteButton';
import { ViewType } from '@/views/types/ViewType';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EngineComponentKey } from '~/generated-metadata/graphql';

const mockMountCommand = jest.fn();
let mockSelectedRowIds: string[] = [];
let mockViewType = ViewType.TABLE;
let mockCanDelete = true;
let mockCanRead = true;
let mockIsSystem = false;
let mockIsDeletedView = false;
let mockSelectAll = false;
let mockHasNonReadableFields = false;
let mockNativeDeleteAvailable = true;
let mockLayoutCustomization = false;

jest.mock('@/command-menu-item/engine-command/hooks/useMountCommand', () => ({
  useMountCommand: () => mockMountCommand,
}));
jest.mock('@/object-record/record-index/contexts/RecordIndexContext', () => ({
  useRecordIndexContextOrThrow: () => ({
    recordIndexId: 'table-id',
    objectMetadataItem: {
      id: 'object-id',
      nameSingular: 'company',
      isActive: true,
      isSystem: mockIsSystem,
      isRemote: false,
      isUIEditable: true,
    },
  }),
}));
jest.mock('@/object-record/hooks/useObjectPermissionsForObject', () => ({
  useObjectPermissionsForObject: () => ({
    canReadObjectRecords: mockCanRead,
    canSoftDeleteObjectRecords: mockCanDelete,
  }),
}));
jest.mock(
  '@/object-record/record-index/hooks/useHasCurrentViewNonReadableFields',
  () => ({
    useHasCurrentViewNonReadableFields: () => ({
      hasCurrentViewNonReadableFields: mockHasNonReadableFields,
    }),
  }),
);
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
    useAtomComponentStateValue: (state: { key: string }) =>
      state.key === 'recordIndexViewTypeState' ? mockViewType : mockSelectAll,
  }),
);
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: (state: { key: string }) =>
    state.key === 'headlessCommandContextApisState'
      ? new Map()
      : mockLayoutCustomization,
}));

const renderHeader = () =>
  render(
    <I18nProvider i18n={i18n}>
      <CommandMenuContext.Provider
        value={
          {
            commandMenuItems: mockNativeDeleteAvailable
              ? [{ engineComponentKey: EngineComponentKey.DELETE_RECORDS }]
              : [],
            commandMenuContextApi: {
              objectMetadataItem: { id: 'object-id' },
              isSelectAll: mockSelectAll,
            },
            isInPreviewMode: false,
          } as unknown as CommandMenuContextType
        }
      >
        <RecordIndexTableDeleteButton />
      </CommandMenuContext.Provider>
    </I18nProvider>,
  );

describe('RecordIndexTableDeleteButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedRowIds = ['first', 'second'];
    mockViewType = ViewType.TABLE;
    mockCanDelete = true;
    mockCanRead = true;
    mockIsSystem = false;
    mockIsDeletedView = false;
    mockSelectAll = false;
    mockHasNonReadableFields = false;
    mockNativeDeleteAvailable = true;
    mockLayoutCustomization = false;
  });

  it('shows a red button and mounts the native delete command for explicit IDs', async () => {
    renderHeader();

    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button).toHaveAttribute('data-color', 'danger');
    await userEvent.click(button);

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

  it.each(['empty selection', 'select all', 'unavailable native command'])(
    'disables deletion for %s',
    async (scenario) => {
      if (scenario === 'empty selection') {
        mockSelectedRowIds = [];
      }
      mockSelectAll = scenario === 'select all';
      mockNativeDeleteAvailable = scenario !== 'unavailable native command';

      renderHeader();
      const button = screen.getByRole('button', { name: 'Delete' });
      expect(button).toBeDisabled();
      await userEvent.click(button);
      expect(mockMountCommand).not.toHaveBeenCalled();
    },
  );

  it.each([
    'no delete permission',
    'no read permission',
    'system object',
    'deleted view',
    'unreadable view',
    'layout customization',
    'kanban',
  ])('hides deletion for %s', (scenario) => {
    mockCanDelete = scenario !== 'no delete permission';
    mockCanRead = scenario !== 'no read permission';
    mockIsSystem = scenario === 'system object';
    mockIsDeletedView = scenario === 'deleted view';
    mockHasNonReadableFields = scenario === 'unreadable view';
    mockLayoutCustomization = scenario === 'layout customization';
    mockViewType = scenario === 'kanban' ? ViewType.KANBAN : ViewType.TABLE;

    renderHeader();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });
});
