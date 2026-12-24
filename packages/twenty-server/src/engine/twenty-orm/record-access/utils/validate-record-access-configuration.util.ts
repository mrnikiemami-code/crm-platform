import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { type RecordAccessPolicy } from 'twenty-shared/types';
import { isDefined, parseRecordAccessPolicy } from 'twenty-shared/utils';

import { RECORD_ACCESS_LIMITS } from 'src/engine/twenty-orm/record-access/constants/record-access-limits.constant';
import { getRecordAccessPolicyRuleSets } from 'src/engine/twenty-orm/record-access/utils/get-record-access-policy-rule-sets.util';
import {
  type RecordAccessPathField,
  type RecordAccessPathResolution,
  resolveRecordAccessPath,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-path-step.util';

export type RecordAccessConfigurationEntry = {
  objectMetadataUniversalIdentifier: string;
  recordAccessPolicy?: unknown;
  inheritsObjectPermissionsFrom?: string[] | null;
};

const getPathError = ({
  ruleKind,
  resolution,
}: {
  ruleKind: 'member' | 'inherit';
  resolution: RecordAccessPathResolution<RecordAccessPathField>;
}): string => {
  if (resolution.kind === 'resolved') {
    return '';
  }

  if (resolution.reason === 'unknown-target-object') {
    return `Path of a ${ruleKind} rule points at an unknown object`;
  }

  return `Path of a ${ruleKind} rule does not follow relation fields of the object`;
};

const getFinalTargets = (
  resolution: Extract<
    RecordAccessPathResolution<RecordAccessPathField>,
    { kind: 'resolved' }
  >,
): string[] => {
  const lastSteps = resolution.resolvedSteps.slice(-1);

  return lastSteps.map((step) => step.targetObjectUniversalIdentifier);
};

const getInheritedObjectUniversalIdentifiers = ({
  policy,
  objectMetadataUniversalIdentifier,
  fieldsByUniversalIdentifier,
  objectUniversalIdentifiers,
}: {
  policy: RecordAccessPolicy;
  objectMetadataUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, RecordAccessPathField>>;
  objectUniversalIdentifiers: Set<string>;
}): string[] =>
  getRecordAccessPolicyRuleSets(policy).flatMap((ruleSet) =>
    ruleSet.rules.flatMap((rule) => {
      if (rule.kind !== 'inherit' || rule.path.length === 0) {
        return [];
      }

      const resolution = resolveRecordAccessPath({
        path: rule.path,
        startObjectUniversalIdentifier: objectMetadataUniversalIdentifier,
        fieldsByUniversalIdentifier,
        objectUniversalIdentifiers,
      });

      // a broken path is rejected separately, it creates no inheritance edge
      return resolution.kind === 'resolved'
        ? getFinalTargets(resolution)
        : [];
    }),
  );

const hasCycleFrom = (
  startObjectUniversalIdentifier: string,
  edgesByObjectUniversalIdentifier: Map<string, string[]>,
): boolean => {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (objectUniversalIdentifier: string): boolean => {
    if (visiting.has(objectUniversalIdentifier)) {
      return true;
    }

    if (visited.has(objectUniversalIdentifier)) {
      return false;
    }

    visiting.add(objectUniversalIdentifier);

    const hasCycle = (
      edgesByObjectUniversalIdentifier.get(objectUniversalIdentifier) ?? []
    ).some(visit);

    visiting.delete(objectUniversalIdentifier);
    visited.add(objectUniversalIdentifier);

    return hasCycle;
  };

  return visit(startObjectUniversalIdentifier);
};

// validates one object permission against the other entries of the same role
export const validateRecordAccessConfiguration = ({
  entry,
  sameRoleEntries,
  fieldsByUniversalIdentifier,
  objectUniversalIdentifiers,
}: {
  entry: RecordAccessConfigurationEntry;
  sameRoleEntries: RecordAccessConfigurationEntry[];
  fieldsByUniversalIdentifier: Partial<Record<string, RecordAccessPathField>>;
  objectUniversalIdentifiers: Set<string>;
}): string[] => {
  const errors: string[] = [];
  const objectUniversalIdentifier = entry.objectMetadataUniversalIdentifier;
  const roleEntries = [
    entry,
    ...sameRoleEntries.filter(
      (sameRoleEntry) =>
        sameRoleEntry.objectMetadataUniversalIdentifier !==
        objectUniversalIdentifier,
    ),
  ];

  if (isDefined(entry.recordAccessPolicy)) {
    const policy = parseRecordAccessPolicy(entry.recordAccessPolicy);

    if (!isDefined(policy)) {
      return ['Record access policy does not match the expected format'];
    }

    let pathStepCount = 0;

    for (const ruleSet of getRecordAccessPolicyRuleSets(policy)) {
      if (ruleSet.rules.length > RECORD_ACCESS_LIMITS.maxRulesPerRuleSet) {
        errors.push(
          `A rule set has more than ${RECORD_ACCESS_LIMITS.maxRulesPerRuleSet} rules`,
        );
      }

      for (const rule of ruleSet.rules) {
        if (rule.kind === 'creator') {
          continue;
        }

        pathStepCount += rule.path.length;

        if (rule.path.length > RECORD_ACCESS_LIMITS.maxPathLength) {
          errors.push(
            `A path is longer than ${RECORD_ACCESS_LIMITS.maxPathLength} steps`,
          );
          continue;
        }

        const resolution = resolveRecordAccessPath({
          path: rule.path,
          startObjectUniversalIdentifier: objectUniversalIdentifier,
          fieldsByUniversalIdentifier,
          objectUniversalIdentifiers,
        });

        if (resolution.kind === 'broken') {
          errors.push(
            getPathError({ ruleKind: rule.kind, resolution }),
          );
          continue;
        }

        const unresolvedTarget = resolution.resolvedSteps.find(
          (resolvedStep) =>
            !objectUniversalIdentifiers.has(
              resolvedStep.targetObjectUniversalIdentifier,
            ),
        );

        if (isDefined(unresolvedTarget)) {
          errors.push(
            `Path of a ${rule.kind} rule points at an unknown object`,
          );
          continue;
        }

        if (rule.kind === 'member') {
          const finalTargets =
            rule.path.length === 0
              ? [objectUniversalIdentifier]
              : getFinalTargets(resolution);

          // every branch of a member rule has to end at a workspace member,
          // a morph group with one foreign branch is rejected
          if (
            finalTargets.length === 0 ||
            finalTargets.some(
              (targetObjectUniversalIdentifier) =>
                targetObjectUniversalIdentifier !==
                STANDARD_OBJECTS.workspaceMember.universalIdentifier,
            )
          ) {
            errors.push('Path of a member rule must end at a workspace member');
          }
        }
      }
    }

    if (pathStepCount > RECORD_ACCESS_LIMITS.maxPathStepsPerPolicy) {
      errors.push(
        `Policy has more than ${RECORD_ACCESS_LIMITS.maxPathStepsPerPolicy} path steps`,
      );
    }

    const inheritEdges = new Map<string, string[]>();

    for (const sameRoleEntry of roleEntries) {
      const sameRolePolicy = parseRecordAccessPolicy(
        sameRoleEntry.recordAccessPolicy,
      );

      if (!isDefined(sameRolePolicy)) {
        continue;
      }

      inheritEdges.set(
        sameRoleEntry.objectMetadataUniversalIdentifier,
        getInheritedObjectUniversalIdentifiers({
          policy: sameRolePolicy,
          objectMetadataUniversalIdentifier:
            sameRoleEntry.objectMetadataUniversalIdentifier,
          fieldsByUniversalIdentifier,
          objectUniversalIdentifiers,
        }),
      );
    }

    if (hasCycleFrom(objectUniversalIdentifier, inheritEdges)) {
      errors.push('Record inheritance forms a cycle');
    }
  }

  const inheritsFrom = entry.inheritsObjectPermissionsFrom ?? [];

  if (!Array.isArray(inheritsFrom)) {
    return [...errors, 'Object permissions cannot be inherited from an invalid source'];
  }

  for (const sourceObjectUniversalIdentifier of inheritsFrom) {
    if (
      sourceObjectUniversalIdentifier === objectUniversalIdentifier ||
      !objectUniversalIdentifiers.has(sourceObjectUniversalIdentifier)
    ) {
      errors.push(
        `Object permissions cannot be inherited from ${sourceObjectUniversalIdentifier}`,
      );
    }
  }

  if (inheritsFrom.length > 0) {
    const permissionEdges = new Map<string, string[]>(
      roleEntries.map((sameRoleEntry) => [
        sameRoleEntry.objectMetadataUniversalIdentifier,
        Array.isArray(sameRoleEntry.inheritsObjectPermissionsFrom)
          ? sameRoleEntry.inheritsObjectPermissionsFrom
          : [],
      ]),
    );

    if (hasCycleFrom(objectUniversalIdentifier, permissionEdges)) {
      errors.push('Object permission inheritance forms a cycle');
    }
  }

  return errors;
};
