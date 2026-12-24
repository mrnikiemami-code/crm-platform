import { isDefined, isNonEmptyArray } from 'twenty-shared/utils';
import {
  type RecordAccessPolicy,
  type RecordAccessRule,
} from 'twenty-shared/types';

import { RECORD_ACCESS_LIMITS } from 'src/engine/twenty-orm/record-access/constants/record-access-limits.constant';
import { resolveImplicitInheritedRecordAccessPolicy } from 'src/engine/twenty-orm/record-access/utils/build-implicit-inherited-record-access-policy.util';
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
  type RecordAccessEvaluation,
  type RowAccessPolicy,
  type RowAccessPolicyContext,
  type RowAccessPolicyTarget,
} from 'src/engine/twenty-orm/types/row-access-policy.type';

export type RecordAccessGateInput = {
  context: RowAccessPolicyContext;
  target: RowAccessPolicyTarget;
  buildReferencedPolicy: (
    target: RowAccessPolicyTarget,
    evaluation?: RecordAccessEvaluation,
  ) => RowAccessPolicy;
  // evaluation of the root record, shared by every referenced policy of the
  // same query: the budget is spent once across the whole tree
  visitedObjectMetadataIds: ReadonlySet<string>;
  evaluation: RecordAccessEvaluation;
};

export const createRecordAccessEvaluation = (): RecordAccessEvaluation => ({
  subqueryCount: 0,
  maxSubqueryCount: RECORD_ACCESS_LIMITS.maxSubqueriesPerEvaluation,
  isExhausted: false,
});

// mirrors resolveImplicitInheritedRecordAccessPolicy: one rule set over every
// declared parent plus the creator exception, whose guard is compiled by
// compileEmptyInheritLinks so an orphan record keeps its native creator access
const buildImplicitRestriction = (
  parentFieldUniversalIdentifiers: string[],
): RecordAccessPolicy => ({
  version: 1,
  read: {
    match: 'any',
    rules: [
      ...parentFieldUniversalIdentifiers.map(
        (fieldUniversalIdentifier): RecordAccessRule => ({
          kind: 'inherit',
          path: [{ fieldUniversalIdentifier }],
        }),
      ),
      { kind: 'creator' } satisfies RecordAccessRule,
    ],
  },
});

// an expected parent field is only trusted once it strictly resolves to a live
// relation whose target object is known; anything else is broken metadata,
// never an absent parent
const isParentFieldResolved = (
  input: RecordAccessGateInput,
  fieldUniversalIdentifier: string,
): boolean => {
  const resolution = resolveRecordAccessRuntimeStep({
    fieldUniversalIdentifier,
    flatObjectMetadata: input.target.flatObjectMetadata,
    flatFieldMetadataMaps: input.context.environment.flatFieldMetadataMaps,
    flatObjectMetadataMaps: input.context.environment.flatObjectMetadataMaps,
  });

  return resolution.kind === 'resolved' && resolution.branches.length > 0;
};

const areParentFieldsResolved = (
  input: RecordAccessGateInput,
  parentFieldUniversalIdentifiers: string[],
): boolean =>
  parentFieldUniversalIdentifiers.every((fieldUniversalIdentifier) =>
    isParentFieldResolved(input, fieldUniversalIdentifier),
  );

// an object that follows its parents is restricted by them through a separate
// AND condition, so an explicit policy, even an "all" one, never lifts it
export const resolveParentFieldUniversalIdentifiers = (
  input: RecordAccessGateInput,
): string[] | 'broken' => {
  const implicitPolicy = resolveImplicitInheritedRecordAccessPolicy(
    input.target.flatObjectMetadata,
  );

  if (implicitPolicy.kind === 'none') {
    return [];
  }

  if (implicitPolicy.kind === 'broken') {
    return 'broken';
  }

  const parentFieldUniversalIdentifiers =
    implicitPolicy.policy.read === 'all'
      ? []
      : implicitPolicy.policy.read.rules.flatMap((rule) =>
          rule.kind === 'inherit'
            ? [rule.path[0].fieldUniversalIdentifier]
            : [],
        );

  return areParentFieldsResolved(input, parentFieldUniversalIdentifiers)
    ? parentFieldUniversalIdentifiers
    : 'broken';
};

