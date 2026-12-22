import { randomBytes } from 'node:crypto';

import { isDefined } from 'twenty-shared/utils';

import { type EntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';
import { getEntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
import {
  type AnchorAdmission,
  resolveAdmittedAnchorUniversalIdentifiers,
  resolveAnchorAdmissionForOperation,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/resolve-admitted-anchor-universal-identifiers.util';
import {
  type RowAccessPolicy,
  type RowAccessPolicyContext,
  type RowAccessPolicyTarget,
  type SqlCondition,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { combineSqlConditions } from 'src/engine/twenty-orm/utils/combine-sql-conditions.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

const ALWAYS_FALSE_SQL = '1=0';

type ScopedConditionArgs = {
  context: RowAccessPolicyContext;
  index: EntityPermissionScopeIndex;
  tableAlias: string;
  objectMetadataId: string;
  admission: AnchorAdmission;
};

const buildAnchorParameter = (
  args: Omit<ScopedConditionArgs, 'tableAlias' | 'objectMetadataId'>,
): { parameterName: string; parameters: Record<string, string[]> } => {
  const parameterName = `entityPermissionScopeAnchors_${randomBytes(5).toString('hex')}`;

  return {
    parameterName,
    parameters: {
      [parameterName]: resolveAdmittedAnchorUniversalIdentifiers({
        objectsPermissions: args.context.subject.objectsPermissions,
        flatObjectMetadataMaps: args.context.environment.flatObjectMetadataMaps,
        index: args.index,
        admission: args.admission,
      }),
    },
  };
};

// Returns undefined when the object is not scoped, and an always-false
// condition when its binding or registry configuration is not valid
const buildScopedObjectCondition = (
  args: ScopedConditionArgs,
): SqlCondition | undefined => {
  const { context, index, tableAlias, objectMetadataId } = args;
  const boundObject = index.boundObjectByObjectMetadataId.get(objectMetadataId);
  const registry = index.registryByObjectMetadataId.get(objectMetadataId);
  const escapedAlias = escapeIdentifier(tableAlias);

  if (boundObject?.kind === 'invalid' || registry?.kind === 'invalid') {
    return { sql: ALWAYS_FALSE_SQL, parameters: {} };
  }

  if (registry?.kind === 'registry') {
    const { parameterName, parameters } = buildAnchorParameter(args);

    return {
      sql: `${escapedAlias}.${escapeIdentifier(registry.anchorColumnName)} = ANY(:${parameterName})`,
      parameters,
    };
  }

  if (boundObject?.kind !== 'bound') {
    return undefined;
  }

  const boundRegistry = index.registryByObjectMetadataId.get(
    boundObject.registryObjectMetadataId,
  );

  if (boundRegistry?.kind !== 'registry') {
    return { sql: ALWAYS_FALSE_SQL, parameters: {} };
  }

  const { parameterName, parameters } = buildAnchorParameter(args);
  const scopeColumn = `${escapedAlias}.${escapeIdentifier(boundObject.scopeJoinColumnName)}`;
  const registryAlias = escapeIdentifier(`${tableAlias}_epiScope`);
  const registryTableExpression = context.environment.resolveTableExpression(
    boundObject.registryObjectMetadataId,
  );

  return {
    sql: `${scopeColumn} IS NOT NULL AND EXISTS (SELECT 1 FROM ${registryTableExpression} AS ${registryAlias} WHERE ${registryAlias}."id" = ${scopeColumn} AND ${registryAlias}."deletedAt" IS NULL AND ${registryAlias}.${escapeIdentifier(boundRegistry.anchorColumnName)} = ANY(:${parameterName}))`,
    parameters,
  };
};

const buildReferenceConditions = ({
  context,
  index,
  tableAlias,
  objectMetadataId,
}: Omit<ScopedConditionArgs, 'admission'>): SqlCondition[] =>
  (index.referencesByObjectMetadataId.get(objectMetadataId) ?? []).map(
    (reference) => {
      const referenceColumn = `${escapeIdentifier(tableAlias)}.${escapeIdentifier(reference.joinColumnName)}`;
      const referencedAlias = `${tableAlias}_${reference.joinColumnName}_epiRef`;
      const referencedCondition = buildScopedObjectCondition({
        context,
        index,
        tableAlias: referencedAlias,
        objectMetadataId: reference.targetObjectMetadataId,
        admission: 'read',
      });

      if (!isDefined(referencedCondition)) {
        return { sql: 'TRUE', parameters: {} };
      }

      const escapedReferencedAlias = escapeIdentifier(referencedAlias);

      return {
        sql: `${referenceColumn} IS NULL OR EXISTS (SELECT 1 FROM ${context.environment.resolveTableExpression(reference.targetObjectMetadataId)} AS ${escapedReferencedAlias} WHERE ${escapedReferencedAlias}."id" = ${referenceColumn} AND (${referencedCondition.sql}))`,
        parameters: referencedCondition.parameters,
      };
    },
  );

export const buildEntityPermissionScopeGate = ({
  context,
  target,
}: {
  context: RowAccessPolicyContext;
  target: RowAccessPolicyTarget;
}): RowAccessPolicy => {
  const index = getEntityPermissionScopeIndex({
    flatObjectMetadataMaps: context.environment.flatObjectMetadataMaps,
    flatFieldMetadataMaps: context.environment.flatFieldMetadataMaps,
  });
  const objectMetadataId = target.flatObjectMetadata.id;

  if (
    index.boundObjectByObjectMetadataId.get(objectMetadataId)?.kind ===
      'invalid' ||
    index.registryByObjectMetadataId.get(objectMetadataId)?.kind === 'invalid'
  ) {
    return { kind: 'denied' };
  }

  const conditions = [
    buildScopedObjectCondition({
      context,
      index,
      tableAlias: target.tableAlias,
      objectMetadataId,
      admission: resolveAnchorAdmissionForOperation(target.operationType),
    }),
    ...buildReferenceConditions({
      context,
      index,
      tableAlias: target.tableAlias,
      objectMetadataId,
    }),
  ].filter(isDefined);

  if (conditions.length === 0) {
    return { kind: 'open' };
  }

  return { kind: 'gated', condition: combineSqlConditions(conditions) };
};
