import { isObject } from '@sniptt/guards';
import {
  FieldMetadataType,
  RelationType,
  type RecordAccessPathStep,
} from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

export type RecordAccessPathField = {
  universalIdentifier: string;
  objectMetadataUniversalIdentifier: string;
  relationTargetObjectMetadataUniversalIdentifier?: string | null;
  type: FieldMetadataType;
  universalSettings?: unknown;
  // siblings of the same morph group that the runtime step follows
  morphId?: string | null;
};

export type ResolvedRecordAccessPathStep<
  TField extends RecordAccessPathField = RecordAccessPathField,
> = {
  field: TField;
  relationType: RelationType;
  targetObjectUniversalIdentifier: string;
};

const getRelationType = (
  universalSettings: unknown,
): RelationType | undefined => {
  if (!isObject(universalSettings)) {
    return undefined;
  }

  const relationType = (universalSettings as { relationType?: unknown })
    .relationType;

  return relationType === RelationType.MANY_TO_ONE ||
    relationType === RelationType.ONE_TO_MANY
    ? relationType
    : undefined;
};

// a step only resolves through a relation owned by the object the path is at
export const resolveRecordAccessPathStep = <
  TField extends RecordAccessPathField,
>({
  step,
  currentObjectUniversalIdentifier,
  fieldsByUniversalIdentifier,
}: {
  step: RecordAccessPathStep;
  currentObjectUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>;
}): ResolvedRecordAccessPathStep<TField> | undefined => {
  const field = fieldsByUniversalIdentifier[step.fieldUniversalIdentifier];

  if (
    !isDefined(field) ||
    field.objectMetadataUniversalIdentifier !==
      currentObjectUniversalIdentifier ||
    (field.type !== FieldMetadataType.RELATION &&
      field.type !== FieldMetadataType.MORPH_RELATION) ||
    !isDefined(field.relationTargetObjectMetadataUniversalIdentifier)
  ) {
    return undefined;
  }

  const relationType = getRelationType(field.universalSettings);

  if (!isDefined(relationType)) {
    return undefined;
  }

  return {
    field,
    relationType,
    targetObjectUniversalIdentifier:
      field.relationTargetObjectMetadataUniversalIdentifier,
  };
};

export const resolveRecordAccessPath = <TField extends RecordAccessPathField>({
  path,
  startObjectUniversalIdentifier,
  fieldsByUniversalIdentifier,
}: {
  path: RecordAccessPathStep[];
  startObjectUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>;
}): ResolvedRecordAccessPathStep<TField>[] | undefined => {
  let currentObjectUniversalIdentifiers = [startObjectUniversalIdentifier];
  const resolvedSteps: ResolvedRecordAccessPathStep<TField>[] = [];

  for (const step of path) {
    // a morph step splits the path into one branch per morph sibling, exactly
    // like the runtime step, and every branch must resolve
    const nextResolvedSteps = currentObjectUniversalIdentifiers.map(
      (currentObjectUniversalIdentifier) =>
        resolveStepAcrossMorphSiblings({
          step,
          currentObjectUniversalIdentifier,
          fieldsByUniversalIdentifier,
        }),
    );

    if (nextResolvedSteps.some((resolvedBranches) => !isDefined(resolvedBranches))) {
      return undefined;
    }

    const resolvedBranches = nextResolvedSteps.flatMap(
      (resolvedBranches) => resolvedBranches ?? [],
    );

    resolvedSteps.push(...resolvedBranches);
    currentObjectUniversalIdentifiers = resolvedBranches.map(
      (resolvedStep) => resolvedStep.targetObjectUniversalIdentifier,
    );
  }

  return resolvedSteps;
};

const resolveStepAcrossMorphSiblings = <
  TField extends RecordAccessPathField,
>({
  step,
  currentObjectUniversalIdentifier,
  fieldsByUniversalIdentifier,
}: {
  step: RecordAccessPathStep;
  currentObjectUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Partial<Record<string, TField>>;
}): ResolvedRecordAccessPathStep<TField>[] | undefined => {
  const resolvedStep = resolveRecordAccessPathStep({
    step,
    currentObjectUniversalIdentifier,
    fieldsByUniversalIdentifier,
  });

  if (!isDefined(resolvedStep)) {
    return undefined;
  }

  const isMorphField = resolvedStep.field.type === FieldMetadataType.MORPH_RELATION;

  if (!isMorphField || !resolvedStep.field.morphId) {
    return [resolvedStep];
  }

  const siblingResolvedSteps = Object.values(fieldsByUniversalIdentifier)
    .filter(
      (field): field is TField =>
        isDefined(field) &&
        field.type === FieldMetadataType.MORPH_RELATION &&
        field.morphId === resolvedStep.field.morphId &&
        field.objectMetadataUniversalIdentifier ===
          currentObjectUniversalIdentifier,
    )
    .flatMap((field) => {
      const siblingResolvedStep = resolveRecordAccessPathStep({
        step: { fieldUniversalIdentifier: field.universalIdentifier },
        currentObjectUniversalIdentifier,
        fieldsByUniversalIdentifier,
      });

      return isDefined(siblingResolvedStep) ? [siblingResolvedStep] : [];
    });

  // a morph group with a sibling the validator cannot follow would be checked
  // against a path the engine never runs
  return siblingResolvedSteps.length === 0 ? undefined : siblingResolvedSteps;
};
