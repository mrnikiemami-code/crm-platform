import { type RecordGqlOperationFilter } from 'twenty-shared/types';

import { isUserAuthContext } from 'src/engine/core-modules/auth/guards/is-user-auth-context.guard';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';
import { UNSATISFIABLE_RECORD_FILTER } from 'src/engine/twenty-orm/constants/unsatisfiable-record-filter.constant';
import { buildRowLevelPermissionRecordFilter } from 'src/engine/twenty-orm/utils/independent-record-access/build-row-level-permission-record-filter.util';
import { resolveRoleIdsFromAuthContext } from 'src/engine/twenty-orm/utils/resolve-role-ids-from-auth-context.util';

export const resolveRowLevelPermissionRecordFilter = ({
  internalContext,
  authContext,
  objectMetadata,
}: {
  internalContext: Pick<
    WorkspaceInternalContext,
    | 'workspaceId'
    | 'flatRowLevelPermissionPredicateMaps'
    | 'flatRowLevelPermissionPredicateGroupMaps'
    | 'flatFieldMetadataMaps'
    | 'userWorkspaceRoleMap'
    | 'recordAccessRoleMemberIdsByRoleId'
    | 'apiKeyRoleMap'
    | 'objectIdByNameSingular'
  >;
  authContext: WorkspaceAuthContext;
  objectMetadata: FlatObjectMetadata;
}): RecordGqlOperationFilter | null => {
  if (
    authContext.workspace.id !== internalContext.workspaceId ||
    objectMetadata.workspaceId !== internalContext.workspaceId
  ) {
    return UNSATISFIABLE_RECORD_FILTER;
  }

  const memberObjectId = internalContext.objectIdByNameSingular.workspaceMember;

  return buildRowLevelPermissionRecordFilter({
    flatRowLevelPermissionPredicateMaps:
      internalContext.flatRowLevelPermissionPredicateMaps,
    flatRowLevelPermissionPredicateGroupMaps:
      internalContext.flatRowLevelPermissionPredicateGroupMaps,
    flatFieldMetadataMaps: internalContext.flatFieldMetadataMaps,
    objectMetadata,
    roleIds: resolveRoleIdsFromAuthContext({
      authContext,
      userWorkspaceRoleMap: internalContext.userWorkspaceRoleMap,
      apiKeyRoleMap: internalContext.apiKeyRoleMap,
    }),
    // Without the member object id a dynamic field's owner cannot be verified.
    workspaceMember:
      memberObjectId && isUserAuthContext(authContext)
        ? authContext.workspaceMember
        : undefined,
    workspaceMemberObjectMetadataId: memberObjectId,
    recordAccessRoleMemberIdsByRoleId:
      internalContext.recordAccessRoleMemberIdsByRoleId,
  });
};
