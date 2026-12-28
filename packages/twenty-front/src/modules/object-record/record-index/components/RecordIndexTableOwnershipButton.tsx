import { CommandMenuContext } from '@/command-menu-item/contexts/CommandMenuContext';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { useHasCurrentViewNonReadableFields } from '@/object-record/record-index/hooks/useHasCurrentViewNonReadableFields';
import { recordIndexViewTypeState } from '@/object-record/record-index/states/recordIndexViewTypeState';
import { RecordTableSelectionActionsContent } from '@/object-record/record-table/components/RecordTableSelectionActions';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { ViewType } from '@/views/types/ViewType';
import { useContext } from 'react';

const RecordIndexTableOwnershipButtonContent = () => {
  const { objectMetadataItem, recordIndexId } = useRecordIndexContextOrThrow();
  const { commandMenuContextApi, isInPreviewMode } =
    useContext(CommandMenuContext);
  const objectPermissions = useObjectPermissionsForObject(objectMetadataItem.id);
  const { hasCurrentViewNonReadableFields } =
    useHasCurrentViewNonReadableFields(objectMetadataItem);

  if (
    commandMenuContextApi.objectMetadataItem.id !== objectMetadataItem.id ||
    hasCurrentViewNonReadableFields ||
    isInPreviewMode
  ) {
    return null;
  }

  return (
    <RecordTableSelectionActionsContent
      key={`${recordIndexId}-${objectMetadataItem.id}`}
      objectMetadataItem={objectMetadataItem}
      objectPermissions={objectPermissions}
      recordTableId={recordIndexId}
      showDeleteButton={false}
      placement="header"
      isSelectionDisabled={commandMenuContextApi.isSelectAll}
    />
  );
};

export const RecordIndexTableOwnershipButton = () => {
  const viewType = useAtomComponentStateValue(recordIndexViewTypeState);

  return viewType === ViewType.TABLE ? (
    <RecordIndexTableOwnershipButtonContent />
  ) : null;
};
