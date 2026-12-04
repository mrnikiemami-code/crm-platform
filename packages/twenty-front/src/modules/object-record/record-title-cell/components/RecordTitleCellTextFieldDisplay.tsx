import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { formatExactPriceForDisplay } from '@/localization/utils/formatExactPriceForDisplay';
import { FieldContext } from '@/object-record/record-field/ui/contexts/FieldContext';
import { recordStoreFamilyState } from '@/object-record/record-store/states/recordStoreFamilyState';
import { useRecordTitleCell } from '@/object-record/record-title-cell/hooks/useRecordTitleCell';
import { type RecordTitleCellContainerType } from '@/object-record/record-title-cell/types/RecordTitleCellContainerType';
import { getRecordFieldInputInstanceId } from '@/object-record/utils/getRecordFieldInputId';
import { useAtomFamilyStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { useContext } from 'react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { OverflowingTextWithTooltip } from 'twenty-ui/primitives/surfaces';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledDiv = styled.div`
  align-items: center;
  background: inherit;
  border: none;
  border-radius: ${themeCssVariables.border.radius.md};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  height: 24px;
  justify-content: center;
  overflow: hidden;
  padding: ${themeCssVariables.spacing[0]} 5px;
  &:hover {
    background: ${themeCssVariables.background.transparent.light};
  }
`;

const StyledEmptyText = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
`;

export const RecordTitleCellSingleTextDisplayMode = ({
  containerType,
}: {
  containerType: RecordTitleCellContainerType;
}) => {
  const { recordId, fieldDefinition } = useContext(FieldContext);

  const recordStore = useAtomFamilyStateValue(recordStoreFamilyState, recordId);
  const locale =
    useAtomStateValue(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;

  const fieldValue = recordStore?.[fieldDefinition.metadata.fieldName];
  const isEmpty = !isNonEmptyString(fieldValue) || fieldValue.trim() === '';
  // Price title is the label-identifier path; chips already format elsewhere.
  const displayText =
    !isEmpty &&
    fieldDefinition.metadata.objectMetadataNameSingular === 'price' &&
    fieldDefinition.metadata.fieldName === 'unitPriceExact'
      ? formatExactPriceForDisplay(
          fieldValue,
          recordStore?.priceList?.currencyCode,
          locale,
        )
      : fieldValue;

  const { openRecordTitleCell } = useRecordTitleCell();

  return (
    <StyledDiv
      onClick={() => {
        openRecordTitleCell({
          recordId,
          fieldMetadataItemId: fieldDefinition.fieldMetadataId,
          instanceId: getRecordFieldInputInstanceId({
            recordId,
            fieldName: fieldDefinition.metadata.fieldName,
            prefix: containerType,
          }),
        });
      }}
    >
      {isEmpty ? (
        <StyledEmptyText>{t`Untitled`}</StyledEmptyText>
      ) : (
        <OverflowingTextWithTooltip text={displayText} />
      )}
    </StyledDiv>
  );
};
