import { isNonEmptyString, isObject } from '@sniptt/guards';
import { FieldMetadataType, RelationType } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

export type RecordAccessRelationField = {
  universalIdentifier: string;
  objectMetadataUniversalIdentifier?: string | null;
  type: FieldMetadataType;
  relationType?: RelationType;
  relationTargetObjectMetadataUniversalIdentifier?: string | null;
  relationTargetFieldMetadataUniversalIdentifier?: string | null;
  morphId?: string | null;
};

export type RecordAccessRelationStepBrokenReason =
  | 'missing-field'
  | 'foreign-field'
  | 'invalid-field-type'
  | 'missing-relation-type'
  | 'missing-target-object'
  | 'unknown-target-object'
  | 'missing-morph-id'
  | 'broken-morph-sibling'
  | 'missing-inverse-field'
  | 'invalid-inverse-field';

export type ResolvedRecordAccessRelationBranch = {
  field: RecordAccessRelationField;
  relationType: RelationType;
  targetObjectUniversalIdentifier: string;
  inverseFieldUniversalIdentifier?: string | null;
};

export type RecordAccessRelationStepResolution =
  | { kind: 'resolved'; branches: ResolvedRecordAccessRelationBranch[] }
  | { kind: 'broken'; reason: RecordAccessRelationStepBrokenReason };

export const getRecordAccessRelationType = (
  settings: unknown,
): RelationType | undefined => {
  if (!isObject(settings)) {
    return undefined;
  }

  const relationType = (settings as { relationType?: unknown }).relationType;

  return relationType === RelationType.MANY_TO_ONE ||
    relationType === RelationType.ONE_TO_MANY
    ? relationType
    : undefined;
};

const isRelationFieldType = (type: FieldMetadataType): boolean =>
  type === FieldMetadataType.RELATION ||
  type === FieldMetadataType.MORPH_RELATION;

const resolveBaseRelationBranch = ({
  field,
  fieldsByUniversalIdentifier,
  objectUniversalIdentifiers,
}: {
  field: RecordAccessRelationField;
  fieldsByUniversalIdentifier: Record<string, RecordAccessRelationField>;
  objectUniversalIdentifiers: ReadonlySet<string>;
}):
  | { kind: 'resolved'; branch: ResolvedRecordAccessRelationBranch }
  | { kind: 'broken'; reason: RecordAccessRelationStepBrokenReason } => {
  if (!isRelationFieldType(field.type)) {
    return { kind: 'broken', reason: 'invalid-field-type' };
  }

  if (!isDefined(field.relationType)) {
    return { kind: 'broken', reason: 'missing-relation-type' };
  }

  const targetObjectUniversalIdentifier =
    field.relationTargetObjectMetadataUniversalIdentifier;

  if (!isNonEmptyString(targetObjectUniversalIdentifier)) {
    return { kind: 'broken', reason: 'missing-target-object' };
  }

  if (!objectUniversalIdentifiers.has(targetObjectUniversalIdentifier)) {
    return { kind: 'broken', reason: 'unknown-target-object' };
  }

  if (field.relationType === RelationType.ONE_TO_MANY) {
    const inverseFieldUniversalIdentifier =
      field.relationTargetFieldMetadataUniversalIdentifier;

    if (!isNonEmptyString(inverseFieldUniversalIdentifier)) {
      return { kind: 'broken', reason: 'missing-inverse-field' };
    }

    const inverseField =
      fieldsByUniversalIdentifier[inverseFieldUniversalIdentifier];

    if (
      !isDefined(inverseField) ||
      inverseField.objectMetadataUniversalIdentifier !==
        targetObjectUniversalIdentifier ||
      !isRelationFieldType(inverseField.type) ||
      inverseField.relationType !== RelationType.MANY_TO_ONE
    ) {
      return { kind: 'broken', reason: 'invalid-inverse-field' };
    }

    return {
      kind: 'resolved',
      branch: {
        field,
        relationType: field.relationType,
        targetObjectUniversalIdentifier,
        inverseFieldUniversalIdentifier,
      },
    };
  }

  return {
    kind: 'resolved',
    branch: {
      field,
      relationType: field.relationType,
      targetObjectUniversalIdentifier,
      inverseFieldUniversalIdentifier: null,
    },
  };
};

// one strict resolver shared by validation and runtime: a relation is valid
// only when its field, target object and both directions of the relation
// metadata resolve; an unresolved branch is broken, never an empty relation
export const resolveRecordAccessRelationStep = ({
  fieldUniversalIdentifier,
  currentObjectUniversalIdentifier,
  fieldsByUniversalIdentifier,
  objectUniversalIdentifiers,
}: {
  fieldUniversalIdentifier: string;
  currentObjectUniversalIdentifier: string;
  fieldsByUniversalIdentifier: Record<string, RecordAccessRelationField>;
  objectUniversalIdentifiers: ReadonlySet<string>;
}): RecordAccessRelationStepResolution => {
  const field = fieldsByUniversalIdentifier[fieldUniversalIdentifier];

  if (!isDefined(field)) {
    return { kind: 'broken', reason: 'missing-field' };
  }

  if (
    field.objectMetadataUniversalIdentifier !==
    currentObjectUniversalIdentifier
  ) {
    return { kind: 'broken', reason: 'foreign-field' };
  }

  if (!isRelationFieldType(field.type)) {
    return { kind: 'broken', reason: 'invalid-field-type' };
  }

  if (field.type !== FieldMetadataType.MORPH_RELATION) {
    const baseResolution = resolveBaseRelationBranch({
      field,
      fieldsByUniversalIdentifier,
      objectUniversalIdentifiers,
    });

    return baseResolution.kind === 'broken'
      ? baseResolution
      : { kind: 'resolved', branches: [baseResolution.branch] };
  }

  if (!isNonEmptyString(field.morphId)) {
    return { kind: 'broken', reason: 'missing-morph-id' };
  }

  const siblingFields = Object.values(fieldsByUniversalIdentifier).filter(
    (candidate) =>
      candidate.type === FieldMetadataType.MORPH_RELATION &&
      candidate.morphId === field.morphId &&
      candidate.objectMetadataUniversalIdentifier ===
        currentObjectUniversalIdentifier,
  );

  const branches: ResolvedRecordAccessRelationBranch[] = [];

  for (const siblingField of siblingFields) {
    const siblingResolution = resolveBaseRelationBranch({
      field: siblingField,
      fieldsByUniversalIdentifier,
      objectUniversalIdentifiers,
    });

    if (siblingResolution.kind === 'broken') {
      return { kind: 'broken', reason: 'broken-morph-sibling' };
    }

    branches.push(siblingResolution.branch);
  }

  if (branches.length === 0) {
    return { kind: 'broken', reason: 'broken-morph-sibling' };
  }

  return { kind: 'resolved', branches };
};
