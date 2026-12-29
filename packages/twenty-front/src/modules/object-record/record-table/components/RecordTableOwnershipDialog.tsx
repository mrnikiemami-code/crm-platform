import { apiConfigState } from '@/client-config/states/apiConfigState';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { DEFAULT_MUTATION_BATCH_SIZE } from '@/object-record/constants/DefaultMutationBatchSize';
import { useRefetchAggregateQueries } from '@/object-record/hooks/useRefetchAggregateQueries';
import { useUpdateManyRecords } from '@/object-record/hooks/useUpdateManyRecords';
import { type RecordOwnershipRoleOptionsState } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { useResetTableRowSelection } from '@/object-record/record-table/hooks/internal/useResetTableRowSelection';
import { useRecordsForSelect } from '@/object-record/select/hooks/useRecordsForSelect';
import { DialogInstance } from '@/ui/layout/dialog/components/DialogInstance';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { Select } from '@/ui/input/components/Select';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { styled } from '@linaria/react';
import { plural, t } from '@lingui/core/macro';
import { useRef, useState } from 'react';
import { useDebounce } from 'use-debounce';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import { CoreObjectNameSingular } from 'twenty-shared/types';
import {
  computeRelationGqlFieldJoinColumnName,
  isDefined,
} from 'twenty-shared/utils';
import { useEnqueueToast } from 'twenty-ui/primitives/feedback';
import { Button } from 'twenty-ui/primitives/input';
import { Dialog } from 'twenty-ui/primitives/surfaces';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const KEEP_OWNERSHIP = 'keep';
const CLEAR_OWNERSHIP = 'clear';
const OWNERSHIP_PICKER_PAGE_SIZE = QUERY_MAX_RECORDS;
const OWNERSHIP_PICKER_DEBOUNCE_MS = 300;
const OWNERSHIP_MEMBER_FIELDS = { id: true, name: true } as const;

const StyledFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
`;

const StyledMessage = styled.div`
  color: ${themeCssVariables.font.color.secondary};
`;

const StyledSaveError = styled.div`
  color: ${themeCssVariables.font.color.danger};
