import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { isCompositeFieldType } from '@/object-record/object-filter-dropdown/utils/isCompositeFieldType';
import { RECORD_LEVEL_PERMISSION_PREDICATE_FIELD_TYPES } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/constants/RecordLevelPermissionPredicateFieldTypes';
import {
  getComparableWorkspaceMemberRelationFields,
  getComparableWorkspaceMemberRelationTargetId,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/getComparableWorkspaceMemberRelationFields';
import {
  compositeTypeDefinitions,
  FieldMetadataType,
} from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

export const getCompatibleWorkspaceMemberFields = ({
  workspaceMemberFieldMetadataItems,
  selectedFieldMetadataItem,
  targetFieldType,
}: {
  workspaceMemberFieldMetadataItems: FieldMetadataItem[] | undefined;
  selectedFieldMetadataItem: FieldMetadataItem | null | undefined;
  targetFieldType: FieldMetadataType | null;
}): FieldMetadataItem[] => {
  if (!isDefined(workspaceMemberFieldMetadataItems)) {
    return [];
  }

  if (selectedFieldMetadataItem?.type === FieldMetadataType.RELATION) {
    return getComparableWorkspaceMemberRelationFields({
      workspaceMemberFieldMetadataItems,
      targetObjectMetadataId: getComparableWorkspaceMemberRelationTargetId(
        selectedFieldMetadataItem,
      ),
    });
  }

  if (
    isDefined(targetFieldType) &&
    !RECORD_LEVEL_PERMISSION_PREDICATE_FIELD_TYPES.includes(targetFieldType)
  ) {
    return [];
  }

  return workspaceMemberFieldMetadataItems.filter((field) => {
    if (
      field.name === 'createdAt' ||
      field.name === 'updatedAt' ||
      field.name === 'deletedAt' ||
      field.name === 'id'
    ) {
      return false;
    }

    if (!isDefined(targetFieldType) || field.type === targetFieldType) {
      return true;
    }

    return (
      isCompositeFieldType(field.type) &&
      (compositeTypeDefinitions
        .get(field.type)
        ?.properties.some((property) => property.type === targetFieldType) ??
        false)
    );
  });
};
