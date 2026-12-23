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

const toBranch = ({
  flatFieldMetadata,
  flatFieldMetadataMaps,
  flatObjectMetadataMaps,
}: {
  flatFieldMetadata: RelationFlatFieldMetadata;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
}): RecordAccessRuntimeBranch[] => {
  const targetFlatObjectMetadata = findFlatEntityByIdInFlatEntityMaps({
    flatEntityId: flatFieldMetadata.relationTargetObjectMetadataId,
    flatEntityMaps: flatObjectMetadataMaps,
  });

  if (!isDefined(targetFlatObjectMetadata)) {
    return [];
  }

  const relationType = flatFieldMetadata.settings?.relationType;

  if (relationType === RelationType.MANY_TO_ONE) {
    return [
      {
        kind: 'many-to-one',
        joinColumnName: getJoinColumnName(flatFieldMetadata),
        targetFlatObjectMetadata,
      },
    ];
  }

  if (relationType !== RelationType.ONE_TO_MANY) {
    return [];
  }

  const inverseFlatFieldMetadata = findFlatEntityByIdInFlatEntityMaps({
    flatEntityId: flatFieldMetadata.relationTargetFieldMetadataId,
    flatEntityMaps: flatFieldMetadataMaps,
  });

  if (
    !isDefined(inverseFlatFieldMetadata) ||
    !isMorphOrRelationFlatFieldMetadata(inverseFlatFieldMetadata) ||
    inverseFlatFieldMetadata.settings?.relationType !== RelationType.MANY_TO_ONE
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
};

// a MORPH step follows every sibling field of its morph group; an unknown,
// foreign or non-relation field resolves to no branch and therefore to FALSE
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
}): RecordAccessRuntimeBranch[] => {
  const flatFieldMetadata =
    flatFieldMetadataMaps.byUniversalIdentifier[fieldUniversalIdentifier];

  if (
    !isDefined(flatFieldMetadata) ||
    flatFieldMetadata.objectMetadataId !== flatObjectMetadata.id ||
    !isMorphOrRelationFlatFieldMetadata(flatFieldMetadata)
  ) {
    return [];
  }

  const siblingFlatFieldMetadatas =
    flatFieldMetadata.type === FieldMetadataType.MORPH_RELATION &&
    isDefined(flatFieldMetadata.morphId)
      ? getRelationFlatFieldMetadatasOfObject({
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }).filter(
          (candidate) =>
            candidate.type === FieldMetadataType.MORPH_RELATION &&
            candidate.morphId === flatFieldMetadata.morphId,
        )
      : [flatFieldMetadata];

  return siblingFlatFieldMetadatas.flatMap((siblingFlatFieldMetadata) =>
    toBranch({
      flatFieldMetadata: siblingFlatFieldMetadata,
      flatFieldMetadataMaps,
      flatObjectMetadataMaps,
    }),
  );
};
