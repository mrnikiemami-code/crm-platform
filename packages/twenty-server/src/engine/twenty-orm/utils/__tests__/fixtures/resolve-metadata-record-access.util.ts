import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, RelationType } from 'twenty-shared/types';
import { isDefined, isPlainObject, isValidUuid } from 'twenty-shared/utils';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { isFlatFieldMetadataOfType } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-flat-field-metadata-of-type.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';
import { resolveRoleIdsFromAuthContext } from 'src/engine/twenty-orm/utils/resolve-role-ids-from-auth-context.util';

const MAX_POLICY_DEPTH = 16;
const MAX_POLICY_NODES = 128;

type RecordAccessValue = string | boolean;

export type MetadataRecordAccessCondition =
  | {
      kind: 'equals';
      columnName: string;
      value: RecordAccessValue;
      isUuid: boolean;
    }
  | { kind: 'and' | 'or'; conditions: MetadataRecordAccessCondition[] };

export type MetadataRecordAccess =
  | { kind: 'off' | 'all' | 'denied' }
  | { kind: 'restricted'; condition: MetadataRecordAccessCondition };

type ResolveMetadataRecordAccessArgs = {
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
  workspaceRules: unknown;
  repositoryRoleIds?: string[];
};

export const normalizeRecordAccessUuid = (value: unknown) =>
  typeof value === 'string' && isValidUuid(value)
    ? value.toLowerCase()
    : undefined;

const getOwnEntry = (entries: Record<string, unknown>, key: string) =>
  Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : undefined;

const compileConditions = ({
  authContext,
  internalContext,
  objectMetadata,
}: Omit<ResolveMetadataRecordAccessArgs, 'workspaceRules'>) => {
  const { workspaceId, flatFieldMetadataMaps, flatObjectMetadataMaps } =
    internalContext;
  const workspaceMemberObject =
    flatObjectMetadataMaps.byUniversalIdentifier[
      STANDARD_OBJECTS.workspaceMember.universalIdentifier
    ];
  const workspaceMemberId =
    authContext.type === 'user'
      ? normalizeRecordAccessUuid(authContext.workspaceMemberId)
      : undefined;
  const trustedMemberId =
    authContext.type === 'user' &&
    workspaceMemberId ===
      normalizeRecordAccessUuid(authContext.workspaceMember?.id)
      ? workspaceMemberId
      : undefined;

  let nodeCount = 0;

  const compile = (
    condition: unknown,
    depth = 0,
  ): MetadataRecordAccessCondition | undefined => {
    if (
      ++nodeCount > MAX_POLICY_NODES ||
      depth > MAX_POLICY_DEPTH ||
      !isPlainObject(condition)
    ) {
      return undefined;
    }

    if (condition.kind === 'and' || condition.kind === 'or') {
      if (
        !Array.isArray(condition.conditions) ||
        condition.conditions.length === 0 ||
        condition.conditions.length > MAX_POLICY_NODES
      ) {
        return undefined;
      }

      const conditions: MetadataRecordAccessCondition[] = [];

      for (const child of condition.conditions) {
        const compiled = compile(child, depth + 1);

        if (!isDefined(compiled)) {
          return undefined;
        }

        conditions.push(compiled);
      }

      return { kind: condition.kind, conditions };
    }

    const fieldUniversalIdentifier = normalizeRecordAccessUuid(
      condition.fieldUniversalIdentifier,
    );

    if (
      (condition.kind !== 'equals' && condition.kind !== 'workspaceMember') ||
      !isDefined(fieldUniversalIdentifier)
    ) {
      return undefined;
    }

    const field =
      flatFieldMetadataMaps.byUniversalIdentifier[fieldUniversalIdentifier];

    if (
      !isDefined(field) ||
      !field.isActive ||
      field.workspaceId !== workspaceId ||
      field.objectMetadataId !== objectMetadata.id ||
      !objectMetadata.fieldIds.includes(field.id)
    ) {
      return undefined;
    }

    if (isFlatFieldMetadataOfType(field, FieldMetadataType.RELATION)) {
      const columnName = field.settings?.joinColumnName;
      const value =
        condition.kind === 'workspaceMember'
          ? trustedMemberId
          : normalizeRecordAccessUuid(condition.value);

      if (
        !isDefined(value) ||
        typeof columnName !== 'string' ||
        columnName.length === 0 ||
        field.settings?.relationType !== RelationType.MANY_TO_ONE ||
        (condition.kind === 'workspaceMember' &&
          (!isDefined(workspaceMemberObject) ||
            workspaceMemberObject.workspaceId !== workspaceId ||
            field.relationTargetObjectMetadataId !== workspaceMemberObject.id))
      ) {
        return undefined;
      }

      return { kind: 'equals', columnName, value, isUuid: true };
    }

    if (condition.kind !== 'equals') {
      return undefined;
    }

    const { columnName, value, isUuid } = {
      columnName: field.name,
      value: condition.value,
      isUuid: field.type === FieldMetadataType.UUID,
    };

    if (isUuid) {
      const normalizedValue = normalizeRecordAccessUuid(value);

      return isDefined(normalizedValue)
        ? { kind: 'equals', columnName, value: normalizedValue, isUuid: true }
        : undefined;
    }

    if (
      (field.type === FieldMetadataType.TEXT && typeof value === 'string') ||
      (field.type === FieldMetadataType.BOOLEAN && typeof value === 'boolean')
    ) {
      return { kind: 'equals', columnName, value, isUuid: false };
    }

    return undefined;
  };

  return compile;
};

