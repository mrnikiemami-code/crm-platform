import { apiConfigState } from '@/client-config/states/apiConfigState';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { DEFAULT_MUTATION_BATCH_SIZE } from '@/object-record/constants/DefaultMutationBatchSize';
import { useUpdateManyRecords } from '@/object-record/hooks/useUpdateManyRecords';
import { RECORD_OWNERSHIP_ROLE_OPTIONS } from '@/object-record/record-table/graphql/queries/recordOwnershipRoleOptions';
import { useResetTableRowSelection } from '@/object-record/record-table/hooks/internal/useResetTableRowSelection';
import { useRecordTableContextOrThrow } from '@/object-record/record-table/contexts/RecordTableContext';
import { useRecordsForSelect } from '@/object-record/select/hooks/useRecordsForSelect';
import { DialogInstance } from '@/ui/layout/dialog/components/DialogInstance';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { plural, t } from '@lingui/core/macro';
import { useState } from 'react';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import { CoreObjectNameSingular } from 'twenty-shared/types';
import {
  computeRelationGqlFieldJoinColumnName,
  isDefined,
} from 'twenty-shared/utils';
import { Button } from 'twenty-ui/primitives/input';
import { Dialog } from 'twenty-ui/primitives/surfaces';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const KEEP_OWNERSHIP = 'keep';
const CLEAR_OWNERSHIP = 'clear';

const StyledPopup = styled(Dialog.Popup)`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  max-width: calc(100vw - ${themeCssVariables.spacing[8]});
  width: 380px;
`;

const StyledFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
`;

const StyledField = styled.label`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  font-weight: ${themeCssVariables.font.weight.medium};
`;

const StyledSelect = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  min-height: 32px;
  padding: 0 ${themeCssVariables.spacing[2]};
  width: 100%;
`;

const StyledSearch = styled.input`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  min-height: 32px;
  padding: 0 ${themeCssVariables.spacing[2]};
  width: 100%;
`;

const StyledActions = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
`;

const StyledMessage = styled.div`
  color: ${themeCssVariables.font.color.secondary};
