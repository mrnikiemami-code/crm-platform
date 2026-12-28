import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  FieldMetadataType,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';
import {
  isDefined,
  isRecordOwnershipRoleField,
  parseRecordAccessRoleIds,
} from 'twenty-shared/utils';

import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { isMorphOrRelationUniversalFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-morph-or-relation-flat-field-metadata.util';
import { type UniversalFlatFieldMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-field-metadata.type';

// Undefined means the native validator must handle the existing value format.
// Workspace-local role IDs are also verified at the GraphQL mutation boundary
// and again against the current workspace when resolving membership.
export const validateRecordAccessRoleMigrationValue = ({
  fieldMetadata,
  operand,
  subFieldName,
  value,
  workspaceMemberFieldMetadataUniversalIdentifier,
}: {
  fieldMetadata: UniversalFlatFieldMetadata;
  operand: RowLevelPermissionPredicateOperand;
  subFieldName: string | null | undefined;
  value: unknown;
  workspaceMemberFieldMetadataUniversalIdentifier: string | null | undefined;
}): boolean | undefined => {
  const roleIds = parseRecordAccessRoleIds(value);

  const isOwnershipRole = isRecordOwnershipRoleField(fieldMetadata);

  if (roleIds === undefined && !isOwnershipRole) {
    return undefined;
  }

  return (
    isDefined(roleIds) &&
    roleIds.length > 0 &&
    !isDefined(subFieldName) &&
    !isDefined(workspaceMemberFieldMetadataUniversalIdentifier) &&
    fieldMetadata.isActive !== false &&
    (isOwnershipRole ||
      (fieldMetadata.type === FieldMetadataType.RELATION &&
        isMorphOrRelationUniversalFlatFieldMetadata(fieldMetadata) &&
        fieldMetadata.universalSettings?.relationType ===
          RelationType.MANY_TO_ONE &&
        fieldMetadata.relationTargetObjectMetadataUniversalIdentifier ===
          STANDARD_OBJECTS.workspaceMember.universalIdentifier)) &&
    (operand === RowLevelPermissionPredicateOperand.IS ||
      operand === RowLevelPermissionPredicateOperand.IS_NOT)
  );
};
