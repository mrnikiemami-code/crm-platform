import { FieldMetadataType, type RecordAccessPathStep } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import {
  type RecordAccessRelationField,
  type RecordAccessRelationStepBrokenReason,
  type ResolvedRecordAccessRelationBranch,
  getRecordAccessRelationType,
  resolveRecordAccessRelationStep,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-relation-step.util';

export type RecordAccessPathField = {
  universalIdentifier: string;
  objectMetadataUniversalIdentifier: string;
  relationTargetObjectMetadataUniversalIdentifier?: string | null;
  relationTargetFieldMetadataUniversalIdentifier?: string | null;
  type: FieldMetadataType;
  universalSettings?: unknown;
  // siblings of the same morph group that the runtime step follows
  morphId?: string | null;
  relationType?: RecordAccessRelationField['relationType'];
};

export type ResolvedRecordAccessPathStep<
  TField extends RecordAccessPathField = RecordAccessPathField,
> = {
  field: TField;
  relationType: ResolvedRecordAccessRelationBranch['relationType'];
  targetObjectUniversalIdentifier: string;
};

export type RecordAccessPathResolution<
  TField extends RecordAccessPathField = RecordAccessPathField,
> =
  | { kind: 'resolved'; resolvedSteps: ResolvedRecordAccessPathStep<TField>[] }
  | {
      kind: 'broken';
      reason: RecordAccessRelationStepBrokenReason;
      stepIndex: number;
    };

const getFlatField = <TField extends RecordAccessPathField>(
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>,
): Record<string, RecordAccessRelationField> =>
  Object.fromEntries(
    Object.values(fieldsByUniversalIdentifier)
      .filter(isDefined)
      .map((field) => [
        field.universalIdentifier,
        {
          universalIdentifier: field.universalIdentifier,
          objectMetadataUniversalIdentifier:
            field.objectMetadataUniversalIdentifier,
          type: field.type,
          relationType:
            isDefined(field.relationType)
              ? field.relationType
              : getRecordAccessRelationType(field.universalSettings),
          relationTargetObjectMetadataUniversalIdentifier:
            field.relationTargetObjectMetadataUniversalIdentifier,
          relationTargetFieldMetadataUniversalIdentifier:
            field.relationTargetFieldMetadataUniversalIdentifier,
          morphId: field.morphId,
        },
      ]),
  );

const inferObjectUniversalIdentifiers = <
  TField extends RecordAccessPathField,
>(
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>,
): Set<string> =>
  new Set(
    Object.values(fieldsByUniversalIdentifier)
      .filter(isDefined)
      .flatMap((field) => [
        field.objectMetadataUniversalIdentifier,
        ...(isDefined(field.relationTargetObjectMetadataUniversalIdentifier)
          ? [field.relationTargetObjectMetadataUniversalIdentifier]
          : []),
      ]),
  );

// a step only resolves through a relation owned by the object the path is at
export const resolveRecordAccessPathStep = <
  TField extends RecordAccessPathField,
>({
  step,
  currentObjectUniversalIdentifier,
  fieldsByUniversalIdentifier,
  objectUniversalIdentifiers,
}: {
  step: RecordAccessPathStep;
  currentObjectUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>;
  objectUniversalIdentifiers?: ReadonlySet<string>;
}):
  | { kind: 'resolved'; branches: ResolvedRecordAccessPathStep<TField>[] }
  | { kind: 'broken'; reason: RecordAccessRelationStepBrokenReason } => {
  const resolution = resolveRecordAccessRelationStep({
    fieldUniversalIdentifier: step.fieldUniversalIdentifier,
    currentObjectUniversalIdentifier,
    fieldsByUniversalIdentifier: getFlatField(fieldsByUniversalIdentifier),
    objectUniversalIdentifiers:
      objectUniversalIdentifiers ??
      inferObjectUniversalIdentifiers(fieldsByUniversalIdentifier),
  });

  if (resolution.kind === 'broken') {
    return resolution;
  }

  const branches = resolution.branches.flatMap(
    (branch): ResolvedRecordAccessPathStep<TField>[] => {
      const field =
        fieldsByUniversalIdentifier[branch.field.universalIdentifier];

      if (!isDefined(field)) {
        return [];
      }

      return [
        {
          field,
          relationType: branch.relationType,
          targetObjectUniversalIdentifier:
            branch.targetObjectUniversalIdentifier,
        },
      ];
    },
  );

  return branches.length === 0
    ? { kind: 'broken', reason: 'broken-morph-sibling' }
    : { kind: 'resolved', branches };
};

// a morph step splits the path into one branch per morph sibling, exactly like
// the runtime step, and every branch must resolve
export const resolveRecordAccessPath = <TField extends RecordAccessPathField>({
  path,
  startObjectUniversalIdentifier,
  fieldsByUniversalIdentifier,
  objectUniversalIdentifiers,
}: {
  path: RecordAccessPathStep[];
  startObjectUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>;
  objectUniversalIdentifiers?: ReadonlySet<string>;
}): RecordAccessPathResolution<TField> => {
  let currentObjectUniversalIdentifiers = [startObjectUniversalIdentifier];
  const resolvedSteps: ResolvedRecordAccessPathStep<TField>[] = [];

  for (const [stepIndex, step] of path.entries()) {
    const nextResolutions = currentObjectUniversalIdentifiers.map(
      (currentObjectUniversalIdentifier) =>
        resolveRecordAccessPathStep({
          step,
          currentObjectUniversalIdentifier,
          fieldsByUniversalIdentifier,
          objectUniversalIdentifiers,
        }),
    );
    const brokenResolution = nextResolutions.find(
      (resolution) => resolution.kind === 'broken',
    );

    if (isDefined(brokenResolution) && brokenResolution.kind === 'broken') {
      return {
        kind: 'broken',
        reason: brokenResolution.reason,
        stepIndex,
      };
    }

    const resolvedBranches = nextResolutions.flatMap((resolution) =>
      resolution.kind === 'resolved' ? resolution.branches : [],
    );

    resolvedSteps.push(...resolvedBranches);
    currentObjectUniversalIdentifiers = [
      ...new Set(
        resolvedBranches.map(
          (resolvedStep) => resolvedStep.targetObjectUniversalIdentifier,
        ),
      ),
    ];

    if (currentObjectUniversalIdentifiers.length === 0) {
      return { kind: 'broken', reason: 'missing-target-object', stepIndex };
    }
  }

  return { kind: 'resolved', resolvedSteps };
};
