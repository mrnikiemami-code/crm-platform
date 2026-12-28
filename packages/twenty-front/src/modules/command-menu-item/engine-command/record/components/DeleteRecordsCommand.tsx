import { DeleteCoreWorkflowsCommand } from '@/object-core/workflows/components/DeleteCoreWorkflowsCommand';
import { useIsWorkflowCoreEnabled } from '@/workflow/hooks/useIsWorkflowCoreEnabled';
import {
  CoreObjectNameSingular,
  type RecordGqlOperationFilter,
} from 'twenty-shared/types';
import { HeadlessConfirmationModalEngineCommandEffect } from '@/command-menu-item/engine-command/components/HeadlessConfirmationModalEngineCommandEffect';
import { HeadlessEngineCommandWrapperEffect } from '@/command-menu-item/engine-command/components/HeadlessEngineCommandWrapperEffect';
import { useDeleteManyRecords } from '@/object-record/hooks/useDeleteManyRecords';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { canUseRecordTableWriteActions } from '@/object-record/record-table/utils/canUseRecordTableWriteActions';
import { plural, t } from '@lingui/core/macro';
import { useHeadlessCommandContextApi } from '@/command-menu-item/engine-command/hooks/useHeadlessCommandContextApi';
import { useRemoveNavigationMenuItemByTargetRecordId } from '@/navigation-menu-item/common/hooks/useRemoveNavigationMenuItemByTargetRecordId';
import { useNavigationMenuItemsData } from '@/navigation-menu-item/display/hooks/useNavigationMenuItemsData';
import { DEFAULT_QUERY_PAGE_SIZE } from '@/object-record/constants/DefaultQueryPageSize';
import { useIncrementalDeleteManyRecords } from '@/object-record/hooks/useIncrementalDeleteManyRecords';
import { useRemoveSelectedRecordsFromRecordBoard } from '@/object-record/record-board/hooks/useRemoveSelectedRecordsFromRecordBoard';
import { PLACEHOLDER_RECORD_INDEX_ID } from '@/object-record/record-index/constants/PlaceholderRecordIndexId';
import { useResetTableRowSelection } from '@/object-record/record-table/hooks/internal/useResetTableRowSelection';
import { useSidePanelMenu } from '@/side-panel/hooks/useSidePanelMenu';
import { isDefined } from 'twenty-shared/utils';

const DeleteWorkspaceRecordsCommand = () => {
  const { recordIndexId, objectMetadataItem, selectedRecords, graphqlFilter } =
    useHeadlessCommandContextApi();

  if (!isDefined(objectMetadataItem)) {
    throw new Error('Object metadata is required to delete records');
  }

  const recordId = selectedRecords[0]?.id;

  const { resetTableRowSelection } = useResetTableRowSelection(
    recordIndexId ?? PLACEHOLDER_RECORD_INDEX_ID,
  );

  const { removeSelectedRecordsFromRecordBoard } =
    useRemoveSelectedRecordsFromRecordBoard(
      recordIndexId ?? PLACEHOLDER_RECORD_INDEX_ID,
    );

  const noMatchFilter: RecordGqlOperationFilter = { id: { in: [] } };

  const { incrementalDeleteManyRecords } = useIncrementalDeleteManyRecords({
    objectNameSingular: objectMetadataItem.nameSingular,
    filter: graphqlFilter ?? noMatchFilter,
    pageSize: DEFAULT_QUERY_PAGE_SIZE,
    delayInMsBetweenMutations: 50,
  });

  const { navigationMenuItems, workspaceNavigationMenuItems } =
    useNavigationMenuItemsData();

  const { removeNavigationMenuItemsByTargetRecordIds } =
    useRemoveNavigationMenuItemByTargetRecordId();

  const { closeSidePanelMenu } = useSidePanelMenu();

  const handleExecute = async () => {
    if (isDefined(recordIndexId)) {
      removeSelectedRecordsFromRecordBoard();
      resetTableRowSelection();
    }
    closeSidePanelMenu();

    if (isDefined(recordId)) {
      const foundNavigationMenuItem = [
        ...navigationMenuItems,
        ...workspaceNavigationMenuItems,
      ].find((item) => item.targetRecordId === recordId);

      if (isDefined(foundNavigationMenuItem)) {
        removeNavigationMenuItemsByTargetRecordIds([recordId]);
      }
    }

    if (!isDefined(graphqlFilter)) {
      throw new Error('Cannot delete records without a valid filter');
    }

    await incrementalDeleteManyRecords();
  };

  return <HeadlessEngineCommandWrapperEffect execute={handleExecute} />;
};

const DeleteExplicitTableRecordsCommand = () => {
  const { objectMetadataItem, explicitTableSelection } =
    useHeadlessCommandContextApi();

  if (!isDefined(objectMetadataItem) || !isDefined(explicitTableSelection)) {
    throw new Error(
      'Object metadata and explicit table selection are required',
    );
  }

  const { recordIndexId, recordIds } = explicitTableSelection;
  const objectPermissions = useObjectPermissionsForObject(
    objectMetadataItem.id,
  );
  const { resetTableRowSelection } = useResetTableRowSelection(recordIndexId);
  const { deleteManyRecords } = useDeleteManyRecords({
    objectNameSingular: objectMetadataItem.nameSingular,
  });

  const execute = async () => {
    if (
      recordIds.length === 0 ||
      !objectPermissions.canReadObjectRecords ||
      !objectPermissions.canSoftDeleteObjectRecords ||
      !canUseRecordTableWriteActions(objectMetadataItem)
    ) {
      throw new Error(t`These records cannot be deleted.`);
    }

    const deletedRecords = await deleteManyRecords({
      recordIdsToDelete: recordIds,
      skipOptimisticEffect: true,
    });

    if (deletedRecords.length !== recordIds.length) {
      throw new Error(t`Some selected records could not be deleted.`);
    }

    resetTableRowSelection();
  };

  return (
    <HeadlessConfirmationModalEngineCommandEffect
      title={t`Delete selected records?`}
      subtitle={plural(recordIds.length, {
        one: 'Delete # selected record? It can be restored from the deleted records view.',
        other:
          'Delete # selected records? They can be restored from the deleted records view.',
      })}
      confirmButtonText={t`Delete`}
      execute={execute}
    />
  );
};

export const DeleteRecordsCommand = () => {
  const isCore = useIsWorkflowCoreEnabled();
  const { objectMetadataItem, explicitTableSelection } =
    useHeadlessCommandContextApi();

  if (isDefined(explicitTableSelection)) {
    return <DeleteExplicitTableRecordsCommand />;
  }

  return isCore &&
    objectMetadataItem?.nameSingular === CoreObjectNameSingular.Workflow ? (
    <DeleteCoreWorkflowsCommand />
  ) : (
    <DeleteWorkspaceRecordsCommand />
  );
};
