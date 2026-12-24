import { isNonEmptyString } from '@sniptt/guards';
import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { computeMorphOrRelationFieldJoinColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-morph-or-relation-field-join-column-name.util';
import { type MorphOrRelationFieldMetadataType } from 'src/engine/metadata-modules/field-metadata/types/morph-or-relation-field-metadata-type.type';
import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { isMorphOrRelationFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-morph-or-relation-flat-field-metadata.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { getRelationFlatFieldMetadatasOfObject } from 'src/engine/twenty-orm/utils/get-relation-flat-field-metadatas-of-object.util';
import {
  type RecordAccessRelationField,
  getRecordAccessRelationType,
  resolveRecordAccessRelationStep,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-relation-step.util';

export type RecordAccessRuntimeBranch =
  | {
      kind: 'many-to-one';
      joinColumnName: string;
      targetFlatObjectMetadata: FlatObjectMetadata;
    }
  | {
      kind: 'one-to-many';
      childJoinColumnName: string;
      targetFlatObjectMetadata: FlatObjectMetadata;
    };

export type RecordAccessRuntimeStepResolution =
  | { kind: 'resolved'; branches: RecordAccessRuntimeBranch[] }
  | { kind: 'broken'; reason: string };

type RelationFlatFieldMetadata =
  OrmFlatFieldMetadata<MorphOrRelationFieldMetadataType>;

const getJoinColumnName = (
  flatFieldMetadata: RelationFlatFieldMetadata,
): string => {
  const joinColumnName = isPlainObject(flatFieldMetadata.settings)
    ? (flatFieldMetadata.settings as { joinColumnName?: unknown })
        .joinColumnName
    : undefined;

  return isNonEmptyString(joinColumnName)
    ? joinColumnName
    : computeMorphOrRelationFieldJoinColumnName({
        name: flatFieldMetadata.name,
      });
};

const toFlatRelationField = ({
  flatFieldMetadata,
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
}: {
  flatFieldMetadata: OrmFlatFieldMetadata;
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
}): RecordAccessRelationField => ({
  universalIdentifier: flatFieldMetadata.universalIdentifier,
  objectMetadataUniversalIdentifier:
    flatObjectMetadataMaps.universalIdentifierById[
      flatFieldMetadata.objectMetadataId
    ] ?? flatFieldMetadata.objectMetadataUniversalIdentifier,
  type: flatFieldMetadata.type,
  relationType: isMorphOrRelationFlatFieldMetadata(flatFieldMetadata)
    ? getRecordAccessRelationType(flatFieldMetadata.settings)
    : undefined,
  relationTargetObjectMetadataUniversalIdentifier:
    flatFieldMetadata.relationTargetObjectMetadataUniversalIdentifier ??
    (flatFieldMetadata.relationTargetObjectMetadataId
      ? flatObjectMetadataMaps.universalIdentifierById[
          flatFieldMetadata.relationTargetObjectMetadataId
        ]
      : undefined),
  relationTargetFieldMetadataUniversalIdentifier:
    ('relationTargetFieldMetadataUniversalIdentifier' in flatFieldMetadata
      ? (flatFieldMetadata.relationTargetFieldMetadataUniversalIdentifier as
          | string
          | null
          | undefined)
      : undefined) ??
    (flatFieldMetadata.relationTargetFieldMetadataId
      ? flatFieldMetadataMaps.universalIdentifierById[
          flatFieldMetadata.relationTargetFieldMetadataId
        ]
      : undefined),
  morphId: flatFieldMetadata.morphId,
});

const resolveBranchFieldMetadata = ({
  resolvedFieldUniversalIdentifier,
  flatFieldMetadataMaps,
}: {
  resolvedFieldUniversalIdentifier: string;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
}) =>
  flatFieldMetadataMaps.byUniversalIdentifier[
    resolvedFieldUniversalIdentifier
  ];

// the strict resolver works on universal identifiers; the runtime maps every
// branch back to the concrete field metadata of this workspace
const toRuntimeResolution = ({
  resolution,
  flatFieldMetadataMaps,
  flatObjectMetadataMaps,
}: {
  resolution: ReturnType<typeof resolveRecordAccessRelationStep>;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
}): RecordAccessRuntimeStepResolution => {
  if (resolution.kind === 'broken') {
    return { kind: 'broken', reason: resolution.reason };
  }

  const branches = resolution.branches.flatMap(
    (resolvedBranch): RecordAccessRuntimeBranch[] => {
      const flatFieldMetadata = resolveBranchFieldMetadata({
        resolvedFieldUniversalIdentifier:
          resolvedBranch.field.universalIdentifier,
        flatFieldMetadataMaps,
      });

      if (
        !isDefined(flatFieldMetadata) ||
        !isMorphOrRelationFlatFieldMetadata(flatFieldMetadata)
      ) {
        return [];
      }

      const targetFlatObjectMetadata = findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: flatFieldMetadata.relationTargetObjectMetadataId,
        flatEntityMaps: flatObjectMetadataMaps,
      });

      if (!isDefined(targetFlatObjectMetadata)) {
        return [];
      }

      if (resolvedBranch.relationType === RelationType.MANY_TO_ONE) {
        return [
          {
            kind: 'many-to-one',
            joinColumnName: getJoinColumnName(flatFieldMetadata),
            targetFlatObjectMetadata,
          },
        ];
      }

      const inverseFlatFieldMetadata = findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: flatFieldMetadata.relationTargetFieldMetadataId,
        flatEntityMaps: flatFieldMetadataMaps,
      });

      if (
        !isDefined(inverseFlatFieldMetadata) ||
        !isMorphOrRelationFlatFieldMetadata(inverseFlatFieldMetadata)
      ) {
        return [];
      }

      return [
        {
          kind: 'one-to-many',
          childJoinColumnName: getJoinColumnName(inverseFlatFieldMetadata),
          targetFlatObjectMetadata,
        },
      ];
    },
  );

  // a branch the strict resolver admitted but the runtime cannot map is the
  // same broken metadata, never an empty relation
  return branches.length === 0
    ? { kind: 'broken', reason: 'runtime-branch-unmapped' }
    : { kind: 'resolved', branches };
};

