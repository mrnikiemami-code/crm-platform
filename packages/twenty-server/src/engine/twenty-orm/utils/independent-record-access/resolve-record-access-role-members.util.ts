import { type DataSource } from 'typeorm';
import {
  FieldMetadataType,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';
import { isDefined, parseRecordAccessRoleIds } from 'twenty-shared/utils';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { isFlatFieldMetadataOfType } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-flat-field-metadata-of-type.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type FlatRowLevelPermissionPredicate } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate.type';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

export type RecordAccessRoleMemberMap = ReadonlyMap<string, readonly string[]>;

export const isRecordAccessRoleMemberField = ({
  field,
  workspaceMemberObjectMetadataId,
}: {
  field: OrmFlatFieldMetadata;
  workspaceMemberObjectMetadataId?: string;
}): boolean =>
  isDefined(workspaceMemberObjectMetadataId) &&
  isFlatFieldMetadataOfType(field, FieldMetadataType.RELATION) &&
  field.isActive !== false &&
  field.settings?.relationType === RelationType.MANY_TO_ONE &&
  field.relationTargetObjectMetadataId === workspaceMemberObjectMetadataId;

export const isRecordAccessRoleOperand = (
  operand: RowLevelPermissionPredicateOperand,
): boolean =>
  operand === RowLevelPermissionPredicateOperand.IS ||
  operand === RowLevelPermissionPredicateOperand.IS_NOT;

export const getReferencedRecordAccessRoleIds = ({
  workspaceId,
  predicates,
  authRoleIds,
  predicateFilter,
}: {
  workspaceId: string;
  predicates: FlatEntityMaps<FlatRowLevelPermissionPredicate>;
  authRoleIds: readonly string[];
  predicateFilter?: (predicate: FlatRowLevelPermissionPredicate) => boolean;
}): string[] => {
  const referenced = new Set<string>();

  if (authRoleIds.length === 0) {
    return [];
  }

  const roleIds = new Set(authRoleIds);

  for (const predicate of Object.values(predicates.byUniversalIdentifier)) {
    if (
      !isDefined(predicate) ||
      isDefined(predicate.deletedAt) ||
      predicate.workspaceId !== workspaceId ||
      !roleIds.has(predicate.roleId) ||
      predicateFilter?.(predicate) === false ||
      !isRecordAccessRoleOperand(predicate.operand)
    ) {
      continue;
    }

    for (const roleId of parseRecordAccessRoleIds(predicate.value) ?? []) {
      referenced.add(roleId);
    }
  }

  return [...referenced];
};

// A request-local snapshot from the primary database, not a separate role
// store or a persistent list of members. Missing role keys distinguish a
// deleted/foreign role from an existing role with no members.
export const loadRecordAccessRoleMemberIds = async ({
  dataSource,
  workspaceId,
  workspaceMemberObjectMetadata,
  roleIds,
  includeAllRoles = false,
}: {
  dataSource: Pick<DataSource, 'query'>;
  workspaceId: string;
  workspaceMemberObjectMetadata?: FlatObjectMetadata;
  roleIds: readonly string[];
  includeAllRoles?: boolean;
}): Promise<RecordAccessRoleMemberMap> => {
  if (
    roleIds.length === 0 ||
    !isDefined(workspaceMemberObjectMetadata) ||
    workspaceMemberObjectMetadata.workspaceId !== workspaceId ||
    workspaceMemberObjectMetadata.nameSingular !== 'workspaceMember'
  ) {
    return new Map();
  }

  const memberTable = [
    getWorkspaceSchemaName(workspaceId),
    computeObjectTargetTable(workspaceMemberObjectMetadata),
  ]
    .map(escapeIdentifier)
    .join('.');

  const rows: { roleId: string; memberId: string | null }[] =
    await dataSource.query(
      `SELECT r.id AS "roleId", m.id AS "memberId"
      FROM core."role" r
      LEFT JOIN core."roleTarget" rt
        ON rt."roleId" = r.id AND rt."workspaceId" = r."workspaceId"
        AND r.id = ANY($2::uuid[])
      LEFT JOIN core."userWorkspace" uw
        ON uw.id = rt."userWorkspaceId"
        AND uw."workspaceId" = r."workspaceId"
        AND uw."deletedAt" IS NULL
      LEFT JOIN ${memberTable} m
        ON m."userId" = uw."userId" AND m."deletedAt" IS NULL
      WHERE r."workspaceId" = $1${includeAllRoles ? '' : ' AND r.id = ANY($2::uuid[])'}`,
      [workspaceId, roleIds],
    );

  const byRole = new Map<string, Set<string>>();

  for (const { roleId, memberId } of rows) {
    const members = byRole.get(roleId) ?? new Set<string>();

    if (isDefined(memberId)) {
      members.add(memberId);
    }

    byRole.set(roleId, members);
  }

  return new Map<string, readonly string[]>(
    [...byRole].map(([roleId, members]) => [roleId, [...members]]),
  );
};

export const resolveRecordAccessRoleMemberIds = (
  roleIds: string[],
  membersByRole: RecordAccessRoleMemberMap | undefined,
): string[] | undefined => {
  const members = new Set<string>();

  for (const roleId of roleIds) {
    const roleMembers = membersByRole?.get(roleId);

    // In particular, a missing role must never broaden a negative predicate.
    if (!isDefined(roleMembers)) {
      return undefined;
    }

    for (const memberId of roleMembers) {
      members.add(memberId);
    }
  }

  return members.size > 0 ? [...members] : undefined;
};