export const resolveMetadataRecordAccess = ({
  workspaceRules,
  repositoryRoleIds = [],
  ...context
}: ResolveMetadataRecordAccessArgs): MetadataRecordAccess => {
  const { authContext, internalContext, objectMetadata } = context;

  if (
    !isDefined(workspaceRules) ||
    (authContext.type === 'system' && repositoryRoleIds.length === 0)
  ) {
    return { kind: 'off' };
  }

  if (!isPlainObject(workspaceRules)) {
    return { kind: 'denied' };
  }

  const objectRules = getOwnEntry(
    workspaceRules,
    objectMetadata.universalIdentifier,
  );

  if (objectRules === undefined) {
    return { kind: 'off' };
  }

  if (
    !isPlainObject(objectRules) ||
    authContext.workspace.id !== internalContext.workspaceId ||
    objectMetadata.workspaceId !== internalContext.workspaceId ||
    authContext.type === 'pendingActivationUser'
  ) {
    return { kind: 'denied' };
  }

  const authRoleIds = resolveRoleIdsFromAuthContext({
    authContext,
    userWorkspaceRoleMap: internalContext.userWorkspaceRoleMap,
    apiKeyRoleMap: internalContext.apiKeyRoleMap,
  });
  const roleIds = new Set([...authRoleIds, ...repositoryRoleIds]);

  if (roleIds.size === 0) {
    return { kind: 'denied' };
  }

  const compile = compileConditions(context);
  const conditions: MetadataRecordAccessCondition[] = [];
  let hasRule = false;

  for (const roleId of roleIds) {
    const rule = getOwnEntry(objectRules, roleId);

    if (rule === undefined) {
      continue;
    }

    hasRule = true;

    if (rule === 'ALL') {
      continue;
    }

    const condition =
      isPlainObject(rule) && rule.mode === 'OWN'
        ? compile({ ...rule, kind: 'workspaceMember' })
        : isPlainObject(rule) && rule.mode === 'FILTER'
          ? compile(rule.condition)
          : undefined;

    if (!isDefined(condition)) {
      return { kind: 'denied' };
    }

    conditions.push(condition);
  }

  if (conditions.length === 0) {
    return { kind: hasRule ? 'all' : 'off' };
  }

  return {
    kind: 'restricted',
    condition:
      conditions.length === 1 ? conditions[0] : { kind: 'and', conditions },
  };
};
