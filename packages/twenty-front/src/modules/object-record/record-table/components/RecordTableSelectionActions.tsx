import { headlessCommandContextApisState } from '@/command-menu-item/engine-command/states/headlessCommandContextApisState';
import { useMountCommand } from '@/command-menu-item/engine-command/hooks/useMountCommand';
import { ContextStoreComponentInstanceContext } from '@/context-store/states/contexts/ContextStoreComponentInstanceContext';
import { isLayoutCustomizationModeEnabledState } from '@/layout-customization/states/isLayoutCustomizationModeEnabledState';
import { isMetadataWritabilityRestricted } from '@/object-record/read-only/utils/internal/isMetadataWritabilityRestricted';
import { isRecordFieldReadOnly } from '@/object-record/read-only/utils/isRecordFieldReadOnly';
import { hasAnySoftDeleteFilterOnViewComponentSelector } from '@/object-record/record-filter/states/hasAnySoftDeleteFilterOnView';
import { RecordTableOwnershipDialog } from '@/object-record/record-table/components/RecordTableOwnershipDialog';
import { useRecordTableContextOrThrow } from '@/object-record/record-table/contexts/RecordTableContext';
import { hasUserSelectedAllRowsComponentState } from '@/object-record/record-table/record-table-row/states/hasUserSelectedAllRowsFamilyState';
import { selectedRowIdsComponentSelector } from '@/object-record/record-table/states/selectors/selectedRowIdsComponentSelector';
import { canUseRecordTableWriteActions } from '@/object-record/record-table/utils/canUseRecordTableWriteActions';
import { getRecordOwnershipFields } from '@/object-record/record-table/utils/getRecordOwnershipFields';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { useAvailableComponentInstanceIdOrThrow } from '@/ui/utilities/state/component-state/hooks/useAvailableComponentInstanceIdOrThrow';
import { useAtomComponentSelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorValue';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { styled } from '@linaria/react';
import { plural, t } from '@lingui/core/macro';
import { useState } from 'react';
import { CoreObjectNameSingular } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { IconTrash, IconUsers } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { EngineComponentKey } from '~/generated-metadata/graphql';

const StyledSelectionActions = styled.div`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};

  @media print {
    display: none;
  }
`;

export const RecordTableSelectionActions = () => {
  const { objectMetadataItem, objectPermissions, recordTableId } =
    useRecordTableContextOrThrow();
  const contextStoreInstanceId = useAvailableComponentInstanceIdOrThrow(
    ContextStoreComponentInstanceContext,
  );
  const selectedRowIds = useAtomComponentSelectorValue(
    selectedRowIdsComponentSelector,
    recordTableId,
  );
  const hasUserSelectedAllRows = useAtomComponentStateValue(
    hasUserSelectedAllRowsComponentState,
    recordTableId,
  );
  const hasAnySoftDeleteFilter = useAtomComponentSelectorValue(
    hasAnySoftDeleteFilterOnViewComponentSelector,
    recordTableId,
  );
  const isLayoutCustomizationModeEnabled = useAtomStateValue(
    isLayoutCustomizationModeEnabledState,
  );
  const mountedCommands = useAtomStateValue(headlessCommandContextApisState);
  const mountCommand = useMountCommand();
  const { openDialog } = useDialog();
  const [ownershipRecordIds, setOwnershipRecordIds] = useState<string[]>([]);
  const ownershipDialogId = `${contextStoreInstanceId}-edit-record-ownership`;
  const deleteCommandId = `${contextStoreInstanceId}-delete-selected-records`;

  const canUseWriteActions =
    objectPermissions.canReadObjectRecords &&
    canUseRecordTableWriteActions(objectMetadataItem) &&
    !hasAnySoftDeleteFilter &&
    !isLayoutCustomizationModeEnabled;
  const { roleField, memberField } = getRecordOwnershipFields(
    objectMetadataItem.fields,
  );
  const canEditRole =
    isDefined(roleField) &&
    !isMetadataWritabilityRestricted(roleField.writability) &&
    objectPermissions.restrictedFields[roleField.id]?.canRead !== false &&
    objectPermissions.restrictedFields[roleField.id]?.canUpdate !== false;
  const canEditMember =
    isDefined(memberField) &&
    objectPermissions.restrictedFields[memberField.id]?.canRead !== false &&
    !isRecordFieldReadOnly({
      fieldMetadataItem: memberField,
      isRecordReadOnly: false,
      objectPermissions,
    });
  const canEditOwnership =
    canUseWriteActions &&
    objectPermissions.canUpdateObjectRecords &&
    isDefined(roleField) &&
    isDefined(memberField) &&
    (canEditRole || canEditMember);
  const canDelete =
    canUseWriteActions &&
    objectPermissions.canSoftDeleteObjectRecords &&
    objectMetadataItem.nameSingular !== CoreObjectNameSingular.Workflow;

  const selectedRecordIds = [...new Set(selectedRowIds)];
  const hasExplicitSelection =
    !hasUserSelectedAllRows && selectedRecordIds.length > 0;

  return (
    <>
      {hasExplicitSelection && (canEditOwnership || canDelete) && (
        <StyledSelectionActions
          aria-label={t`Selected record actions`}
          role="group"
          data-globally-prevent-click-outside
        >
          <span>
            {plural(selectedRecordIds.length, {
              one: '# record selected',
              other: '# records selected',
            })}
          </span>
          {canEditOwnership && (
            <Button
              startIcon={<IconUsers />}
              size="sm"
              variant="outline"
              onClick={() => {
                setOwnershipRecordIds(selectedRecordIds);
                openDialog(ownershipDialogId);
              }}
            >
              {t`Access`}
            </Button>
          )}
          {canDelete && (
            <Button
              startIcon={<IconTrash />}
              size="sm"
              variant="outline"
              color="danger"
              disabled={mountedCommands.has(deleteCommandId)}
              onClick={() =>
                mountCommand({
                  engineCommandId: deleteCommandId,
                  contextStoreInstanceId,
                  engineComponentKey: EngineComponentKey.DELETE_RECORDS,
                  explicitTableSelection: {
                    recordIndexId: recordTableId,
                    recordIds: selectedRecordIds,
                  },
                })
              }
            >
              {t`Delete`}
            </Button>
          )}
        </StyledSelectionActions>
      )}
      {canEditOwnership && ownershipRecordIds.length > 0 && (
        <RecordTableOwnershipDialog
          dialogId={ownershipDialogId}
          objectMetadataItem={objectMetadataItem}
          recordIds={ownershipRecordIds}
          roleField={canEditRole ? roleField : undefined}
          memberField={canEditMember ? memberField : undefined}
          onClose={() => setOwnershipRecordIds([])}
        />
      )}
    </>
  );
};