// an object following its parents is admitted only together with the parents
// the record is actually linked to; a record with no restriction of its own
// stands alone and keeps its native behaviour
const hasAnyImplicitParentRestricted = (
  input: RecordAccessGateInput,
  parentFieldUniversalIdentifiers: string[],
): boolean =>
  parentFieldUniversalIdentifiers.some((fieldUniversalIdentifier) => {
    const resolution = resolveRecordAccessRuntimeStep({
      fieldUniversalIdentifier,
      flatObjectMetadata: input.target.flatObjectMetadata,
      flatFieldMetadataMaps: input.context.environment.flatFieldMetadataMaps,
      flatObjectMetadataMaps: input.context.environment.flatObjectMetadataMaps,
    });

    return (
      resolution.kind === 'resolved' &&
      resolution.branches.some(
        (branch) =>
          input.buildReferencedPolicy(
            {
              tableAlias: 'record_access_probe',
              flatObjectMetadata: branch.targetFlatObjectMetadata,
              operationType: 'select',
              depth: input.target.depth + 1,
              // probing the parent is not navigating into it, so the current
              // object must not be reported as already visited
              visitedObjectMetadataIds: new Set([
                ...input.visitedObjectMetadataIds,
              ]),
            },
            input.evaluation,
          ).kind !== 'open',
      )
    );
  });

export const buildRecordAccessGate = (
  input: RecordAccessGateInput,
): RowAccessPolicy => {
  const { target, evaluation } = input;
  const objectMetadataId = target.flatObjectMetadata.id;

  if (evaluation.isExhausted) {
    return { kind: 'denied' };
  }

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

  const explicitPolicies =
    input.context.subject.objectsPermissions?.[objectMetadataId]
      ?.recordAccessPolicies;
  const hasExplicitPolicy =
    isDefined(input.context.subject.objectsPermissions) &&
    isNonEmptyArray(explicitPolicies);
  const parentFieldUniversalIdentifiers =
    resolveParentFieldUniversalIdentifiers(input);

  if (parentFieldUniversalIdentifiers === 'broken') {
    return { kind: 'denied' };
  }

  const policies: (RecordAccessPolicy | null)[] = hasExplicitPolicy
    ? [...explicitPolicies]
    : [];

  // the parents are restricted, so a record of this object only opens when it
  // really has a parent the subject may read; this implicit restriction is a
  // separate policy ANDed with every explicit policy, never merged into one
  if (
    parentFieldUniversalIdentifiers.length > 0 &&
    !evaluation.isExhausted &&
    hasAnyImplicitParentRestricted(input, parentFieldUniversalIdentifiers)
  ) {
    policies.push(buildImplicitRestriction(parentFieldUniversalIdentifiers));
  }

  if (evaluation.isExhausted) {
    return { kind: 'denied' };
  }

  if (policies.length === 0) {
    return { kind: 'open' };
  }

  const state: RecordAccessCompileState = {
    context: input.context,
    target,
    // the creator guard spans every parent the object declares, not only the
    // ones a rule set happens to name
    declaredParentFieldUniversalIdentifiers: parentFieldUniversalIdentifiers,
    buildReferencedPolicy: (referencedTarget) =>
      input.buildReferencedPolicy(referencedTarget, evaluation),
    visitedObjectMetadataIds,
    evaluation,
    parameters: {},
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

  if (evaluation.isExhausted) {
    return { kind: 'denied' };
  }

  if (sql === RECORD_ACCESS_TRUE_SQL) {
    return { kind: 'open' };
  }

  if (sql === RECORD_ACCESS_FALSE_SQL) {
    return { kind: 'denied' };
  }

  return { kind: 'gated', condition: { sql, parameters: state.parameters } };
};
