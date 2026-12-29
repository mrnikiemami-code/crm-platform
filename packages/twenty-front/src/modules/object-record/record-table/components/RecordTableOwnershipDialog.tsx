import { apiConfigState } from '@/client-config/states/apiConfigState';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { DEFAULT_MUTATION_BATCH_SIZE } from '@/object-record/constants/DefaultMutationBatchSize';
import { useFindOneRecord } from '@/object-record/hooks/useFindOneRecord';
import { useRefetchAggregateQueries } from '@/object-record/hooks/useRefetchAggregateQueries';
import { useUpdateManyRecords } from '@/object-record/hooks/useUpdateManyRecords';
import { RECORD_OWNERSHIP_ROLE_OPTION } from '@/object-record/record-table/graphql/queries/recordOwnershipRoleOptions';
import { type RecordOwnershipRoleOptionsState } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { useResetTableRowSelection } from '@/object-record/record-table/hooks/internal/useResetTableRowSelection';
import { useRecordsForSelect } from '@/object-record/select/hooks/useRecordsForSelect';
import { DialogInstance } from '@/ui/layout/dialog/components/DialogInstance';
import { useDialog } from '@/ui/layout/dialog/hooks/useDialog';
import { Select, type SelectProps } from '@/ui/input/components/Select';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { plural, t } from '@lingui/core/macro';
import { useMemo, useRef, useState } from 'react';
import { useDebounce } from 'use-debounce';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import {
  CoreObjectNameSingular,
  type RecordGqlOperationGqlRecordFields,
} from 'twenty-shared/types';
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
const LOADING_CURRENT_OWNERSHIP = 'loading-current';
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

type OwnershipOption = { value: string; label: string };

const getKeepOption = (): OwnershipOption => ({
  value: KEEP_OWNERSHIP,
  label: t`Leave unchanged`,
});

const getLoadingCurrentOption = (): OwnershipOption => ({
  value: LOADING_CURRENT_OWNERSHIP,
  label: t`Loading…`,
});

const getOwnershipMemberName = (name: unknown): string => {
  if (typeof name === 'string') {
    return name.trim();
  }

  if (!isDefined(name) || typeof name !== 'object') {
    return '';
  }

  const { firstName, lastName } = name as {
    firstName?: unknown;
    lastName?: unknown;
  };

  return [firstName, lastName]
    .filter(
      (part): part is string =>
        typeof part === 'string' && part.trim().length > 0,
    )
    .map((part) => part.trim())
    .join(' ');
};

const getPinnedOwnershipOption = (
  selection: OwnershipOption,
  options: OwnershipOption[],
): OwnershipOption | undefined =>
  selection.value !== KEEP_OWNERSHIP &&
  selection.value !== CLEAR_OWNERSHIP &&
  selection.value !== LOADING_CURRENT_OWNERSHIP &&
  !options.some(({ value }) => value === selection.value)
    ? selection
    : undefined;

type OwnershipPickerProps = {
  dropdownId: string;
  label: string;
  selection: OwnershipOption;
  options: OwnershipOption[];
  onChange: (option: OwnershipOption) => void;
  disabled: boolean;
  remoteSearch: NonNullable<SelectProps<string>['remoteSearch']>;
};

// Both ownership fields use the same searchable, scroll-paginated native
// control. The selected label remains visible outside the loaded page.
const OwnershipPicker = ({
  dropdownId,
  label,
  selection,
  options,
  onChange,
  disabled,
  remoteSearch,
}: OwnershipPickerProps) => (
  <Select<string>
    dropdownId={dropdownId}
    label={label}
    appearance="form"
    value={selection.value}
    emptyOption={selection}
    pinnedOption={getPinnedOwnershipOption(selection, options)}
    options={options}
    withSearchInput
    fullWidth
    dropdownWidthAuto
    isDropdownInModal
    needIconCheck
    disabled={disabled}
    remoteSearch={remoteSearch}
    onChange={(value) => {
      if (value === selection.value) {
        return;
      }
      const option = options.find((item) => item.value === value);
      if (option) {
        onChange(option);
      }
    }}
  />
);

type OwnershipMemberSelectProps = {
  dropdownId: string;
  selection: OwnershipOption;
  onChange: (option: OwnershipOption) => void;
  allowClear: boolean;
  disabled: boolean;
};

