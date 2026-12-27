import { useEffect, useMemo, useState } from 'react';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { hasCompleteRecordAccessEditorGraph } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessDraftRules';
import {
  convertPredicateGroupToRecordFilterGroup,
  convertPredicateToRecordFilter,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion';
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
  const objectMetadataId = objectMetadataItem.id;
  const [initializedScope, setInitializedScope] = useState<{
    roleId: string;
    objectMetadataId: string;
  }>();
  const fieldsById = useMemo(
    () =>
      new Map(filterableFieldMetadataItems.map((field) => [field.id, field])),
    [filterableFieldMetadataItems],
  );
  const predicates = useMemo(
    () =>
      (settingsDraftRole.rowLevelPermissionPredicates ?? []).filter(
        (predicate) =>
          predicate.roleId === roleId &&
          predicate.objectMetadataId === objectMetadataId,
      ),
    [settingsDraftRole.rowLevelPermissionPredicates, roleId, objectMetadataId],
  );
  const groups = useMemo(
    () =>
      (settingsDraftRole.rowLevelPermissionPredicateGroups ?? []).filter(
        (group) =>
          group.roleId === roleId &&
          group.objectMetadataId === objectMetadataId,
      ),
    [
      settingsDraftRole.rowLevelPermissionPredicateGroups,
      roleId,
      objectMetadataId,
    ],
  );

  // An unavailable predicate field is not an instruction to remove a policy.
  // Until all existing rules can be represented, keep the editor read-only
  // and prevent its empty/partial state from reaching the draft.
  const canInitialize = useMemo(
    () =>
      settingsDraftRole.id === roleId &&
      predicates.every((predicate) =>
        fieldsById.has(predicate.fieldMetadataId),
      ) &&
      hasCompleteRecordAccessEditorGraph(predicates, groups),
    [settingsDraftRole.id, roleId, predicates, fieldsById, groups],
  );
  const hasInitialized =
    canInitialize &&
    initializedScope?.roleId === roleId &&
    initializedScope.objectMetadataId === objectMetadataId;

  useEffect(() => {
    if (!canInitialize || hasInitialized) {
      return;
    }

    const filters: RecordFilter[] = [];
    for (const predicate of predicates) {
      const filter = convertPredicateToRecordFilter(
        predicate,
        fieldsById.get(predicate.fieldMetadataId),
      );
      if (filter === null) {
        return;
      }
      filters.push(filter);
    }

    setCurrentRecordFilters(filters);
    setCurrentRecordFilterGroups(
      groups.map(convertPredicateGroupToRecordFilterGroup),
    );
    for (const filter of filters) {
      setRecordFilterUsedInAdvancedFilterDropdownRow(filter);
    }
    setInitializedScope({ roleId, objectMetadataId });
  }, [
    canInitialize,
    hasInitialized,
    roleId,
    objectMetadataId,
    predicates,
    groups,
    fieldsById,
    setCurrentRecordFilters,
    setCurrentRecordFilterGroups,
    setRecordFilterUsedInAdvancedFilterDropdownRow,
  ]);

  return { hasInitialized };
};