// a MORPH step follows every sibling field of its morph group; an unknown,
// foreign or non-relation field resolves to broken metadata, never to "no
// branch"
export const resolveRecordAccessRuntimeStep = ({
  fieldUniversalIdentifier,
  flatObjectMetadata,
  flatFieldMetadataMaps,
  flatObjectMetadataMaps,
}: {
  fieldUniversalIdentifier: string;
  flatObjectMetadata: FlatObjectMetadata;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
}): RecordAccessRuntimeStepResolution => {
  const flatFieldMetadata =
    flatFieldMetadataMaps.byUniversalIdentifier[fieldUniversalIdentifier];

  if (
    !isDefined(flatFieldMetadata) ||
    flatFieldMetadata.objectMetadataId !== flatObjectMetadata.id
  ) {
    return { kind: 'broken', reason: 'missing-field' };
  }

  if (!isMorphOrRelationFlatFieldMetadata(flatFieldMetadata)) {
    return { kind: 'broken', reason: 'invalid-field-type' };
  }

  // the strict resolver sees every relation of the current object plus the
  // inverse field of each relation on its target object, so an O2M step is
  // checked against the same inverse metadata the runtime traverses
  const relationFieldsByUniversalIdentifier: Record<
    string,
    RecordAccessRelationField
  > = {};

  for (const relationField of getRelationFlatFieldMetadatasOfObject({
    flatObjectMetadata,
    flatFieldMetadataMaps,
  })) {
    relationFieldsByUniversalIdentifier[relationField.universalIdentifier] =
      toFlatRelationField({
        flatFieldMetadata: relationField,
        flatObjectMetadataMaps,
        flatFieldMetadataMaps,
      });

    const inverseUniversalIdentifier =
      relationField.relationTargetFieldMetadataId
        ? flatFieldMetadataMaps.universalIdentifierById[
            relationField.relationTargetFieldMetadataId
          ]
        : undefined;
    const inverseField = inverseUniversalIdentifier
      ? flatFieldMetadataMaps.byUniversalIdentifier[inverseUniversalIdentifier]
      : undefined;

    if (isDefined(inverseField)) {
      relationFieldsByUniversalIdentifier[inverseField.universalIdentifier] =
        toFlatRelationField({
          flatFieldMetadata: inverseField,
          flatObjectMetadataMaps,
          flatFieldMetadataMaps,
        });
    }
  }

  const fieldMetadataByUniversalIdentifier =
    flatFieldMetadataMaps.byUniversalIdentifier;
  const objectUniversalIdentifiers = new Set(
    Object.values(flatObjectMetadataMaps.byUniversalIdentifier)
      .filter(isDefined)
      .map((objectMetadata) => objectMetadata.universalIdentifier),
  );

  // a morph group may name a sibling whose field metadata is missing from the
  // maps; the strict resolver must still see that sibling and report broken
  if (flatFieldMetadata.type === FieldMetadataType.MORPH_RELATION) {
    for (const siblingField of Object.values(
      fieldMetadataByUniversalIdentifier,
    )) {
      if (
        !isDefined(siblingField) ||
        siblingField.type !== FieldMetadataType.MORPH_RELATION ||
        siblingField.morphId !== flatFieldMetadata.morphId ||
        siblingField.objectMetadataId !== flatObjectMetadata.id
      ) {
        continue;
      }

      relationFieldsByUniversalIdentifier[siblingField.universalIdentifier] =
        toFlatRelationField({
          flatFieldMetadata: siblingField,
          flatObjectMetadataMaps,
          flatFieldMetadataMaps,
        });
    }
  }

  const resolution = resolveRecordAccessRelationStep({
    fieldUniversalIdentifier,
    currentObjectUniversalIdentifier:
      flatObjectMetadata.universalIdentifier,
    fieldsByUniversalIdentifier: relationFieldsByUniversalIdentifier,
    objectUniversalIdentifiers,
  });

  return toRuntimeResolution({
    resolution,
    flatFieldMetadataMaps,
    flatObjectMetadataMaps,
  });
};
