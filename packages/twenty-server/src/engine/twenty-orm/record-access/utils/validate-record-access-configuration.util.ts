import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { type RecordAccessPolicy, FieldMetadataType } from 'twenty-shared/types';
import { isDefined, parseRecordAccessPolicy } from 'twenty-shared/utils';
import { RECORD_ACCESS_LIMITS } from 'src/engine/twenty-orm/record-access/constants/record-access-limits.constant';
import { getRecordAccessPolicyRuleSets } from 'src/engine/twenty-orm/record-access/utils/get-record-access-policy-rule-sets.util';
import {
  type RecordAccessPathField,
  resolveRecordAccessPath,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-path-step.util';

export type RecordAccessConfigurationEntry = {
  objectMetadataUniversalIdentifier: string;
  recordAccessPolicy?: unknown;
  inheritsObjectPermissionsFrom?: string[] | null;
};

const getMorphSiblingTargets = ({
  morphId,
  objectMetadataUniversalIdentifier,
  fieldsByUniversalIdentifier,
}: {
  morphId: string | null | undefined;
  objectMetadataUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, RecordAccessPathField>>;
}): string[] =>
  isDefined(morphId)
    ? Object.values(fieldsByUniversalIdentifier).flatMap((field) =>
        isDefined(field) &&
        field.type === FieldMetadataType.MORPH_RELATION &&
        field.morphId === morphId &&
        field.objectMetadataUniversalIdentifier ===
          objectMetadataUniversalIdentifier &&
        isDefined(field.relationTargetObjectMetadataUniversalIdentifier)
          ? [field.relationTargetObjectMetadataUniversalIdentifier]
          : [],
      )
    : [];

const getInheritedObjectUniversalIdentifiers = ({
  policy,
  objectMetadataUniversalIdentifier,
  fieldsByUniversalIdentifier,
}: {
  policy: RecordAccessPolicy;
  objectMetadataUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, RecordAccessPathField>>;
}): string[] =>
  getRecordAccessPolicyRuleSets(policy).flatMap((ruleSet) =>
    ruleSet.rules.flatMap((rule) => {
      if (rule.kind !== 'inherit') {
        return [];
      }

      const resolvedPath = resolveRecordAccessPath({
        path: rule.path,
        startObjectUniversalIdentifier: objectMetadataUniversalIdentifier,
        fieldsByUniversalIdentifier,
      });
      const lastStep = resolvedPath?.[resolvedPath.length - 1];

      // a morph step resolves once per branch: each branch is its own edge
      if (!isDefined(lastStep)) {
        return [];
      }

      return lastStep.field.type === FieldMetadataType.MORPH_RELATION
        ? getMorphSiblingTargets({
            morphId: lastStep.field.morphId,
            objectMetadataUniversalIdentifier:
              lastStep.field.objectMetadataUniversalIdentifier,
            fieldsByUniversalIdentifier,
          })
        : [lastStep.targetObjectUniversalIdentifier];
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

        const resolvedPath = resolveRecordAccessPath({
          path: rule.path,
          startObjectUniversalIdentifier: objectUniversalIdentifier,
          fieldsByUniversalIdentifier,
        });

        if (!isDefined(resolvedPath)) {
          errors.push(
            `Path of a ${rule.kind} rule does not follow relation fields of the object`,
          );
          continue;
        }

        // every step of every branch must land on an object that still exists,
        // otherwise the engine runs a join the validator never saw
        const unresolvedStep = resolvedPath.find(
          (resolvedStep) =>
            !objectUniversalIdentifiers.has(
              resolvedStep.targetObjectUniversalIdentifier,
            ),
        );

        if (isDefined(unresolvedStep)) {
          errors.push(
            `Path of a ${rule.kind} rule points at an unknown object`,
          );
          continue;
        }

        if (rule.kind === 'member') {
          // a member rule has to end at a workspace member on every branch
          const targetObjectUniversalIdentifiers = resolvedPath[
            resolvedPath.length - 1
          ]?.field.type === FieldMetadataType.MORPH_RELATION
            ? getMorphSiblingTargets({
                morphId: resolvedPath[resolvedPath.length - 1]?.field.morphId,
                objectMetadataUniversalIdentifier:
                  resolvedPath[resolvedPath.length - 1]?.field
                    .objectMetadataUniversalIdentifier,
                fieldsByUniversalIdentifier,
              })
            : [
                resolvedPath[resolvedPath.length - 1]
                  ?.targetObjectUniversalIdentifier,
              ];

          if (
            targetObjectUniversalIdentifiers.some(
              (targetObjectUniversalIdentifier) =>
                targetObjectUniversalIdentifier !==
                STANDARD_OBJECTS.workspaceMember.universalIdentifier,
            )
          ) {
            errors.push(
              'Path of a member rule must end at a workspace member',
            );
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
        }),
      );
    }

    if (hasCycleFrom(objectUniversalIdentifier, inheritEdges)) {
      errors.push('Record inheritance forms a cycle');
    }
  }

  const inheritsFrom = entry.inheritsObjectPermissionsFrom ?? [];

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
        sameRoleEntry.inheritsObjectPermissionsFrom ?? [],
      ]),
    );

    if (hasCycleFrom(objectUniversalIdentifier, permissionEdges)) {
      errors.push('Object permission inheritance forms a cycle');
    }
  }

  return errors;
};
