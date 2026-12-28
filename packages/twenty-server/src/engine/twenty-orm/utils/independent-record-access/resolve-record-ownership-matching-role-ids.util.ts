import { RowLevelPermissionPredicateOperand } from 'twenty-shared/types';
import { isDefined, parseRecordAccessRoleIds } from 'twenty-shared/utils';

import { type FlatRowLevelPermissionPredicate } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate.type';
import { isRecordAccessRoleOperand } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-record-access-role-members.util';

export const resolveRecordOwnershipMatchingRoleIds = ({
  predicate,
  liveRoles,
}: {
  predicate: FlatRowLevelPermissionPredicate;
  liveRoles: ReadonlyMap<string, readonly string[]> | undefined;
}): string[] => {
  const roleIds = parseRecordAccessRoleIds(predicate.value);

  if (
    !isDefined(roleIds) ||
    roleIds.length === 0 ||
    isDefined(predicate.workspaceMemberFieldMetadataId) ||
    isDefined(predicate.subFieldName) ||
    !isRecordAccessRoleOperand(predicate.operand) ||
    !isDefined(liveRoles) ||
    roleIds.some((roleId) => !liveRoles.has(roleId))
  ) {
    return [];
  }

  if (predicate.operand === RowLevelPermissionPredicateOperand.IS) {
    return roleIds;
  }

  const excludedRoleIds = new Set(roleIds);

  return [...liveRoles.keys()].filter((roleId) => !excludedRoleIds.has(roleId));
};