`;

type OwnershipMemberSelectProps = {
  value: string;
  onChange: (value: string) => void;
  allowClear: boolean;
  disabled: boolean;
};

const OwnershipMemberSelect = ({
  value,
  onChange,
  allowClear,
  disabled,
}: OwnershipMemberSelectProps) => {
  const [search, setSearch] = useState('');
  const { selectedRecords, recordsToSelect, loading } = useRecordsForSelect({
    searchFilterText: search,
    selectedIds:
      value === KEEP_OWNERSHIP || value === CLEAR_OWNERSHIP ? [] : [value],
    objectNameSingular: CoreObjectNameSingular.WorkspaceMember,
    allowRequestsToTwentyIcons: false,
  });
  const options = [...selectedRecords, ...recordsToSelect];

  return (
    <>
      <StyledField>
        {t`Search workspace members`}
        <StyledSearch
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          disabled={disabled}
        />
      </StyledField>
      <StyledField>
        {t`Responsible member`}
        <StyledSelect
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
        >
          <option value={KEEP_OWNERSHIP}>{t`Leave unchanged`}</option>
          {allowClear && (
            <option value={CLEAR_OWNERSHIP}>{t`Clear member`}</option>
          )}
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </StyledSelect>
      </StyledField>
      {loading ? (
        <StyledMessage role="status">{t`Loading members…`}</StyledMessage>
      ) : options.length === 0 ? (
        <StyledMessage>{t`No workspace members found.`}</StyledMessage>
      ) : null}
    </>
  );
};

type RecordTableOwnershipDialogProps = {
  dialogId: string;
  objectMetadataItem: EnrichedObjectMetadataItem;
  recordIds: string[];
  roleField?: FieldMetadataItem;
  memberField?: FieldMetadataItem;
  onClose: () => void;
};

export const RecordTableOwnershipDialog = ({
  dialogId,
  objectMetadataItem,
  recordIds,
  roleField,
  memberField,
  onClose,
}: RecordTableOwnershipDialogProps) => {
  const { recordTableId } = useRecordTableContextOrThrow();
  const { closeDialog } = useDialog();
  const { resetTableRowSelection } = useResetTableRowSelection(recordTableId);
  const { updateManyRecords } = useUpdateManyRecords({
    objectNameSingular: objectMetadataItem.nameSingular,
  });
  const apiConfig = useAtomStateValue(apiConfigState);
  const maximumBatchSize = Math.min(
    apiConfig?.mutationMaximumAffectedRecords ?? DEFAULT_MUTATION_BATCH_SIZE,
    QUERY_MAX_RECORDS,
  );
  const { data, loading, error, refetch } = useQuery(
    RECORD_OWNERSHIP_ROLE_OPTIONS,
    {
      skip: !isDefined(roleField),
      variables: { objectMetadataId: objectMetadataItem.id },
      fetchPolicy: 'network-only',
    },
  );
  const [role, setRole] = useState(KEEP_OWNERSHIP);
  const [member, setMember] = useState(KEEP_OWNERSHIP);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  const updateInput: Record<string, string | null> = {};
  if (isDefined(roleField) && role !== KEEP_OWNERSHIP) {
    updateInput[roleField.name] = role === CLEAR_OWNERSHIP ? null : role;
  }
  if (isDefined(memberField) && member !== KEEP_OWNERSHIP) {
    updateInput[computeRelationGqlFieldJoinColumnName(memberField)] =
      member === CLEAR_OWNERSHIP ? null : member;
  }

  const isTooManySelectedRecords = recordIds.length > maximumBatchSize;
  const isSaveDisabled =
    isSaving ||
    recordIds.length === 0 ||
    isTooManySelectedRecords ||
    Object.keys(updateInput).length === 0;

  const handleClose = () => {
    closeDialog(dialogId);
    onClose();
  };

  const handleSave = async () => {
    if (isSaveDisabled) {
      return;
    }

    setIsSaving(true);
    setSaveError(undefined);
    try {
      const updatedRecords = await updateManyRecords({
        recordIdsToUpdate: recordIds,
        updateOneRecordInput: updateInput,
        skipOptimisticEffect: true,
      });

      if (updatedRecords.length !== recordIds.length) {
        setSaveError(t`Some selected records could not be updated.`);
        return;
      }

      resetTableRowSelection();
      handleClose();
    } catch {
      setSaveError(
        t`Could not save ownership changes. Check your permissions and try again.`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DialogInstance
      dialogId={dialogId}
      dismissible={!isSaving}
      onClose={onClose}
      renderInDocumentBody
    >
      {(popupProps) => (
        <StyledPopup {...popupProps} data-globally-prevent-click-outside>
          <Dialog.Title>{t`Edit ownership`}</Dialog.Title>
          <Dialog.Description>
            {plural(recordIds.length, {
              one: 'Change ownership for # selected record.',
              other: 'Change ownership for # selected records.',
            })}
          </Dialog.Description>
          <StyledFields>
            {isDefined(roleField) && (
              <>
                <StyledField>
                  {t`Responsible role`}
                  <StyledSelect
                    value={role}
                    onChange={(event) => setRole(event.target.value)}
                    disabled={isSaving}
                  >
                    <option value={KEEP_OWNERSHIP}>{t`Leave unchanged`}</option>
                    {roleField.isNullable && (
                      <option value={CLEAR_OWNERSHIP}>{t`Clear role`}</option>
                    )}
                    {data?.recordOwnershipRoleOptions.map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </StyledSelect>
                </StyledField>
                {loading && (
                  <StyledMessage role="status">{t`Loading roles…`}</StyledMessage>
                )}
                {isDefined(error) && (
                  <div>
                    <StyledMessage role="alert">{t`Could not load roles.`}</StyledMessage>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void refetch().catch(() => undefined)}
                      disabled={loading || isSaving}
                    >{t`Retry`}</Button>
                  </div>
                )}
              </>
            )}
            {isDefined(memberField) && (
              <OwnershipMemberSelect
                value={member}
                onChange={setMember}
                allowClear={memberField.isNullable === true}
                disabled={isSaving}
              />
            )}
          </StyledFields>
          {isTooManySelectedRecords && (
            <StyledMessage role="alert">
              {plural(maximumBatchSize, {
                one: 'Select at most # record to edit ownership in one update.',
                other:
                  'Select at most # records to edit ownership in one update.',
              })}
            </StyledMessage>
          )}
          {saveError && <StyledMessage role="alert">{saveError}</StyledMessage>}
          <StyledActions>
            <Button variant="outline" onClick={handleClose} disabled={isSaving}>
              {t`Cancel`}
            </Button>
            <Button
              variant="solid"
              onClick={handleSave}
              disabled={isSaveDisabled}
            >
              {isSaving ? t`Saving…` : t`Save changes`}
            </Button>
          </StyledActions>
        </StyledPopup>
      )}
    </DialogInstance>
  );
};
