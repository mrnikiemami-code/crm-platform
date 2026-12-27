import { useCallback, useEffect } from 'react';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { replaceRecordAccessObjectRules } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessDraftRules';
import {
  convertRecordFilterGroupToPredicateGroup,
  convertRecordFilterToPredicate,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/utils/recordLevelPermissionPredicateConversion';
import { settingsDraftRoleFamilyState } from '@/settings/roles/states/settingsDraftRoleFamilyState';
import { useSetAtomFamilyState } from '@/ui/utilities/state/jotai/hooks/useSetAtomFamilyState';

type UseRecordLevelPermissionSyncToDraftRoleProps = {
  roleId: string;
  objectMetadataItem: EnrichedObjectMetadataItem;
  currentRecordFilters: RecordFilter[];
  currentRecordFilterGroups: RecordFilterGroup[];
  hasInitialized: boolean;
};

export const useRecordLevelPermissionSyncToDraftRole = ({
  roleId,
  objectMetadataItem,
  currentRecordFilters,
  currentRecordFilterGroups,
  hasInitialized,
}: UseRecordLevelPermissionSyncToDraftRoleProps) => {
  const setSettingsDraftRole = useSetAtomFamilyState(
    settingsDraftRoleFamilyState,
    roleId,
  );
  const objectMetadataId = objectMetadataItem.id;
  const syncToDraftRole = useCallback(() => {
    if (!hasInitialized) {
      return;
    }

    const predicates = currentRecordFilters.map((filter) =>
      convertRecordFilterToPredicate(filter, roleId, objectMetadataId),
    );
    const groups = currentRecordFilterGroups.map((group) =>
      convertRecordFilterGroupToPredicateGroup(group, roleId, objectMetadataId),
    );

    setSettingsDraftRole((previousRole) =>
      replaceRecordAccessObjectRules(
        previousRole,
        roleId,
        objectMetadataId,
        predicates,
        groups,
      ),
    );
  }, [
    hasInitialized,
    roleId,
    objectMetadataId,
    currentRecordFilters,
    currentRecordFilterGroups,
    setSettingsDraftRole,
  ]);

  useEffect(() => {
    syncToDraftRole();
  }, [syncToDraftRole]);

  return { syncToDraftRole };
};
