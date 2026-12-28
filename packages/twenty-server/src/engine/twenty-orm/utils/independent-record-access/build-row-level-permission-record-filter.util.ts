import {
  FieldMetadataType,
  RowLevelPermissionPredicateGroupLogicalOperator,
  type CompositeFieldSubFieldName,
  type RecordGqlOperationFilter,
} from 'twenty-shared/types';
import {
  convertViewFilterValueToString,
  getFilterTypeFromFieldType,
  isDefined,
  isPlainObject,
  isRecordOwnershipRoleField,
  parseRecordAccessRoleIds,
  turnRecordFilterIntoRecordGqlOperationFilter,
  type RecordFilter,
} from 'twenty-shared/utils';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type FlatRowLevelPermissionPredicateGroup } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-group.type';
import { type FlatRowLevelPermissionPredicate } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate.type';
import { UNSATISFIABLE_RECORD_FILTER } from 'src/engine/twenty-orm/constants/unsatisfiable-record-filter.constant';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';
import {
  isRecordAccessRoleMemberField,
  isRecordAccessRoleOperand,
  resolveRecordAccessRoleMemberIds,
} from 'src/engine/twenty-orm/utils/independent-record-access/resolve-record-access-role-members.util';
import { resolveRecordOwnershipMatchingRoleIds } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-record-ownership-matching-role-ids.util';
import { resolveWorkspaceMemberPredicateValue } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-workspace-member-predicate-value.util';
import { validatePredicateValueCompatibility } from 'src/engine/twenty-orm/utils/validate-predicate-value-compatibility.util';

type BuildRowLevelPermissionRecordFilterArgs = Pick<
  WorkspaceInternalContext,
  | 'flatRowLevelPermissionPredicateMaps'
  | 'flatRowLevelPermissionPredicateGroupMaps'
  | 'flatFieldMetadataMaps'
  | 'recordAccessRoleMemberIdsByRoleId'
> & {
  objectMetadata: FlatObjectMetadata;
  roleIds: string[];
  workspaceMember?: UserWorkspaceAuthContext['workspaceMember'];
  workspaceMemberObjectMetadataId?: string;
};

const compilePredicate = (
  predicate: FlatRowLevelPermissionPredicate,
  {
    flatFieldMetadataMaps,
    objectMetadata,
    workspaceMember,
    workspaceMemberObjectMetadataId,
    recordAccessRoleMemberIdsByRoleId,
  }: BuildRowLevelPermissionRecordFilterArgs,
): RecordGqlOperationFilter => {
  const findField = (fieldId: string) => {
    const field = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: fieldId,
      flatEntityMaps: flatFieldMetadataMaps,
    });

    if (!isDefined(field)) {
      throw new PermissionsException(
        `Field metadata not found for row level predicate ${predicate.id}`,
        PermissionsExceptionCode.FIELD_METADATA_NOT_FOUND,
      );
    }

    return field;
  };

  const field = findField(predicate.fieldMetadataId);

  if (
    field.objectMetadataId !== objectMetadata.id ||
    field.isActive === false
  ) {
    return UNSATISFIABLE_RECORD_FILTER;
  }

  let value = predicate.value;

  if (isRecordOwnershipRoleField(field)) {
    const matchingRoleIds = resolveRecordOwnershipMatchingRoleIds({
      predicate,
      liveRoles: recordAccessRoleMemberIdsByRoleId,
    });

    return matchingRoleIds.length > 0
      ? { [field.name]: { in: matchingRoleIds } }
      : UNSATISFIABLE_RECORD_FILTER;
  }

  const roleIds = parseRecordAccessRoleIds(value);

  if (roleIds !== undefined) {
    if (
      roleIds === null ||
      roleIds.length === 0 ||
      isDefined(predicate.workspaceMemberFieldMetadataId) ||
      isDefined(predicate.subFieldName) ||
      !isRecordAccessRoleMemberField({
        field,
        workspaceMemberObjectMetadataId,
      }) ||
      !isRecordAccessRoleOperand(predicate.operand)
    ) {
      return UNSATISFIABLE_RECORD_FILTER;
    }

    const selectedRecordIds = resolveRecordAccessRoleMemberIds(
      roleIds,
      recordAccessRoleMemberIdsByRoleId,
    );

    if (!isDefined(selectedRecordIds)) {
      return UNSATISFIABLE_RECORD_FILTER;
    }

    value = { selectedRecordIds };
  }

  if (isDefined(predicate.workspaceMemberFieldMetadataId)) {
    const memberField = findField(predicate.workspaceMemberFieldMetadataId);

    if (
      !isDefined(workspaceMember) ||
      memberField.isActive === false ||
      (isDefined(workspaceMemberObjectMetadataId) &&
        memberField.objectMetadataId !== workspaceMemberObjectMetadataId)
    ) {
      return UNSATISFIABLE_RECORD_FILTER;
    }

    value = resolveWorkspaceMemberPredicateValue({
      workspaceMember,
      workspaceMemberFieldMetadata: memberField,
      workspaceMemberSubFieldName: predicate.workspaceMemberSubFieldName,
    });

    if (
      !isDefined(value) ||
      !validatePredicateValueCompatibility({
        workspaceMemberFieldMetadata: memberField,
        targetFieldMetadata: field,
        predicateValue: value,
      })
    ) {
      return UNSATISFIABLE_RECORD_FILTER;
    }
  }

  if (
    field.type === FieldMetadataType.RELATION &&
    isPlainObject(value) &&
    value.isCurrentWorkspaceMemberSelected === true &&
    !isDefined(workspaceMember?.id)
  ) {
    const selectedRecordIds = value.selectedRecordIds;

    if (!Array.isArray(selectedRecordIds) || selectedRecordIds.length === 0) {
      return UNSATISFIABLE_RECORD_FILTER;
    }

    value = { selectedRecordIds };
  }

  const filter = turnRecordFilterIntoRecordGqlOperationFilter({
    recordFilter: {
      fieldMetadataId: field.id,
      value: convertViewFilterValueToString(value),
      type: getFilterTypeFromFieldType(field.type),
      operand: predicate.operand as unknown as RecordFilter['operand'],
      subFieldName: predicate.subFieldName as CompositeFieldSubFieldName | null,
    },
    fieldMetadataItemById: new Map([[field.id, field]]),
    filterValueDependencies: { currentWorkspaceMemberId: workspaceMember?.id },
  });

  return isDefined(filter) && Object.keys(filter).length > 0
    ? filter
    : UNSATISFIABLE_RECORD_FILTER;
};

