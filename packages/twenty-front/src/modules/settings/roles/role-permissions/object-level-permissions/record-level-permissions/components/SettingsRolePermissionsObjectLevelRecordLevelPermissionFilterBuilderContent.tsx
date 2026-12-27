/* @license Enterprise */

import { hasLoadedRecordAccessRules } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/assertRecordAccessDraftForSave';
import { type RoleWithPartialMembers } from '@/settings/roles/types/RoleWithPartialMembers';
import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import { isDefined } from 'twenty-shared/utils';
import { IconFilter, IconPlus } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { CommandMenuButton } from '@/command-menu/components/CommandMenuButton';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { useSetRecordFilterUsedInAdvancedFilterDropdownRow } from '@/object-record/advanced-filter/hooks/useSetRecordFilterUsedInAdvancedFilterDropdownRow';
import { AdvancedFilterContext } from '@/object-record/advanced-filter/states/context/AdvancedFilterContext';
import { rootLevelRecordFilterGroupComponentSelector } from '@/object-record/advanced-filter/states/rootLevelRecordFilterGroupComponentSelector';
import { currentRecordFilterGroupsComponentState } from '@/object-record/record-filter-group/states/currentRecordFilterGroupsComponentState';
import { currentRecordFiltersComponentState } from '@/object-record/record-filter/states/currentRecordFiltersComponentState';
import { RecordAccessRulesRows } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/RecordAccessRulesRows';
import { useRecordAccessFilterableFields } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordAccessFilterableFields';
import { useRecordLevelPermissionFilterActions } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionFilterActions';
import { useRecordLevelPermissionFilterInitialization } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionFilterInitialization';
import { useRecordLevelPermissionSyncToDraftRole } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionSyncToDraftRole';
import { settingsDraftRoleFamilyState } from '@/settings/roles/states/settingsDraftRoleFamilyState';
import { useAtomComponentSelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorValue';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useAtomFamilyStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue';
import { useSetAtomComponentState } from '@/ui/utilities/state/jotai/hooks/useSetAtomComponentState';

const StyledContainer = styled.div`
  align-items: start;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledFiltersContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  width: 100%;
`;

const StyledActionButtonWrapper = styled.div`
  margin-top: ${themeCssVariables.spacing[2]};
`;

type SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterBuilderContentProps =
  {
    roleId: string;
    objectMetadataItem: EnrichedObjectMetadataItem;
  };

export const SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterBuilderContent =
  ({
    roleId,
    objectMetadataItem,
  }: SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterBuilderContentProps) => {
    const draft = useAtomFamilyStateValue(settingsDraftRoleFamilyState, roleId);
    // Do not let a partially loaded role initialize the editor as an empty
    // policy. Mount a fresh editor when the selected role or object changes.
    if (!hasLoadedRecordAccessRules(roleId, draft)) {
      return <div>{t`Record access rules are not ready to edit.`}</div>;
    }

    return (
      <RecordAccessEditor
        key={`${roleId}:${objectMetadataItem.id}`}
        roleId={roleId}
        objectMetadataItem={objectMetadataItem}
        settingsDraftRole={draft}
      />
    );
  };

type RecordAccessEditorProps =
  SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterBuilderContentProps & {
    settingsDraftRole: RoleWithPartialMembers;
  };

const RecordAccessEditor =
  ({ roleId, objectMetadataItem, settingsDraftRole }: RecordAccessEditorProps) => {
    const filterableFieldMetadataItems =
      useRecordAccessFilterableFields(objectMetadataItem);

    const setCurrentRecordFilters = useSetAtomComponentState(
      currentRecordFiltersComponentState,
    );

    const setCurrentRecordFilterGroups = useSetAtomComponentState(
      currentRecordFilterGroupsComponentState,
    );

    const currentRecordFilters = useAtomComponentStateValue(
      currentRecordFiltersComponentState,
    );

    const currentRecordFilterGroups = useAtomComponentStateValue(
      currentRecordFilterGroupsComponentState,
    );

    const { setRecordFilterUsedInAdvancedFilterDropdownRow } =
      useSetRecordFilterUsedInAdvancedFilterDropdownRow();

    const rootRecordFilterGroup = useAtomComponentSelectorValue(
      rootLevelRecordFilterGroupComponentSelector,
    );

    const { hasInitialized } = useRecordLevelPermissionFilterInitialization({
      roleId,
      objectMetadataItem,
      settingsDraftRole,
      filterableFieldMetadataItems,
      setCurrentRecordFilters,
      setCurrentRecordFilterGroups,
      setRecordFilterUsedInAdvancedFilterDropdownRow,
    });

    useRecordLevelPermissionSyncToDraftRole({
      roleId,
      objectMetadataItem,
      currentRecordFilters,
      currentRecordFilterGroups,
      hasInitialized,
    });

    const { handleCreateFirstFilter, handleAddFilter } =
      useRecordLevelPermissionFilterActions({
        objectMetadataItem,
      });

    if (!hasInitialized) {
      return <div>{t`Record access rules are not ready to edit.`}</div>;
    }

    return (
      <AdvancedFilterContext.Provider value={{ objectMetadataItem }}>
        {currentRecordFilters.length > 0 || currentRecordFilterGroups.length > 0 ? (
          <StyledContainer>
            <StyledFiltersContainer>
              <RecordAccessRulesRows
                filters={currentRecordFilters}
                groups={currentRecordFilterGroups}
              />
            </StyledFiltersContainer>
            <StyledActionButtonWrapper>
              <CommandMenuButton
                command={{
                  Icon: IconPlus,
                  label: t`Add rule`,
                  shortLabel: t`Add rule`,
                  key: 'add-rule',
                }}
                onClick={() =>
                  isDefined(rootRecordFilterGroup)
                    ? handleAddFilter(rootRecordFilterGroup)
                    : handleCreateFirstFilter()
                }
              />
            </StyledActionButtonWrapper>
          </StyledContainer>
        ) : (
          <Button
            startIcon={<IconFilter />}
            size="sm"
            onClick={handleCreateFirstFilter}
            aria-label={t`Add filter`}
            variant="outline"
          >{t`Add filter`}</Button>
        )}
      </AdvancedFilterContext.Provider>
    );
  };
