import { isLayoutCustomizationModeEnabledState } from '@/layout-customization/states/isLayoutCustomizationModeEnabledState';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { isMetadataWritabilityRestricted } from '@/object-record/read-only/utils/internal/isMetadataWritabilityRestricted';
import { isRecordFieldReadOnly } from '@/object-record/read-only/utils/isRecordFieldReadOnly';
import { hasAnySoftDeleteFilterOnViewComponentSelector } from '@/object-record/record-filter/states/hasAnySoftDeleteFilterOnView';
import { RecordTableDeleteButton } from '@/object-record/record-table/components/RecordTableDeleteButton';
import { RecordTableOwnershipDialog } from '@/object-record/record-table/components/RecordTableOwnershipDialog';
import { useRecordOwnershipRoleOptions } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { useRecordTableContextOrThrow } from '@/object-record/record-table/contexts/RecordTableContext';
import { hasUserSelectedAllRowsComponentState } from '@/object-record/record-table/record-table-row/states/hasUserSelectedAllRowsFamilyState';
import { selectedRowIdsComponentSelector } from '@/object-record/record-table/states/selectors/selectedRowIdsComponentSelector';
import { canUseRecordTableWriteActions } from '@/object-record/record-table/utils/canUseRecordTableWriteActions';
import { getRecordOwnershipFields } from '@/object-record/record-table/utils/getRecordOwnershipFields';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { useAtomComponentSelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorValue';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import { useState } from 'react';
import { CoreObjectNameSingular } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { IconUsers } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { type ObjectPermission } from '~/generated-metadata/graphql';

const StyledActionButtonContainer = styled.div`
  flex-shrink: 0;

  @media print {
    display: none;
  }
`;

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

type RecordTableSelectionActionsContentProps = {
  objectMetadataItem: EnrichedObjectMetadataItem;
  objectPermissions: ObjectPermission;
  recordTableId: string;
  showDeleteButton?: boolean;
  placement?: 'table' | 'header';
  isSelectionDisabled?: boolean;
};

export const RecordTableSelectionActionsContent = ({
  objectMetadataItem,
  objectPermissions,
  recordTableId,
  showDeleteButton = true,
  placement = 'table',
  isSelectionDisabled = false,
}: RecordTableSelectionActionsContentProps) => {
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
  const { openDialog } = useDialog();
  const [ownershipRecordIds, setOwnershipRecordIds] = useState<string[]>([]);
  const ownershipDialogId = `${recordTableId}-edit-record-ownership`;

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
    showDeleteButton &&
    canUseWriteActions &&
    objectPermissions.canSoftDeleteObjectRecords &&
    objectMetadataItem.nameSingular !== CoreObjectNameSingular.Workflow;

  const selectedRecordIds = [...new Set(selectedRowIds)];
  const hasExplicitSelection =
    !isSelectionDisabled &&
    !hasUserSelectedAllRows &&
    selectedRecordIds.length > 0;

  const { roleOptions, refreshIfStale } = useRecordOwnershipRoleOptions({
    objectMetadataId: objectMetadataItem.id,
    enabled: Boolean(canEditOwnership && canEditRole),
    preload: hasExplicitSelection,
  });

  const actions = (
    <>
      {canEditOwnership && (
        <StyledActionButtonContainer data-globally-prevent-click-outside>
          <Button
            startIcon={<IconUsers />}
            size="sm"
            variant="outline"
            disabled={!hasExplicitSelection}
            onClick={() => {
              if (!hasExplicitSelection) {
                return;
              }
              refreshIfStale();
              setOwnershipRecordIds(selectedRecordIds);
              openDialog(ownershipDialogId);
            }}
          >
            {t`Edit ownership`}
          </Button>
        </StyledActionButtonContainer>
      )}
      {canDelete && (
        <RecordTableDeleteButton
          recordTableId={recordTableId}
          recordIds={selectedRecordIds}
          disabled={!hasExplicitSelection}
        />
      )}
    </>
  );

  return (
    <>
      {placement === 'header'
        ? actions
        : (canEditOwnership || canDelete) && (
            <StyledSelectionActions
              aria-label={t`Selected record actions`}
              role="group"
              data-globally-prevent-click-outside
            >
              {actions}
            </StyledSelectionActions>
          )}
      {canEditOwnership && ownershipRecordIds.length > 0 && (
        <RecordTableOwnershipDialog
          dialogId={ownershipDialogId}
          recordTableId={recordTableId}
          objectMetadataItem={objectMetadataItem}
          recordIds={ownershipRecordIds}
          roleField={canEditRole ? roleField : undefined}
          roleOptions={roleOptions}
          memberField={canEditMember ? memberField : undefined}
          onClose={() => {
            roleOptions.remoteSearch.onSearchChange('');
            roleOptions.remoteSearch.onOpenChange(false);
            setOwnershipRecordIds([]);
          }}
        />
      )}
    </>
  );
};

export const RecordTableSelectionActions = ({
  showDeleteButton = true,
}: {
  showDeleteButton?: boolean;
}) => {
  const { objectMetadataItem, objectPermissions, recordTableId } =
    useRecordTableContextOrThrow();

  return (
    <RecordTableSelectionActionsContent
      objectMetadataItem={objectMetadataItem}
      objectPermissions={objectPermissions}
      recordTableId={recordTableId}
      showDeleteButton={showDeleteButton}
    />
  );
};
