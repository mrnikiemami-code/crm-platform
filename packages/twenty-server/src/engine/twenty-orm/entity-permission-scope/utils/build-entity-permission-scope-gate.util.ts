import { randomBytes } from 'node:crypto';

import { isDefined } from 'twenty-shared/utils';

import { type EntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';
import {
  getEntityPermissionScopeIndex,
  isEntityPermissionScopeDenied,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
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

// Nested reference checks stop here and only admit empty references
const MAX_ENTITY_PERMISSION_SCOPE_REFERENCE_DEPTH = 3;

type ScopedConditionArgs = {
  context: RowAccessPolicyContext;
  index: EntityPermissionScopeIndex;
  tableAlias: string;
  objectMetadataId: string;
  admission: AnchorAdmission;
};

export type BuildReferencedPolicy = (
  target: RowAccessPolicyTarget,
) => RowAccessPolicy;

const buildAnchorParameter = (
  args: Omit<ScopedConditionArgs, 'tableAlias' | 'objectMetadataId'>,
  registryObjectMetadataId: string,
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
        registryObjectMetadataId,
      }),
    },
  };
};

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
    const { parameterName, parameters } = buildAnchorParameter(
      args,
      registry.objectMetadataId,
    );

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

  const { parameterName, parameters } = buildAnchorParameter(
    args,
    boundRegistry.objectMetadataId,
  );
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

// A reference to a scoped record is readable only while the referenced row
// is live and passes its own complete row policy for this subject; writes
// only reach rows whose scoped references are empty, so pre-linked rows
// can be neither changed nor detached
const buildReferenceConditions = ({
  context,
  index,
  target,
  buildReferencedPolicy,
}: {
  context: RowAccessPolicyContext;
  index: EntityPermissionScopeIndex;
  target: RowAccessPolicyTarget;
  buildReferencedPolicy: BuildReferencedPolicy;
}): SqlCondition[] =>
  (
    index.referencesByObjectMetadataId.get(target.flatObjectMetadata.id) ?? []
  ).map((reference) => {
    const referenceColumn = `${escapeIdentifier(target.tableAlias)}.${escapeIdentifier(reference.joinColumnName)}`;
    const emptyReference = {
      sql: `${referenceColumn} IS NULL`,
      parameters: {},
    };
    const referencedUniversalIdentifier =
      context.environment.flatObjectMetadataMaps.universalIdentifierById[
        reference.targetObjectMetadataId
      ];
    const referencedObject = isDefined(referencedUniversalIdentifier)
      ? context.environment.flatObjectMetadataMaps.byUniversalIdentifier[
          referencedUniversalIdentifier
        ]
      : undefined;

    if (
      target.operationType !== 'select' ||
      target.depth >= MAX_ENTITY_PERMISSION_SCOPE_REFERENCE_DEPTH ||
      !isDefined(referencedObject)
    ) {
      return emptyReference;
    }

    const referencedAlias = `${target.tableAlias}_${reference.joinColumnName}_epiRef`;
    const referencedPolicy = buildReferencedPolicy({
      tableAlias: referencedAlias,
      flatObjectMetadata: referencedObject,
      operationType: 'select',
      depth: target.depth + 1,
    });

    if (referencedPolicy.kind === 'denied') {
      return emptyReference;
    }

    const escapedReferencedAlias = escapeIdentifier(referencedAlias);
    const referencedRowCondition =
      referencedPolicy.kind === 'gated'
        ? ` AND (${referencedPolicy.condition.sql})`
        : '';

    return {
      sql: `${referenceColumn} IS NULL OR EXISTS (SELECT 1 FROM ${context.environment.resolveTableExpression(reference.targetObjectMetadataId)} AS ${escapedReferencedAlias} WHERE ${escapedReferencedAlias}."id" = ${referenceColumn} AND ${escapedReferencedAlias}."deletedAt" IS NULL${referencedRowCondition})`,
      parameters:
        referencedPolicy.kind === 'gated'
          ? referencedPolicy.condition.parameters
          : {},
    };
  });

export const buildEntityPermissionScopeGate = ({
  context,
  target,
  buildReferencedPolicy,
}: {
  context: RowAccessPolicyContext;
  target: RowAccessPolicyTarget;
  buildReferencedPolicy: BuildReferencedPolicy;
}): RowAccessPolicy => {
  const index = getEntityPermissionScopeIndex({
    flatObjectMetadataMaps: context.environment.flatObjectMetadataMaps,
    flatFieldMetadataMaps: context.environment.flatFieldMetadataMaps,
    declaration: context.environment.entityPermissionScopeDeclaration,
  });

  if (isEntityPermissionScopeDenied(index, target.flatObjectMetadata)) {
    return { kind: 'denied' };
  }

  const conditions = [
    buildScopedObjectCondition({
      context,
      index,
      tableAlias: target.tableAlias,
      objectMetadataId: target.flatObjectMetadata.id,
      admission: resolveAnchorAdmissionForOperation(target.operationType),
    }),
    ...buildReferenceConditions({
      context,
      index,
      target,
      buildReferencedPolicy,
    }),
  ].filter(isDefined);

  if (conditions.length === 0) {
    return { kind: 'open' };
  }

  return { kind: 'gated', condition: combineSqlConditions(conditions) };
};
