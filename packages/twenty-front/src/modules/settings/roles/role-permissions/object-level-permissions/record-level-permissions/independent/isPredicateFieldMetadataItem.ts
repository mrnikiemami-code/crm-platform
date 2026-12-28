import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { RECORD_LEVEL_PERMISSION_PREDICATE_FIELD_TYPES } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/constants/RecordLevelPermissionPredicateFieldTypes';
import { getComparableWorkspaceMemberRelationTargetId } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/getComparableWorkspaceMemberRelationFields';
import { CoreObjectNameSingular, FieldMetadataType } from 'twenty-shared/types';
import { isDefined, isRecordOwnershipRoleField } from 'twenty-shared/utils';

export const getComparableWorkspaceMemberRelationTargetIds = (
  workspaceMemberFieldMetadataItems: readonly FieldMetadataItem[] = [],
): ReadonlySet<string> => {
  const comparableTargetIds = new Set<string>();

  for (const field of workspaceMemberFieldMetadataItems) {
    const targetId = getComparableWorkspaceMemberRelationTargetId(field);

    if (isDefined(targetId)) {
      comparableTargetIds.add(targetId);
    }
  }

  return comparableTargetIds;
};

export const isPredicateFieldMetadataItem = ({
  fieldMetadataItem,
  comparableWorkspaceMemberRelationTargetIds,
}: {
  fieldMetadataItem: FieldMetadataItem;
  comparableWorkspaceMemberRelationTargetIds: ReadonlySet<string>;
}): boolean => {
  if (
    isRecordOwnershipRoleField(fieldMetadataItem) ||
    RECORD_LEVEL_PERMISSION_PREDICATE_FIELD_TYPES.includes(
      fieldMetadataItem.type,
    )
  ) {
    return true;
  }

  if (fieldMetadataItem.type !== FieldMetadataType.RELATION) {
    return false;
  }

  const targetId =
    getComparableWorkspaceMemberRelationTargetId(fieldMetadataItem);

  return (
    isDefined(targetId) &&
    (fieldMetadataItem.relation?.targetObjectMetadata.nameSingular ===
      CoreObjectNameSingular.WorkspaceMember ||
      comparableWorkspaceMemberRelationTargetIds.has(targetId))
  );
};
