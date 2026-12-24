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

const isWorkspaceMemberObject = (flatObjectMetadata: FlatObjectMetadata) =>
  flatObjectMetadata.universalIdentifier ===
  STANDARD_OBJECTS.workspaceMember.universalIdentifier;

const resolveBranches = (
  state: RecordAccessCompileState,
  fieldUniversalIdentifier: string,
  flatObjectMetadata: FlatObjectMetadata,
): RecordAccessRuntimeBranch[] =>
  resolveRecordAccessRuntimeStep({
    fieldUniversalIdentifier,
    flatObjectMetadata,
    flatFieldMetadataMaps: state.context.environment.flatFieldMetadataMaps,
    flatObjectMetadataMaps: state.context.environment.flatObjectMetadataMaps,
  });

const compileInheritTerminal = (
  state: RecordAccessCompileState,
  rule: RecordAccessInheritRule,
  tableAlias: string,
  flatObjectMetadata: FlatObjectMetadata,
): string => {
  const isWrite = state.target.operationType !== 'select';

  // the parent object is resolved by the runtime step already, an inherit path
  // that could not resolve it never reaches this terminal
  const parentPolicy = state.buildReferencedPolicy({
    tableAlias,
    flatObjectMetadata,
    operationType:
      rule.requireParentWritable === true && isWrite ? 'update' : 'select',
    depth: state.target.depth + 1,
    visitedObjectMetadataIds: state.visitedObjectMetadataIds,
  });

  switch (parentPolicy.kind) {
    case 'open':
      return RECORD_ACCESS_TRUE_SQL;
    case 'denied':
      return RECORD_ACCESS_FALSE_SQL;
    case 'gated':
      Object.assign(state.parameters, parentPolicy.condition.parameters);

      return parentPolicy.condition.sql;
  }
};

const compileBranch = ({
  state,
  rule,
  branch,
  remainingSteps,
  tableAlias,
}: {
  state: RecordAccessCompileState;
  rule: RecordAccessMemberRule | RecordAccessInheritRule;
  branch: RecordAccessRuntimeBranch;
  remainingSteps: RecordAccessMemberRule['path'];
  tableAlias: string;
}): string => {
  const quotedAlias = escapeIdentifier(tableAlias);
  const workspaceMemberId = state.context.subject.workspaceMemberId;

  if (
    rule.kind === 'member' &&
    remainingSteps.length === 0 &&
    branch.kind === 'many-to-one' &&
    isWorkspaceMemberObject(branch.targetFlatObjectMetadata)
  ) {
    return isDefined(workspaceMemberId)
      ? `${quotedAlias}.${escapeIdentifier(branch.joinColumnName)} = ${bindParameter(state, workspaceMemberId)}`
      : RECORD_ACCESS_FALSE_SQL;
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
  const whereClause = combine(
    [
      linkCondition,
      buildLiveRowCondition(quotedRelatedAlias, quotedAlias),
      innerCondition,
    ],
    'AND',
  );

  return `EXISTS (SELECT 1 FROM ${tableExpression} AS ${quotedRelatedAlias} WHERE ${whereClause})`;
};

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

    return isWorkspaceMemberObject(flatObjectMetadata) &&
      isDefined(workspaceMemberId)
      ? `${escapeIdentifier(tableAlias)}."id" = ${bindParameter(state, workspaceMemberId)}`
      : RECORD_ACCESS_FALSE_SQL;
  }

  const [step, ...remainingSteps] = steps;

  return combine(
    resolveBranches(
      state,
      step.fieldUniversalIdentifier,
      flatObjectMetadata,
    ).map((branch) =>
      compileBranch({ state, rule, branch, remainingSteps, tableAlias }),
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

// the creator of a record linked to a parent must not see past that parent,
// so creator only counts while every inherit link of the rule set is really
// empty; an inherit rule without a usable branch is broken metadata, and a
// broken link never counts as an absent parent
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
        rule.kind === 'inherit' ? [rule.path[0].fieldUniversalIdentifier] : [],
      ),
      ...state.declaredParentFieldUniversalIdentifiers,
    ]),
  ];

  return combine(
    inheritFieldUniversalIdentifiers.map((fieldUniversalIdentifier): string => {
      const branches = resolveBranches(
        state,
        fieldUniversalIdentifier,
        flatObjectMetadata,
      );

      // the object declares no such relation at all: nothing to link
      if (branches.length === 0) {
        return RECORD_ACCESS_TRUE_SQL;
      }

      return combine(
        branches.map((branch) => {
          if (branch.kind === 'many-to-one') {
            return `${quotedAlias}.${escapeIdentifier(branch.joinColumnName)} IS NULL`;
          }

          if (!spendSubqueryBudget(state)) {
            return RECORD_ACCESS_FALSE_SQL;
          }

          const childAlias = escapeIdentifier(createAlias());

          return `NOT EXISTS (SELECT 1 FROM ${state.context.environment.resolveTableExpression(branch.targetFlatObjectMetadata.id)} AS ${childAlias} WHERE ${childAlias}.${escapeIdentifier(branch.childJoinColumnName)} = ${quotedAlias}."id" AND ${buildLiveRowCondition(childAlias, quotedAlias)})`;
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

  const hasInheritRule = ruleSet.rules.some((rule) => rule.kind === 'inherit');

  const conditions = ruleSet.rules.map((rule) => {
    if (
      rule.kind !== 'creator' &&
      rule.path.length > RECORD_ACCESS_LIMITS.maxPathLength
    ) {
      return RECORD_ACCESS_FALSE_SQL;
    }

    const condition = compileRule(state, rule, tableAlias, flatObjectMetadata);

    if (rule.kind !== 'creator' || ruleSet.match !== 'any' || !hasInheritRule) {
      return condition;
    }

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
  });

  return combine(conditions, ruleSet.match === 'any' ? 'OR' : 'AND');
};
