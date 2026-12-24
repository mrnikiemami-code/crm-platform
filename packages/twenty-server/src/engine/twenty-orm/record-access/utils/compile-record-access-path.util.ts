import { randomBytes } from 'node:crypto';

import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  FieldMetadataType,
  type RecordAccessInheritRule,
  type RecordAccessMemberRule,
  type RecordAccessRule,
  type RecordAccessRuleSet,
} from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { type ObjectLiteral } from 'typeorm';

import { getFlatFieldsFromFlatObjectMetadata } from 'src/engine/api/graphql/workspace-schema-builder/utils/get-flat-fields-for-flat-object-metadata.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { RECORD_ACCESS_LIMITS } from 'src/engine/twenty-orm/record-access/constants/record-access-limits.constant';
import {
  type RecordAccessRuntimeBranch,
  type RecordAccessRuntimeStepResolution,
  resolveRecordAccessRuntimeStep,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-runtime-step.util';
import {
  type RecordAccessEvaluation,
  type RowAccessPolicy,
  type RowAccessPolicyContext,
  type RowAccessPolicyTarget,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

export const RECORD_ACCESS_TRUE_SQL = '1=1';
export const RECORD_ACCESS_FALSE_SQL = '1=0';

const CREATOR_COLUMN_NAME = 'createdByWorkspaceMemberId';

export type RecordAccessCompileState = {
  context: RowAccessPolicyContext;
  target: RowAccessPolicyTarget;
  buildReferencedPolicy: (target: RowAccessPolicyTarget) => RowAccessPolicy;
  visitedObjectMetadataIds: ReadonlySet<string>;
  declaredParentFieldUniversalIdentifiers: string[];
  parameters: ObjectLiteral;
  evaluation: RecordAccessEvaluation;
};

const spendSubqueryBudget = (state: RecordAccessCompileState): boolean => {
  const { evaluation } = state;

  if (evaluation.isExhausted) {
    return false;
  }

  evaluation.subqueryCount += 1;

  if (evaluation.subqueryCount > evaluation.maxSubqueryCount) {
    evaluation.isExhausted = true;
  }

  return !evaluation.isExhausted;
};

const createAlias = (): string => `ra_${randomBytes(4).toString('hex')}`;

const bindParameter = (
  state: RecordAccessCompileState,
  value: string,
): string => {
  const parameterName = `recordAccess_${randomBytes(5).toString('hex')}`;

  state.parameters[parameterName] = value;

  return `:${parameterName}`;
};

const combine = (conditions: string[], operator: 'AND' | 'OR'): string => {
  const neutral =
    operator === 'AND' ? RECORD_ACCESS_TRUE_SQL : RECORD_ACCESS_FALSE_SQL;
  const absorbing =
    operator === 'AND' ? RECORD_ACCESS_FALSE_SQL : RECORD_ACCESS_TRUE_SQL;

  if (conditions.includes(absorbing)) {
    return absorbing;
  }

  const meaningful = conditions.filter((condition) => condition !== neutral);

  if (meaningful.length === 0) {
    return neutral;
  }

  return meaningful.length === 1
    ? meaningful[0]
    : meaningful.map((condition) => `(${condition})`).join(` ${operator} `);
};

export const combineRecordAccessConditions = combine;

// a soft-deleted row keeps the related rows that were deleted with or after
// it, so trash and restore still resolve
const buildLiveRowCondition = (
  quotedRelatedAlias: string,
  quotedAlias: string,
): string =>
  `(${quotedRelatedAlias}."deletedAt" IS NULL OR (${quotedAlias}."deletedAt" IS NOT NULL AND ${quotedRelatedAlias}."deletedAt" >= ${quotedAlias}."deletedAt"))`;

// a member rule proves the membership row of a workspaceMember object is
// live in the same workspace, not only that a scalar id matches
const buildLiveMemberRowCondition = (quotedRelatedAlias: string): string =>
  `${quotedRelatedAlias}."deletedAt" IS NULL`;

const isWorkspaceMemberObject = (flatObjectMetadata: FlatObjectMetadata) =>
  flatObjectMetadata.universalIdentifier ===
  STANDARD_OBJECTS.workspaceMember.universalIdentifier;

const resolveBranches = (
  state: RecordAccessCompileState,
  fieldUniversalIdentifier: string,
  flatObjectMetadata: FlatObjectMetadata,
): RecordAccessRuntimeStepResolution =>
  resolveRecordAccessRuntimeStep({
    fieldUniversalIdentifier,
    flatObjectMetadata,
    flatFieldMetadataMaps: state.context.environment.flatFieldMetadataMaps,
    flatObjectMetadataMaps: state.context.environment.flatObjectMetadataMaps,
  });

// viewing the parent is a condition of inheritance on its own; requiring the
// parent writable adds the update scope as a second ANDed condition and never
// replaces the read scope
const compileInheritTerminal = (
  state: RecordAccessCompileState,
  rule: RecordAccessInheritRule,
  tableAlias: string,
  flatObjectMetadata: FlatObjectMetadata,
): string => {
  const isWrite = state.target.operationType !== 'select';
  const requireParentWritable =
    rule.requireParentWritable === true && isWrite;

  const evaluateParentPolicy = (operationType: 'select' | 'update') =>
    state.buildReferencedPolicy({
      tableAlias,
      flatObjectMetadata,
      operationType,
      depth: state.target.depth + 1,
      visitedObjectMetadataIds: state.visitedObjectMetadataIds,
    });

  const parentReadPolicy = evaluateParentPolicy('select');

  if (parentReadPolicy.kind === 'denied') {
    return RECORD_ACCESS_FALSE_SQL;
  }

  if (!requireParentWritable) {
    if (parentReadPolicy.kind === 'open') {
      return RECORD_ACCESS_TRUE_SQL;
    }

    Object.assign(state.parameters, parentReadPolicy.condition.parameters);

    return parentReadPolicy.condition.sql;
  }

  const parentUpdatePolicy = evaluateParentPolicy('update');

  if (parentUpdatePolicy.kind === 'denied') {
    return RECORD_ACCESS_FALSE_SQL;
  }

  const conditions: string[] = [];

  if (parentReadPolicy.kind === 'gated') {
    Object.assign(state.parameters, parentReadPolicy.condition.parameters);
    conditions.push(parentReadPolicy.condition.sql);
  }

  if (parentUpdatePolicy.kind === 'gated') {
    Object.assign(state.parameters, parentUpdatePolicy.condition.parameters);
    conditions.push(parentUpdatePolicy.condition.sql);
  }

  return combine(conditions, 'AND');
};

const compileBranch = ({
  state,
  rule,
  branch,
  remainingSteps,
  tableAlias,
  isFinalMemberBranch,
}: {
  state: RecordAccessCompileState;
  rule: RecordAccessMemberRule | RecordAccessInheritRule;
  branch: RecordAccessRuntimeBranch;
  remainingSteps: RecordAccessMemberRule['path'];
  tableAlias: string;
  isFinalMemberBranch: boolean;
}): string => {
  const quotedAlias = escapeIdentifier(tableAlias);
  const workspaceMemberId = state.context.subject.workspaceMemberId;

  if (
    rule.kind === 'member' &&
    remainingSteps.length === 0 &&
    branch.kind === 'many-to-one' &&
    isWorkspaceMemberObject(branch.targetFlatObjectMetadata)
  ) {
    if (!isDefined(workspaceMemberId) || !spendSubqueryBudget(state)) {
      return RECORD_ACCESS_FALSE_SQL;
    }

    // scalar fk equality alone would still match a soft-deleted or missing
    // membership row; the EXISTS proves a live workspaceMember in this
    // workspace, which also keeps the same budget as every other branch
    const memberParameter = bindParameter(state, workspaceMemberId);
    const memberTable = state.context.environment.resolveTableExpression(
      branch.targetFlatObjectMetadata.id,
    );
    const memberAlias = escapeIdentifier(createAlias());

    return `${quotedAlias}.${escapeIdentifier(branch.joinColumnName)} = ${memberParameter} AND EXISTS (SELECT 1 FROM ${memberTable} AS ${memberAlias} WHERE ${memberAlias}."id" = ${memberParameter} AND ${memberAlias}."deletedAt" IS NULL)`;
  }

  if (!spendSubqueryBudget(state)) {
    return RECORD_ACCESS_FALSE_SQL;
  }

  const relatedAlias = createAlias();
  const quotedRelatedAlias = escapeIdentifier(relatedAlias);
  const innerCondition = compilePath({
    state,
    rule,
    steps: remainingSteps,
    tableAlias: relatedAlias,
    flatObjectMetadata: branch.targetFlatObjectMetadata,
  });

  if (innerCondition === RECORD_ACCESS_FALSE_SQL) {
    return RECORD_ACCESS_FALSE_SQL;
  }

  const tableExpression = state.context.environment.resolveTableExpression(
    branch.targetFlatObjectMetadata.id,
  );
  const linkCondition =
    branch.kind === 'many-to-one'
      ? `${quotedRelatedAlias}."id" = ${quotedAlias}.${escapeIdentifier(branch.joinColumnName)}`
      : `${quotedRelatedAlias}.${escapeIdentifier(branch.childJoinColumnName)} = ${quotedAlias}."id"`;
  const liveRowCondition = isFinalMemberBranch
    ? buildLiveMemberRowCondition(quotedRelatedAlias)
    : buildLiveRowCondition(quotedRelatedAlias, quotedAlias);
  const whereClause = combine(
    [linkCondition, liveRowCondition, innerCondition],
    'AND',
  );

  return `EXISTS (SELECT 1 FROM ${tableExpression} AS ${quotedRelatedAlias} WHERE ${whereClause})`;
};

// a path with no branch is either a valid relation that admits nothing or
// broken metadata; both fail closed, and broken metadata is remembered by the
// strict resolver before it reaches the compiler
const compilePath = ({
  state,
  rule,
  steps,
  tableAlias,
  flatObjectMetadata,
}: {
  state: RecordAccessCompileState;
  rule: RecordAccessMemberRule | RecordAccessInheritRule;
  steps: RecordAccessMemberRule['path'];
  tableAlias: string;
  flatObjectMetadata: FlatObjectMetadata;
}): string => {
  if (steps.length === 0) {
    if (rule.kind === 'inherit') {
      return compileInheritTerminal(
        state,
        rule,
        tableAlias,
        flatObjectMetadata,
      );
    }

    const workspaceMemberId = state.context.subject.workspaceMemberId;
    const memberAlias = escapeIdentifier(tableAlias);

    return isWorkspaceMemberObject(flatObjectMetadata) &&
      isDefined(workspaceMemberId)
      ? `${memberAlias}."id" = ${bindParameter(state, workspaceMemberId)} AND ${memberAlias}."deletedAt" IS NULL`
      : RECORD_ACCESS_FALSE_SQL;
  }

  const [step, ...remainingSteps] = steps;
  const resolution = resolveBranches(
    state,
    step.fieldUniversalIdentifier,
    flatObjectMetadata,
  );

  if (resolution.kind === 'broken') {
    return RECORD_ACCESS_FALSE_SQL;
  }

  return combine(
    resolution.branches.map((branch) =>
      compileBranch({
        state,
        rule,
        branch,
        remainingSteps,
        tableAlias,
        isFinalMemberBranch:
          rule.kind === 'member' &&
          remainingSteps.length === 0 &&
          isWorkspaceMemberObject(branch.targetFlatObjectMetadata),
      }),
    ),
    'OR',
  );
};

const hasCreatorColumn = (
  state: RecordAccessCompileState,
  flatObjectMetadata: FlatObjectMetadata,
): boolean => {
  const { flatFieldMetadataMaps } = state.context.environment;
  const flatFieldMetadatas =
    flatObjectMetadata.fieldIds.length > 0
      ? getFlatFieldsFromFlatObjectMetadata(
          flatObjectMetadata,
          flatFieldMetadataMaps,
        )
      : Object.values(flatFieldMetadataMaps.byUniversalIdentifier);

  return flatFieldMetadatas.some(
    (flatFieldMetadata) =>
      isDefined(flatFieldMetadata) &&
      flatFieldMetadata.objectMetadataId === flatObjectMetadata.id &&
      flatFieldMetadata.name === 'createdBy' &&
      flatFieldMetadata.type === FieldMetadataType.ACTOR,
  );
};

const compileCreator = (
  state: RecordAccessCompileState,
  tableAlias: string,
  flatObjectMetadata: FlatObjectMetadata,
): string => {
  const workspaceMemberId = state.context.subject.workspaceMemberId;

  return isDefined(workspaceMemberId) &&
    hasCreatorColumn(state, flatObjectMetadata)
    ? `${escapeIdentifier(tableAlias)}.${escapeIdentifier(CREATOR_COLUMN_NAME)} = ${bindParameter(state, workspaceMemberId)}`
    : RECORD_ACCESS_FALSE_SQL;
};

// a parent link is only "genuinely empty" when the relation really links
// nothing: M2O needs a NULL foreign key, O2M a counterless table, MORPH a NULL
// key on every sibling; a soft-deleted or missing parent row is still a link
const compileEmptyInheritLinks = (
  state: RecordAccessCompileState,
  rules: RecordAccessRule[],
  tableAlias: string,
  flatObjectMetadata: FlatObjectMetadata,
): string => {
  const quotedAlias = escapeIdentifier(tableAlias);

  const inheritFieldUniversalIdentifiers = [
    ...new Set([
      ...rules.flatMap((rule) =>
        rule.kind === 'inherit' && rule.path.length > 0
          ? [rule.path[0].fieldUniversalIdentifier]
          : [],
      ),
      ...state.declaredParentFieldUniversalIdentifiers,
    ]),
  ];

  return combine(
    inheritFieldUniversalIdentifiers.map((fieldUniversalIdentifier): string => {
      const resolution = resolveBranches(
        state,
        fieldUniversalIdentifier,
        flatObjectMetadata,
      );

      // broken metadata never counts as an absent parent
      if (resolution.kind === 'broken' || resolution.branches.length === 0) {
        return RECORD_ACCESS_FALSE_SQL;
      }

      return combine(
        resolution.branches.map((branch) => {
          if (branch.kind === 'many-to-one') {
            return `${quotedAlias}.${escapeIdentifier(branch.joinColumnName)} IS NULL`;
          }

          if (!spendSubqueryBudget(state)) {
            return RECORD_ACCESS_FALSE_SQL;
          }

          const childAlias = escapeIdentifier(createAlias());

          // any child row, soft-deleted included, means the relation is not
          // empty; the inner predicate is deliberately not live-row filtered
          return `NOT EXISTS (SELECT 1 FROM ${state.context.environment.resolveTableExpression(branch.targetFlatObjectMetadata.id)} AS ${childAlias} WHERE ${childAlias}.${escapeIdentifier(branch.childJoinColumnName)} = ${quotedAlias}."id")`;
        }),
        'AND',
      );
    }),
    'AND',
  );
};

const compileRule = (
  state: RecordAccessCompileState,
  rule: RecordAccessRule,
  tableAlias: string,
  flatObjectMetadata: FlatObjectMetadata,
): string =>
  rule.kind === 'creator'
    ? compileCreator(state, tableAlias, flatObjectMetadata)
    : compilePath({
        state,
        rule,
        steps: rule.path,
        tableAlias,
        flatObjectMetadata,
      });

export const compileRecordAccessRuleSet = (
  state: RecordAccessCompileState,
  ruleSet: RecordAccessRuleSet,
): string => {
  const { tableAlias, flatObjectMetadata } = state.target;

  if (ruleSet.rules.length > RECORD_ACCESS_LIMITS.maxRulesPerRuleSet) {
    return RECORD_ACCESS_FALSE_SQL;
  }

  const conditions = ruleSet.rules.map((rule) => {
    if (
      rule.kind !== 'creator' &&
      rule.path.length > RECORD_ACCESS_LIMITS.maxPathLength
    ) {
      return RECORD_ACCESS_FALSE_SQL;
    }

    const condition = compileRule(state, rule, tableAlias, flatObjectMetadata);

    // a creator rule admits a record only while every declared parent link of
    // the object and every inherit link of the rule set is genuinely empty,
    // in an ANY rule set and an ALL one alike
    if (rule.kind === 'creator') {
      return combine(
        [
          condition,
          compileEmptyInheritLinks(
            state,
            ruleSet.rules,
            tableAlias,
            flatObjectMetadata,
          ),
        ],
        'AND',
      );
    }

    return condition;
  });

  return combine(conditions, ruleSet.match === 'any' ? 'OR' : 'AND');
};
