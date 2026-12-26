import { env } from 'node:process';

import { isString } from '@sniptt/guards';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, RelationType } from 'twenty-shared/types';
import {
  isDefined,
  isMatchingUUIDFilter,
  isPlainObject,
  isValidUuid,
} from 'twenty-shared/utils';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { isFlatFieldMetadataOfType } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-flat-field-metadata-of-type.util';
import {
  PermissionsException,
  PermissionsExceptionCode,
  PermissionsExceptionMessage,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';
import { resolveRoleIdsFromAuthContext } from 'src/engine/twenty-orm/utils/resolve-role-ids-from-auth-context.util';

export const COMPANY_OWNER_COLUMN = 'accountOwnerId';

export type CompanyRecordAccess =
  | { kind: 'off' | 'all' | 'denied' }
  | { kind: 'own'; workspaceMemberId: string };

const normalizeUuid = (value: unknown) =>
  isString(value) && isValidUuid(value) ? value.toLowerCase() : undefined;

export const resolveCompanyRecordAccess = ({
  authContext,
  internalContext,
  objectMetadata,
  testMapping,
}: {
  authContext: WorkspaceAuthContext;
  internalContext: Pick<
    WorkspaceInternalContext,
    | 'workspaceId'
    | 'flatFieldMetadataMaps'
    | 'flatObjectMetadataMaps'
    | 'userWorkspaceRoleMap'
    | 'apiKeyRoleMap'
  >;
  objectMetadata: FlatObjectMetadata;
  testMapping: unknown;
}): CompanyRecordAccess => {
  if (
    !isDefined(testMapping) ||
    objectMetadata.universalIdentifier !==
      STANDARD_OBJECTS.company.universalIdentifier ||
    authContext.type === 'system'
  ) {
    return { kind: 'off' };
  }

  if (!isPlainObject(testMapping)) {
    return { kind: 'denied' };
  }

  const { workspaceId } = internalContext;

  if (!Object.prototype.hasOwnProperty.call(testMapping, workspaceId)) {
    return { kind: 'off' };
  }

  const roleModes = testMapping[workspaceId];

  if (
    !isPlainObject(roleModes) ||
    !isDefined(normalizeUuid(workspaceId)) ||
    authContext.workspace.id !== workspaceId ||
    objectMetadata.workspaceId !== workspaceId ||
    authContext.type === 'pendingActivationUser'
  ) {
    return { kind: 'denied' };
  }

  const ownerField =
    internalContext.flatFieldMetadataMaps.byUniversalIdentifier[
      STANDARD_OBJECTS.company.fields.accountOwner.universalIdentifier
    ];
  const workspaceMemberObject =
    internalContext.flatObjectMetadataMaps.byUniversalIdentifier[
      STANDARD_OBJECTS.workspaceMember.universalIdentifier
    ];

  if (
    !isDefined(ownerField) ||
    !isFlatFieldMetadataOfType(ownerField, FieldMetadataType.RELATION) ||
    ownerField.workspaceId !== workspaceId ||
    ownerField.objectMetadataId !== objectMetadata.id ||
    !objectMetadata.fieldIds.includes(ownerField.id) ||
    !ownerField.isActive ||
    ownerField.name !== 'accountOwner' ||
    ownerField.settings?.joinColumnName !== COMPANY_OWNER_COLUMN ||
    ownerField.settings.relationType !== RelationType.MANY_TO_ONE ||
    !isDefined(workspaceMemberObject) ||
    workspaceMemberObject.workspaceId !== workspaceId ||
    ownerField.relationTargetObjectMetadataId !== workspaceMemberObject.id
  ) {
    return { kind: 'denied' };
  }

  if (
    authContext.type === 'user' &&
    (!normalizeUuid(authContext.userWorkspaceId) ||
      !normalizeUuid(authContext.user?.id))
  ) {
    return { kind: 'denied' };
  }

  const roleIds = resolveRoleIdsFromAuthContext({
    authContext,
    userWorkspaceRoleMap: internalContext.userWorkspaceRoleMap,
    apiKeyRoleMap: internalContext.apiKeyRoleMap,
  });
  let requiresOwner = false;

  if (roleIds.length === 0) {
    return { kind: 'denied' };
  }

  for (const roleId of roleIds) {
    if (
      !normalizeUuid(roleId) ||
      !Object.prototype.hasOwnProperty.call(roleModes, roleId)
    ) {
      return { kind: 'denied' };
    }

    switch (roleModes[roleId]) {
      case 'ALL':
        break;
      case 'OWN':
        requiresOwner = true;
        break;
      default:
        return { kind: 'denied' };
    }
  }

  if (!requiresOwner) {
    return { kind: 'all' };
  }

  if (authContext.type !== 'user') {
    return { kind: 'denied' };
  }

  const workspaceMemberId = normalizeUuid(authContext.workspaceMemberId);

  return isDefined(workspaceMemberId) &&
    workspaceMemberId === normalizeUuid(authContext.workspaceMember?.id)
    ? { kind: 'own', workspaceMemberId }
    : { kind: 'denied' };
};

export const getCompanyRecordAccessTestMapping = (): unknown => {
  if (
    env.NODE_ENV !== 'test' ||
    !isDefined(env.COMPANY_RECORD_ACCESS_TEST_MAPPING)
  ) {
    return undefined;
  }

  try {
    return JSON.parse(env.COMPANY_RECORD_ACCESS_TEST_MAPPING) ?? false;
  } catch {
    return false;
  }
};

export const validateCompanyRecordAccessWrites = (
  access: CompanyRecordAccess,
  records: Record<string, unknown>[],
): void => {
  if (
    access.kind === 'denied' ||
    (access.kind === 'own' &&
      records.some((record) => {
        const ownerId = normalizeUuid(record[COMPANY_OWNER_COLUMN]);

        return (
          !isDefined(ownerId) ||
          !isMatchingUUIDFilter({
            uuidFilter: { eq: access.workspaceMemberId },
            value: ownerId,
          })
        );
      }))
  ) {
    throw new PermissionsException(
      PermissionsExceptionMessage.PERMISSION_DENIED,
      PermissionsExceptionCode.PERMISSION_DENIED,
    );
  }
};