const OwnershipMemberSelect = ({
  dropdownId,
  selection,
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
    getKeepOption(),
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
    <OwnershipPicker
      dropdownId={dropdownId}
      label={t`Responsible member`}
      selection={selection}
      options={options}
      disabled={disabled}
      onChange={onChange}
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
  const [roleChange, setRoleChange] = useState<OwnershipOption>();
  const [memberChange, setMemberChange] = useState<OwnershipOption>();
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const singleRecordId = recordIds.length === 1 ? recordIds[0] : undefined;
  const memberIdFieldName = isDefined(memberField)
    ? computeRelationGqlFieldJoinColumnName(memberField)
    : undefined;
  const currentRecordFields = useMemo<RecordGqlOperationGqlRecordFields>(
    () => ({
      id: true,
      ...(roleField ? { [roleField.name]: true } : {}),
      ...(memberField && memberIdFieldName
        ? {
            [memberIdFieldName]: true,
            [memberField.name]: OWNERSHIP_MEMBER_FIELDS,
          }
        : {}),
    }),
    [roleField, memberField, memberIdFieldName],
  );
  const {
    record,
    loading: currentRecordLoading,
    error: currentRecordError,
  } = useFindOneRecord({
    objectNameSingular: objectMetadataItem.nameSingular,
    objectRecordId: singleRecordId,
    recordGqlFields: currentRecordFields,
    skip: !singleRecordId,
    // The bulk mutation returns IDs only; the cache may still contain old ownership.
    fetchPolicy: 'network-only',
  });
  const currentRecord =
    singleRecordId &&
    !currentRecordLoading &&
    !currentRecordError &&
    record?.id === singleRecordId
      ? record
      : undefined;
  const currentRoleId: unknown = roleField && currentRecord?.[roleField.name];
  const currentMember = memberField && currentRecord?.[memberField.name];
  const storedMemberId: unknown =
    memberIdFieldName && currentRecord?.[memberIdFieldName];
  const currentMemberId: unknown =
    storedMemberId === undefined ? currentMember?.id : storedMemberId;
  const relatedMemberName =
    currentMember?.id === currentMemberId
      ? getOwnershipMemberName(currentMember?.name)
      : '';
  const { record: exactMember, loading: exactMemberLoading } =
    useFindOneRecord({
      objectNameSingular: CoreObjectNameSingular.WorkspaceMember,
      objectRecordId:
        typeof currentMemberId === 'string' ? currentMemberId : undefined,
      recordGqlFields: OWNERSHIP_MEMBER_FIELDS,
      skip:
        !singleRecordId ||
        typeof currentMemberId !== 'string' ||
        !!relatedMemberName,
      fetchPolicy: 'network-only',
    });
  const currentMemberName =
    relatedMemberName ||
    (exactMember?.id === currentMemberId && !exactMemberLoading
      ? getOwnershipMemberName(exactMember?.name)
      : '');
  const cachedRole = roleOptions.firstPageOptions?.find(
    ({ id }) => id === currentRoleId,
  );
  const { data: exactRoleData, loading: exactRoleLoading } = useQuery(
    RECORD_OWNERSHIP_ROLE_OPTION,
    {
      skip: !singleRecordId || typeof currentRoleId !== 'string' || !!cachedRole,
      variables: {
        objectMetadataId: objectMetadataItem.id,
        roleId: typeof currentRoleId === 'string' ? currentRoleId : '',
      },
      fetchPolicy: 'network-only',
    },
  );
  const exactRole = exactRoleData?.recordOwnershipRoleOption;
  const currentRole =
    cachedRole ?? (exactRole?.id === currentRoleId ? exactRole : undefined);
  const roleSelection =
    roleChange ??
    (typeof currentRoleId === 'string'
      ? {
          value: currentRoleId,
          label:
            currentRole?.label ??
            (exactRoleLoading ? t`Loading…` : t`Unavailable`),
        }
      : singleRecordId && currentRecordLoading
        ? getLoadingCurrentOption()
        : getKeepOption());
  const memberSelection =
    memberChange ??
    (typeof currentMemberId === 'string'
      ? {
          value: currentMemberId,
          label:
            currentMemberName ||
            (exactMemberLoading
              ? t`Loading…`
              : t`Unavailable`),
        }
      : singleRecordId && currentRecordLoading
        ? getLoadingCurrentOption()
        : getKeepOption());

  const rolePickerOptions = [
    getKeepOption(),
    ...(roleField?.isNullable && isDefined(roleOptions.firstPageOptions)
      ? [{ value: CLEAR_OWNERSHIP, label: t`Clear role` }]
      : []),
    ...(roleOptions.options ?? []).map(({ id, label }) => ({
      value: id,
      label,
    })),
  ];

  const updateInput: Record<string, string | null> = {};
  if (isDefined(roleField) && roleChange) {
    const value = roleChange.value === CLEAR_OWNERSHIP ? null : roleChange.value;
    if (value !== currentRoleId && (value !== null || roleField.isNullable)) {
      updateInput[roleField.name] = value;
    }
  }
  if (isDefined(memberIdFieldName) && memberChange) {
    const value =
      memberChange.value === CLEAR_OWNERSHIP ? null : memberChange.value;
    if (value !== currentMemberId && (value !== null || memberField?.isNullable)) {
      updateInput[memberIdFieldName] = value;
    }
  }

  const isTooManySelectedRecords = recordIds.length > maximumBatchSize;
  const isSaveDisabled =
    isSaving ||
    recordIds.length === 0 ||
    isTooManySelectedRecords ||
    (!!singleRecordId && !currentRecord) ||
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
                <OwnershipPicker
                  dropdownId={`${dialogId}-responsible-role`}
                  label={t`Responsible role`}
                  selection={roleSelection}
                  options={rolePickerOptions}
                  remoteSearch={roleOptions.remoteSearch}
                  disabled={isSaving}
                  onChange={(option) =>
                    setRoleChange(
                      option.value === KEEP_OWNERSHIP ? undefined : option,
                    )
                  }
                />
              )}
              {isDefined(memberField) && (
                <OwnershipMemberSelect
                  dropdownId={`${dialogId}-responsible-member`}
                  selection={memberSelection}
                  onChange={(option) =>
                    setMemberChange(
                      option.value === KEEP_OWNERSHIP ? undefined : option,
                    )
                  }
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
              {singleRecordId && !currentRecordLoading && !currentRecord && (
                <StyledSaveError role="alert">
                  {t`Something went wrong`}
                </StyledSaveError>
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
