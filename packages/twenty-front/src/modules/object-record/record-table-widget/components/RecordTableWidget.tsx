import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { canUseRecordTableWriteActions } from '@/object-record/record-table/utils/canUseRecordTableWriteActions';
import { RecordIndexTableContainerEffect } from '@/object-record/record-index/components/RecordIndexTableContainerEffect';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { RecordTableWidgetStatesEffect } from '@/object-record/record-table-widget/components/RecordTableWidgetStatesEffect';
import { RecordTableWidgetContext } from '@/object-record/record-table-widget/contexts/RecordTableWidgetContext';
import { RecordTableWithWrappers } from '@/object-record/record-table/components/RecordTableWithWrappers';
import { styled } from '@linaria/react';
import { useContext } from 'react';

const StyledTableContainer = styled.div`
  min-height: 0;
  overflow: hidden;
`;

type RecordTableWidgetProps = {
  isUIEditable?: boolean;
  isEmptyStateHidden?: boolean;
};

export const RecordTableWidget = ({
  isUIEditable = false,
  isEmptyStateHidden = false,
}: RecordTableWidgetProps) => {
  const {
    objectMetadataItem,
    objectNameSingular,
    recordIndexId,
    viewBarInstanceId,
  } = useRecordIndexContextOrThrow();
  const recordTableWidgetContext = useContext(RecordTableWidgetContext);
  const objectPermissions = useObjectPermissionsForObject(
    objectMetadataItem.id,
  );
  const showSelectionActions =
    isUIEditable &&
    !recordTableWidgetContext?.isPageLayoutInEditMode &&
    canUseRecordTableWriteActions(objectMetadataItem) &&
    (objectPermissions.canUpdateObjectRecords ||
      objectPermissions.canSoftDeleteObjectRecords);

  return (
    <>
      <RecordTableWidgetStatesEffect
        recordTableId={recordIndexId}
        isUIEditable={isUIEditable}
        isPageLayoutInEditMode={
          recordTableWidgetContext?.isPageLayoutInEditMode
        }
        isEmptyStateHidden={isEmptyStateHidden}
        showSelectionActions={showSelectionActions}
      />
      <RecordIndexTableContainerEffect />
      <StyledTableContainer>
        <RecordTableWithWrappers
          recordTableId={recordIndexId}
          objectNameSingular={objectNameSingular}
          viewBarId={viewBarInstanceId}
          showSelectionActions={showSelectionActions}
        />
      </StyledTableContainer>
    </>
  );
};
