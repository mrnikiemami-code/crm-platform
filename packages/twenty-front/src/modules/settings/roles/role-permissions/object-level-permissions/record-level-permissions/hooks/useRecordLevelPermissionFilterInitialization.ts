/* @license Enterprise */

import { useEffect, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';

import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import {
  convertPredicateGroupToRecordFilterGroup,
  convertPredicateToRecordFilter,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/utils/recordLevelPermissionPredicateConversion';
import { type RoleWithPartialMembers } from '@/settings/roles/types/RoleWithPartialMembers';

type UseRecordLevelPermissionFilterInitializationProps = {
  roleId: string;
  objectMetadataItem: EnrichedObjectMetadataItem;
  settingsDraftRole: RoleWithPartialMembers;
  filterableFieldMetadataItems: FieldMetadataItem[];
  setCurrentRecordFilters: (filters: RecordFilter[]) => void;
  setCurrentRecordFilterGroups: (groups: RecordFilterGroup[]) => void;
  setRecordFilterUsedInAdvancedFilterDropdownRow: (
    filter: RecordFilter,
  ) => void;
};

export const useRecordLevelPermissionFilterInitialization = ({
  roleId,
  objectMetadataItem,
  settingsDraftRole,
  filterableFieldMetadataItems,
  setCurrentRecordFilters,
  setCurrentRecordFilterGroups,
  setRecordFilterUsedInAdvancedFilterDropdownRow,
}: UseRecordLevelPermissionFilterInitializationProps) => {
  const [initializedScope, setInitializedScope] = useState<{
    roleId: string;
    objectMetadataId: string;
  }>();
  const objectMetadataId = objectMetadataItem.id;
  const hasInitialized =
    initializedScope?.roleId === roleId &&
    initializedScope.objectMetadataId === objectMetadataId;

  useEffect(() => {
    if (hasInitialized || settingsDraftRole.id !== roleId) {
      return;
    }

    const fieldMetadataById = new Map(
      filterableFieldMetadataItems.map((field) => [field.id, field]),
    );
    const initialFilters = [];

    for (const predicate of settingsDraftRole.rowLevelPermissionPredicates ??
      []) {
      if (
        predicate.objectMetadataId !== objectMetadataId ||
        predicate.roleId !== roleId
      ) {
        continue;
      }

      const filter = convertPredicateToRecordFilter(
        predicate,
        fieldMetadataById.get(predicate.fieldMetadataId),
      );

      if (isDefined(filter)) {
        initialFilters.push(filter);
      }
    }

    const initialFilterGroups = (
      settingsDraftRole.rowLevelPermissionPredicateGroups ?? []
    )
      .filter(
        (group) =>
          group.objectMetadataId === objectMetadataId &&
          group.roleId === roleId,
      )
      .map(convertPredicateGroupToRecordFilterGroup);

    setCurrentRecordFilters(initialFilters);
    setCurrentRecordFilterGroups(initialFilterGroups);

    for (const filter of initialFilters) {
      setRecordFilterUsedInAdvancedFilterDropdownRow(filter);
    }

    setInitializedScope({ roleId, objectMetadataId });
  }, [
    roleId,
    objectMetadataId,
    settingsDraftRole,
    filterableFieldMetadataItems,
    hasInitialized,
    setCurrentRecordFilters,
    setCurrentRecordFilterGroups,
    setRecordFilterUsedInAdvancedFilterDropdownRow,
  ]);

  return {
    hasInitialized,
  };
};