export const buildRowLevelPermissionRecordFilter = (
  args: BuildRowLevelPermissionRecordFilterArgs,
): RecordGqlOperationFilter | null => {
  const predicatesByRole = new Map(
    args.roleIds.map((roleId) => [
      roleId,
      new Array<FlatRowLevelPermissionPredicate>(),
    ]),
  );

  for (const predicate of Object.values(
    args.flatRowLevelPermissionPredicateMaps.byUniversalIdentifier,
  )) {
    if (
      isDefined(predicate) &&
      !isDefined(predicate.deletedAt) &&
      predicate.objectMetadataId === args.objectMetadata.id
    ) {
      predicatesByRole.get(predicate.roleId)?.push(predicate);
    }
  }

  const roleFilters: RecordGqlOperationFilter[] = [];

  for (const [roleId, predicates] of predicatesByRole) {
    if (predicates.length === 0) {
      continue;
    }

    const filtersByGroup = new Map<string | null, RecordGqlOperationFilter[]>();
    const groupsByParent = new Map<string | null, Set<string>>();
    const groupOperators = new Map<
      string,
      RowLevelPermissionPredicateGroupLogicalOperator
    >();
    let invalidGroup = false;

    for (const predicate of predicates) {
      const groupId = predicate.rowLevelPermissionPredicateGroupId ?? null;
      const filters = filtersByGroup.get(groupId) ?? [];
      filters.push(compilePredicate(predicate, args));
      filtersByGroup.set(groupId, filters);

      if (!isDefined(groupId) || groupOperators.has(groupId)) {
        continue;
      }

      const visited = new Set<string>();
      let currentGroupId: string | null = groupId;

      while (isDefined(currentGroupId)) {
        if (visited.has(currentGroupId)) {
          invalidGroup = true;
          break;
        }

        // A completed path is reusable only after excluding a cycle in this path.
        if (groupOperators.has(currentGroupId)) {
          break;
        }

        const group: FlatRowLevelPermissionPredicateGroup | undefined =
          findFlatEntityByIdInFlatEntityMaps({
            flatEntityId: currentGroupId,
            flatEntityMaps: args.flatRowLevelPermissionPredicateGroupMaps,
          });

        if (
          !isDefined(group) ||
          isDefined(group.deletedAt) ||
          group.roleId !== roleId ||
          group.objectMetadataId !== args.objectMetadata.id ||
          (group.logicalOperator !==
            RowLevelPermissionPredicateGroupLogicalOperator.AND &&
            group.logicalOperator !==
              RowLevelPermissionPredicateGroupLogicalOperator.OR)
        ) {
          invalidGroup = true;
          break;
        }

        visited.add(currentGroupId);
        groupOperators.set(currentGroupId, group.logicalOperator);
        const parentId: string | null =
          group.parentRowLevelPermissionPredicateGroupId ?? null;
        const siblings = groupsByParent.get(parentId) ?? new Set<string>();
        siblings.add(currentGroupId);
        groupsByParent.set(parentId, siblings);
        currentGroupId = parentId;
      }
    }

    const compileGroup = (groupId: string | null): RecordGqlOperationFilter => {
      const branches = [
        ...(filtersByGroup.get(groupId) ?? []),
        ...[...(groupsByParent.get(groupId) ?? [])].map(compileGroup),
      ];

      if (
        groupId !== null &&
        groupOperators.get(groupId) ===
          RowLevelPermissionPredicateGroupLogicalOperator.OR
      ) {
        const possible = branches.filter(
          (branch) => branch !== UNSATISFIABLE_RECORD_FILTER,
        );

        return possible.length > 0
          ? { or: possible }
          : UNSATISFIABLE_RECORD_FILTER;
      }

      if (branches.includes(UNSATISFIABLE_RECORD_FILTER)) {
        return UNSATISFIABLE_RECORD_FILTER;
      }

      return groupId === null && branches.length === 1
        ? branches[0]
        : { and: branches };
    };

    roleFilters.push(
      invalidGroup ? UNSATISFIABLE_RECORD_FILTER : compileGroup(null),
    );
  }

  if (roleFilters.length === 0) {
    return null;
  }

  return roleFilters.length === 1 ? roleFilters[0] : { and: roleFilters };
};
