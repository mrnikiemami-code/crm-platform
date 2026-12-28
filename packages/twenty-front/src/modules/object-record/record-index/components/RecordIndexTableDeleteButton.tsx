import { CommandMenuContext } from '@/command-menu-item/contexts/CommandMenuContext';
import { isLayoutCustomizationModeEnabledState } from '@/layout-customization/states/isLayoutCustomizationModeEnabledState';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { hasAnySoftDeleteFilterOnViewComponentSelector } from '@/object-record/record-filter/states/hasAnySoftDeleteFilterOnView';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { useHasCurrentViewNonReadableFields } from '@/object-record/record-index/hooks/useHasCurrentViewNonReadableFields';
import { recordIndexViewTypeState } from '@/object-record/record-index/states/recordIndexViewTypeState';
import { RecordTableDeleteButton } from '@/object-record/record-table/components/RecordTableDeleteButton';
import { hasUserSelectedAllRowsComponentState } from '@/object-record/record-table/record-table-row/states/hasUserSelectedAllRowsFamilyState';
import { selectedRowIdsComponentSelector } from '@/object-record/record-table/states/selectors/selectedRowIdsComponentSelector';
import { canUseRecordTableWriteActions } from '@/object-record/record-table/utils/canUseRecordTableWriteActions';
import { useAtomComponentSelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorValue';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { ViewType } from '@/views/types/ViewType';
import { useContext } from 'react';
import { CoreObjectNameSingular } from 'twenty-shared/types';
import { EngineComponentKey } from '~/generated-metadata/graphql';

const RecordIndexTableDeleteButtonContent = () => {
  const { objectMetadataItem, recordIndexId } = useRecordIndexContextOrThrow();
  const { commandMenuItems, commandMenuContextApi, isInPreviewMode } =
    useContext(CommandMenuContext);
  const objectPermissions = useObjectPermissionsForObject(objectMetadataItem.id);
  const { hasCurrentViewNonReadableFields } =
    useHasCurrentViewNonReadableFields(objectMetadataItem);
  const selectedRowIds = useAtomComponentSelectorValue(
    selectedRowIdsComponentSelector,
    recordIndexId,
  );
  const hasUserSelectedAllRows = useAtomComponentStateValue(
    hasUserSelectedAllRowsComponentState,
    recordIndexId,
  );
  const hasAnySoftDeleteFilter = useAtomComponentSelectorValue(
    hasAnySoftDeleteFilterOnViewComponentSelector,
    recordIndexId,
  );
  const isLayoutCustomizationModeEnabled = useAtomStateValue(
    isLayoutCustomizationModeEnabledState,
  );

  if (
    !objectPermissions.canReadObjectRecords ||
    !objectPermissions.canSoftDeleteObjectRecords ||
    !canUseRecordTableWriteActions(objectMetadataItem) ||
    objectMetadataItem.nameSingular === CoreObjectNameSingular.Workflow ||
    commandMenuContextApi.objectMetadataItem.id !== objectMetadataItem.id ||
    hasAnySoftDeleteFilter ||
    hasCurrentViewNonReadableFields ||
    isLayoutCustomizationModeEnabled ||
    isInPreviewMode
  ) {
    return null;
  }

  // Preserve the native command's availability conditions in addition to the
  // explicit table selection guards. Select-all continues to use the original
  // command menu's filter-based path, never a partial list of loaded rows.
  const isNativeDeleteAvailable = commandMenuItems.some(
    (item) => item.engineComponentKey === EngineComponentKey.DELETE_RECORDS,
  );

  return (
    <RecordTableDeleteButton
      recordTableId={recordIndexId}
      recordIds={selectedRowIds}
      disabled={
        hasUserSelectedAllRows ||
        commandMenuContextApi.isSelectAll ||
        !isNativeDeleteAvailable
      }
    />
  );
};

export const RecordIndexTableDeleteButton = () => {
  const viewType = useAtomComponentStateValue(recordIndexViewTypeState);

  return viewType === ViewType.TABLE ? (
    <RecordIndexTableDeleteButtonContent />
  ) : null;
};