`;

const getOwnershipSaveError = (error: unknown): string => {
  if (CombinedGraphQLErrors.is(error)) {
    for (const graphQLError of error.errors) {
      const message = graphQLError.extensions?.userFriendlyMessage;

      if (typeof message === 'string' && message.length > 0) {
        if (
          message ===
          'You cannot attach this record to a customer assigned to another member.'
        ) {
          return t`This record is linked to a customer assigned to another member.`;
        }

        return message;
      }

      if (graphQLError.extensions?.code === 'FORBIDDEN') {
        return t`You do not have permission to change ownership of the selected records.`;
      }
    }
  }

  return t`Could not save ownership changes. Please try again.`;
};

type OwnershipMemberSelectProps = {
  dropdownId: string;
  value: string;
  onChange: (value: string) => void;
  allowClear: boolean;
  disabled: boolean;
};

const OwnershipMemberSelect = ({
  dropdownId,
  value,
  onChange,
  allowClear,
  disabled,
}: OwnershipMemberSelectProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebounce(
    search.trim(),
    OWNERSHIP_PICKER_DEBOUNCE_MS,
  );
  const [selectedMember, setSelectedMember] = useState<{
    value: string;
    label: string;
  }>();
  const [loadMoreError, setLoadMoreError] = useState(false);
  const paging = useRef<symbol | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const isSearchPending = search.trim() !== debouncedSearch;
  const {
    recordsToSelect,
    loading,
    hasNextPage,
    fetchMoreRecords,
    refetch,
    error,
  } = useRecordsForSelect({
    searchFilterText: debouncedSearch,
    selectedIds: [],
    limit: OWNERSHIP_PICKER_PAGE_SIZE,
    objectNameSingular: CoreObjectNameSingular.WorkspaceMember,
    allowRequestsToTwentyIcons: false,
    skip: !isOpen || isSearchPending,
    fetchPolicy: 'network-only',
    recordGqlFields: OWNERSHIP_MEMBER_FIELDS,
  });
  const fixedOptions = [
    { value: KEEP_OWNERSHIP, label: t`Leave unchanged` },
    ...(allowClear
      ? [{ value: CLEAR_OWNERSHIP, label: t`Clear member` }]
      : []),
  ];
  const options = [
    ...fixedOptions,
    ...(!isOpen || isSearchPending || (loading && !isLoadingMore)
      ? []
      : [
          ...new Map(
            recordsToSelect.map(({ id, name }) => [
              id,
              { value: id, label: name },
            ]),
          ).values(),
        ]),
  ];
  const selectedOption =
    options.find((option) => option.value === value) ??
    (selectedMember?.value === value ? selectedMember : fixedOptions[0]);

  const loadMore = async () => {
    if (
      !isOpen ||
      isSearchPending ||
      loading ||
      !hasNextPage ||
      paging.current !== null
    ) {
      return;
    }
    const request = Symbol();
    paging.current = request;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const result = await fetchMoreRecords();
      if (paging.current === request && result?.error) {
        setLoadMoreError(true);
      }
    } catch {
      if (paging.current === request) {
        setLoadMoreError(true);
      }
    } finally {
      if (paging.current === request) {
        paging.current = null;
        setIsLoadingMore(false);
      }
    }
  };

  return (
    <Select<string>
      dropdownId={dropdownId}
      label={t`Responsible member`}
      appearance="form"
      value={value}
      emptyOption={selectedOption}
      options={options}
      withSearchInput
      fullWidth
      dropdownWidthAuto
      isDropdownInModal
      needIconCheck
      disabled={disabled}
      onChange={(nextValue) => {
        const option = options.find((item) => item.value === nextValue);
        if (option) {
          setSelectedMember(option);
          onChange(nextValue);
        }
      }}
      remoteSearch={{
        onOpenChange: setIsOpen,
        onSearchChange: (nextSearch) => {
          paging.current = null;
          setIsLoadingMore(false);
          setSearch(nextSearch);
          setLoadMoreError(false);
        },
        hasMore: hasNextPage && !isSearchPending,
        loading: loading || isSearchPending || isLoadingMore,
        hasError: !!error || loadMoreError,
        onLoadMore: () => void loadMore(),
        onRetry: () => {
          if (loadMoreError) {
            void loadMore();
          } else {
            void refetch().catch(() => undefined);
          }
        },
      }}
    />
  );
};

type RecordTableOwnershipDialogProps = {
  dialogId: string;
  recordTableId: string;
  objectMetadataItem: EnrichedObjectMetadataItem;
  recordIds: string[];
  roleField?: FieldMetadataItem;
  roleOptions: RecordOwnershipRoleOptionsState;
  memberField?: FieldMetadataItem;
  onClose: () => void;
};

export const RecordTableOwnershipDialog = ({
  dialogId,
  recordTableId,
  objectMetadataItem,
  recordIds,
  roleField,
  roleOptions,
  memberField,
  onClose,
}: RecordTableOwnershipDialogProps) => {
  const { closeDialog } = useDialog();
  const { resetTableRowSelection } = useResetTableRowSelection(recordTableId);
  const { updateManyRecords } = useUpdateManyRecords({
    objectNameSingular: objectMetadataItem.nameSingular,
  });
  const { refetchAggregateQueries } = useRefetchAggregateQueries();
  const { enqueueToast } = useEnqueueToast();
  const apiConfig = useAtomStateValue(apiConfigState);
  const maximumBatchSize = Math.min(
    apiConfig?.mutationMaximumAffectedRecords ?? DEFAULT_MUTATION_BATCH_SIZE,
    QUERY_MAX_RECORDS,
  );
  const [roleSelection, setRoleSelection] = useState({
    value: KEEP_OWNERSHIP,
    label: t`Leave unchanged`,
  });
  const role = roleSelection.value;
  const [member, setMember] = useState(KEEP_OWNERSHIP);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  const isRoleSelectionValid =
    role === KEEP_OWNERSHIP ||
    (isDefined(roleOptions.options) &&
      (role === CLEAR_OWNERSHIP
        ? roleField?.isNullable === true
        : roleOptions.options.some(({ id }) => id === role)));

  const rolePickerOptions = [
    { value: KEEP_OWNERSHIP, label: t`Leave unchanged` },
    ...(roleField?.isNullable && isDefined(roleOptions.options)
      ? [{ value: CLEAR_OWNERSHIP, label: t`Clear role` }]
      : []),
    ...(roleOptions.options ?? []).map(({ id, label }) => ({
      value: id,
      label,
    })),
  ];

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
    !isRoleSelectionValid ||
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
        skipRefetchAggregateQueries: true,
      });

      const returnedIds = new Set(updatedRecords.map(({ id }) => id));

      if (
        returnedIds.size !== recordIds.length ||
        !recordIds.every((id) => returnedIds.has(id))
      ) {
        setSaveError(t`Some selected records could not be updated.`);
        return;
      }
    } catch (error) {
      setSaveError(getOwnershipSaveError(error));
      return;
    } finally {
      setIsSaving(false);
    }

    // A failed count refresh must not be reported as a failed database write.
    void refetchAggregateQueries({
      objectMetadataNamePlural: objectMetadataItem.namePlural,
    }).catch(() => {
      enqueueToast({
        variant: 'warning',
        title: t`Ownership saved. Refresh the table to update its counts.`,
      });
    });

    resetTableRowSelection();
    handleClose();
  };

  return (
    <DialogInstance
      dialogId={dialogId}
      dismissible={!isSaving}
      onClose={onClose}
      renderInDocumentBody
    >
      {(popupProps) => (
        <Dialog.Popup {...popupProps} data-globally-prevent-click-outside>
          <Dialog.Header>
            <Dialog.Title style={{ textAlign: 'start', margin: 0 }}>
              {t`Edit ownership`}
            </Dialog.Title>
            <Dialog.Description>
              {plural(recordIds.length, {
                one: 'Change ownership for # selected record.',
                other: 'Change ownership for # selected records.',
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Body>
            <StyledFields>
              {isDefined(roleField) && (
                <>
                  <Select<string>
                    dropdownId={`${dialogId}-responsible-role`}
                    label={t`Responsible role`}
                    appearance="form"
                    value={role}
                    emptyOption={roleSelection}
                    options={rolePickerOptions}
                    withSearchInput
                    fullWidth
                    dropdownWidthAuto
                    isDropdownInModal
                    needIconCheck
                    disabled={isSaving}
                    optionsStatus={{
                      loading:
                        roleOptions.loading && !isDefined(roleOptions.options),
                      hasError: roleOptions.hasError,
                      errorMessage: t`Could not load roles.`,
                      onRetry: roleOptions.retry,
                    }}
                    onChange={(value) => {
                      const option = rolePickerOptions.find(
                        (item) => item.value === value,
                      );

                      if (isDefined(option)) {
                        setRoleSelection(option);
                      }
                    }}
                  />
                  {!isRoleSelectionValid && !roleOptions.loading && (
                    <StyledSaveError role="alert">
                      {roleOptions.hasError
                        ? t`Could not load roles.`
                        : t`The selected role is no longer available. Choose another role.`}
                    </StyledSaveError>
                  )}
                </>
              )}
              {isDefined(memberField) && (
                <OwnershipMemberSelect
                  dropdownId={`${dialogId}-responsible-member`}
                  value={member}
                  onChange={setMember}
                  allowClear={memberField.isNullable === true}
                  disabled={isSaving}
                />
              )}
              {isTooManySelectedRecords && (
                <StyledMessage role="alert">
                  {plural(maximumBatchSize, {
                    one: 'Select at most # record to edit ownership in one update.',
                    other:
                      'Select at most # records to edit ownership in one update.',
                  })}
                </StyledMessage>
              )}
              {saveError && (
                <StyledSaveError role="alert">{saveError}</StyledSaveError>
              )}
            </StyledFields>
          </Dialog.Body>
          <Dialog.Footer>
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
          </Dialog.Footer>
        </Dialog.Popup>
      )}
    </DialogInstance>
  );
};
