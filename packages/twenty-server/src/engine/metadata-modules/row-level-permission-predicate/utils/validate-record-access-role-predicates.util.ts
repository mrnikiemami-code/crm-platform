import {
  isDefined,
  isRecordOwnershipRoleField,
  parseRecordAccessRoleIds,
} from 'twenty-shared/utils';

import { type AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type RowLevelPermissionPredicateInput } from 'src/engine/metadata-modules/row-level-permission-predicate/dtos/inputs/upsert-row-level-permission-predicates.input';
import {
  RowLevelPermissionPredicateException,
  RowLevelPermissionPredicateExceptionCode,
} from 'src/engine/metadata-modules/row-level-permission-predicate/exceptions/row-level-permission-predicate.exception';
import {
  isRecordAccessRoleMemberField,
  isRecordAccessRoleOperand,
} from 'src/engine/twenty-orm/utils/independent-record-access/resolve-record-access-role-members.util';

export const validateRecordAccessRolePredicatesOrThrow = ({
  predicates,
  workspaceId,
  workspaceMemberObjectMetadataId,
  flatRoleMaps,
  flatFieldMetadataMaps,
}: Pick<AllFlatEntityMaps, 'flatRoleMaps' | 'flatFieldMetadataMaps'> & {
  predicates: RowLevelPermissionPredicateInput[];
  workspaceId: string;
  workspaceMemberObjectMetadataId?: string;
}): void => {
  for (const predicate of predicates) {
    const roleIds = parseRecordAccessRoleIds(predicate.value);

    const field = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: predicate.fieldMetadataId,
      flatEntityMaps: flatFieldMetadataMaps,
    });
    const isOwnershipRole =
      isDefined(field) && isRecordOwnershipRoleField(field);

    if (roleIds === undefined && !isOwnershipRole) {
      continue;
    }

    if (
      !isDefined(roleIds) ||
      roleIds.length === 0 ||
      !isDefined(field) ||
      field.workspaceId !== workspaceId ||
      field.isActive === false ||
      isDefined(predicate.workspaceMemberFieldMetadataId) ||
      isDefined(predicate.subFieldName) ||
      (!isOwnershipRole &&
        !isRecordAccessRoleMemberField({
          field,
          workspaceMemberObjectMetadataId,
        })) ||
      !isRecordAccessRoleOperand(predicate.operand) ||
      roleIds.some((roleId) => {
        const role = findFlatEntityByIdInFlatEntityMaps({
          flatEntityId: roleId,
          flatEntityMaps: flatRoleMaps,
        });

        return !isDefined(role) || role.workspaceId !== workspaceId;
      })
    ) {
      throw new RowLevelPermissionPredicateException(
        'Select existing workspace roles for a responsible-role field or direct WorkspaceMember relation.',
        RowLevelPermissionPredicateExceptionCode.INVALID_ROW_LEVEL_PERMISSION_PREDICATE_DATA,
      );
    }
  }
};
