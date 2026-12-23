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
  const resolvedSteps: ResolvedRecordAccessPathStep<TField>[] = [];
  let currentObjectUniversalIdentifier = startObjectUniversalIdentifier;

  for (const step of path) {
    const resolvedStep = resolveRecordAccessPathStep({
      step,
      currentObjectUniversalIdentifier,
      fieldsByUniversalIdentifier,
    });

    if (!isDefined(resolvedStep)) {
      return undefined;
    }

    resolvedSteps.push(resolvedStep);
    currentObjectUniversalIdentifier =
      resolvedStep.targetObjectUniversalIdentifier;
  }

  return resolvedSteps;
};
