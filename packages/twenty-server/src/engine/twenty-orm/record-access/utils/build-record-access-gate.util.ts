import { isDefined, isNonEmptyArray } from 'twenty-shared/utils';
import { type RecordAccessPolicy } from 'twenty-shared/types';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { RECORD_ACCESS_LIMITS } from 'src/engine/twenty-orm/record-access/constants/record-access-limits.constant';
import { buildImplicitInheritedRecordAccessPolicy } from 'src/engine/twenty-orm/record-access/utils/build-implicit-inherited-record-access-policy.util';
import {
  RECORD_ACCESS_FALSE_SQL,
  RECORD_ACCESS_TRUE_SQL,
  type RecordAccessCompileState,
  combineRecordAccessConditions,
  compileRecordAccessRuleSet,
} from 'src/engine/twenty-orm/record-access/utils/compile-record-access-path.util';
import { resolveRecordAccessRuntimeStep } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-runtime-step.util';
import { resolveRecordAccessScopeForOperation } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-scope-for-operation.util';
import {
  type RowAccessPolicy,
  type RowAccessPolicyContext,
  type RowAccessPolicyTarget,
} from 'src/engine/twenty-orm/types/row-access-policy.type';

export type RecordAccessGateInput = {
  context: RowAccessPolicyContext;
  target: RowAccessPolicyTarget;
  buildReferencedPolicy: (target: RowAccessPolicyTarget) => RowAccessPolicy;
  visitedObjectMetadataIds: ReadonlySet<string>;
};

// the implicit policy only restricts while at least one parent is restricted
const isEveryImplicitParentOpen = (
  input: RecordAccessGateInput,
  policy: RecordAccessPolicy,
  visitedObjectMetadataIds: ReadonlySet<string>,
): boolean => {
  if (policy.read === 'all') {
    return true;
  }

  const parentFlatObjectMetadatas = policy.read.rules.flatMap(
    (rule): FlatObjectMetadata[] =>
      rule.kind === 'inherit'
        ? resolveRecordAccessRuntimeStep({
            fieldUniversalIdentifier: rule.path[0].fieldUniversalIdentifier,
            flatObjectMetadata: input.target.flatObjectMetadata,
            flatFieldMetadataMaps:
              input.context.environment.flatFieldMetadataMaps,
            flatObjectMetadataMaps:
              input.context.environment.flatObjectMetadataMaps,
          }).map((branch) => branch.targetFlatObjectMetadata)
        : [],
  );

  return parentFlatObjectMetadatas.every(
    (parentFlatObjectMetadata) =>
      input.buildReferencedPolicy({
        tableAlias: 'record_access_probe',
        flatObjectMetadata: parentFlatObjectMetadata,
        operationType: 'select',
        depth: input.target.depth + 1,
        visitedObjectMetadataIds,
      }).kind === 'open',
  );
};

const resolvePolicies = (
  input: RecordAccessGateInput,
  visitedObjectMetadataIds: ReadonlySet<string>,
): { policies: (RecordAccessPolicy | null)[]; isImplicit: boolean } => {
  const explicitPolicies =
    input.context.subject.objectsPermissions?.[
      input.target.flatObjectMetadata.id
    ]?.recordAccessPolicies;

  if (isNonEmptyArray(explicitPolicies)) {
    return { policies: explicitPolicies, isImplicit: false };
  }

  if (!isDefined(input.context.subject.objectsPermissions)) {
    return { policies: [], isImplicit: false };
  }

  const implicitPolicy = buildImplicitInheritedRecordAccessPolicy(
    input.target.flatObjectMetadata,
  );

  if (
    !isDefined(implicitPolicy) ||
    isEveryImplicitParentOpen(input, implicitPolicy, visitedObjectMetadataIds)
  ) {
    return { policies: [], isImplicit: true };
  }

  return { policies: [implicitPolicy], isImplicit: true };
};

export const buildRecordAccessGate = (
  input: RecordAccessGateInput,
): RowAccessPolicy => {
  const { target } = input;
  const objectMetadataId = target.flatObjectMetadata.id;

  if (input.visitedObjectMetadataIds.has(objectMetadataId)) {
    return { kind: 'denied' };
  }

  const visitedObjectMetadataIds = new Set([
    ...input.visitedObjectMetadataIds,
    objectMetadataId,
  ]);

  if (
    visitedObjectMetadataIds.size >
    RECORD_ACCESS_LIMITS.maxInheritanceDepth + 1
  ) {
    return { kind: 'denied' };
  }

  const { policies, isImplicit } = resolvePolicies(
    input,
    visitedObjectMetadataIds,
  );

  if (policies.length === 0) {
    return { kind: 'open' };
  }

  const state: RecordAccessCompileState = {
    context: input.context,
    target,
    buildReferencedPolicy: input.buildReferencedPolicy,
    visitedObjectMetadataIds,
    parameters: {},
    subqueryCount: 0,
    maxSubqueryCount: isImplicit
      ? Number.POSITIVE_INFINITY
      : RECORD_ACCESS_LIMITS.maxSubqueriesPerPolicy,
  };

  const conditions = policies.map((policy) => {
    if (!isDefined(policy)) {
      return RECORD_ACCESS_FALSE_SQL;
    }

    const scope = resolveRecordAccessScopeForOperation({
      policy,
      operationType: target.operationType,
    });

    return scope === 'all'
      ? RECORD_ACCESS_TRUE_SQL
      : compileRecordAccessRuleSet(state, scope);
  });

  const sql = combineRecordAccessConditions(conditions, 'AND');

  if (sql === RECORD_ACCESS_TRUE_SQL) {
    return { kind: 'open' };
  }

  if (sql === RECORD_ACCESS_FALSE_SQL) {
    return { kind: 'denied' };
  }

  return { kind: 'gated', condition: { sql, parameters: state.parameters } };
};
