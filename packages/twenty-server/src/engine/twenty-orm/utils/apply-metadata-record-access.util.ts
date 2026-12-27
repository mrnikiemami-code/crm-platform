import { randomBytes } from 'node:crypto';
import { env } from 'node:process';

import { isDefined, isPlainObject } from 'twenty-shared/utils';

import {
  PermissionsException,
  PermissionsExceptionCode,
  PermissionsExceptionMessage,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type SqlCondition } from 'src/engine/twenty-orm/types/row-access-policy.type';
import {
  normalizeRecordAccessUuid,
  type MetadataRecordAccess,
  type MetadataRecordAccessCondition,
} from 'src/engine/twenty-orm/utils/resolve-metadata-record-access.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

export const getTestWorkspaceRecordAccessRules = (
  workspaceId: string,
): unknown => {
  const mapping = env.RECORD_ACCESS_TEST_MAPPING;

  if (env.NODE_ENV !== 'test' || !isDefined(mapping)) {
    return undefined;
  }

  try {
    const workspaceRules: unknown = JSON.parse(mapping);

    return isPlainObject(workspaceRules)
      ? Object.prototype.hasOwnProperty.call(workspaceRules, workspaceId)
        ? (workspaceRules[workspaceId] ?? false)
        : undefined
      : false;
  } catch {
    return false;
  }
};

export const renderMetadataRecordAccessCondition = (
  condition: MetadataRecordAccessCondition,
  tableAlias: string,
  writtenColumns?: Record<string, unknown>,
): SqlCondition => {
  const table = escapeIdentifier(tableAlias);
  const parameterPrefix = `metadataRecordAccess_${randomBytes(5).toString('hex')}`;
  const parameters: Record<string, string | boolean> = {};
  let parameterIndex = 0;

  const render = (node: MetadataRecordAccessCondition): string => {
    if (node.kind !== 'equals') {
      return `(${node.conditions.map(render).join(node.kind === 'and' ? ' AND ' : ' OR ')})`;
    }

    if (
      isDefined(writtenColumns) &&
      Object.prototype.hasOwnProperty.call(writtenColumns, node.columnName)
    ) {
      return matchesCondition(node, writtenColumns) ? 'TRUE' : 'FALSE';
    }

    const parameterName = `${parameterPrefix}_${parameterIndex++}`;

    parameters[parameterName] = node.value;

    return `${table}.${escapeIdentifier(node.columnName)} = :${parameterName}`;
  };

  return { sql: render(condition), parameters };
};

const matchesCondition = (
  condition: MetadataRecordAccessCondition,
  record: Record<string, unknown>,
): boolean => {
  if (condition.kind === 'equals') {
    const value = record[condition.columnName];

    return (
      (condition.isUuid ? normalizeRecordAccessUuid(value) : value) ===
      condition.value
    );
  }

  return condition.kind === 'and'
    ? condition.conditions.every((child) => matchesCondition(child, record))
    : condition.conditions.some((child) => matchesCondition(child, record));
};

export const throwMetadataRecordAccessDenied = (): never => {
  throw new PermissionsException(
    PermissionsExceptionMessage.PERMISSION_DENIED,
    PermissionsExceptionCode.PERMISSION_DENIED,
  );
};

export const validateMetadataRecordAccessWrites = (
  access: MetadataRecordAccess,
  records: Record<string, unknown>[],
): void => {
  if (
    access.kind === 'denied' ||
    (access.kind === 'restricted' &&
      records.some((record) => !matchesCondition(access.condition, record)))
  ) {
    throwMetadataRecordAccessDenied();
  }
};
