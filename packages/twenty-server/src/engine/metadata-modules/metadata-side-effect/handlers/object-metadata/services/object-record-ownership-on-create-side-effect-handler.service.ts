import { msg } from '@lingui/core/macro';
import { Injectable } from '@nestjs/common';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { fromArrayToUniqueKeyRecord, isDefined } from 'twenty-shared/utils';

import { MetadataSideEffectExceptionCode } from 'src/engine/metadata-modules/metadata-side-effect/exceptions/metadata-side-effect-exception-code';
import {
  type BuildSideEffectsArgs,
  MetadataSideEffectHandler,
} from 'src/engine/metadata-modules/metadata-side-effect/interfaces/base-metadata-side-effect-handler.service';
import { type MetadataSideEffectResult } from 'src/engine/metadata-modules/metadata-side-effect/types/metadata-side-effect-result.type';
import {
  buildRecordOwnershipFlatFieldMetadatas,
  isRecordOwnershipObject,
} from 'src/engine/metadata-modules/object-metadata/utils/build-record-ownership-flat-field-metadatas.util';

@Injectable()
export class ObjectRecordOwnershipOnCreateSideEffectHandlerService extends MetadataSideEffectHandler(
  {
    operation: 'create',
    metadataName: 'objectMetadata',
    name: 'objectRecordOwnershipOnCreate',
    description:
      'Provision record ownership fields on eligible local business objects, keeping any individual owner declared by the caller.',
  },
) {
  buildSideEffects({
    flatEntity: sourceObject,
    allFlatEntityOperationRecordByMetadataName,
    relatedFlatEntityMaps,
  }: BuildSideEffectsArgs<'objectMetadata'>): MetadataSideEffectResult {
    if (!isRecordOwnershipObject(sourceObject)) {
      return { status: 'noop' };
    }

    const workspaceMemberIdentifier =
      STANDARD_OBJECTS.workspaceMember.universalIdentifier;
    const workspaceMemberObject =
      relatedFlatEntityMaps.flatObjectMetadataMaps.byUniversalIdentifier[
        workspaceMemberIdentifier
      ];

    if (!isDefined(workspaceMemberObject)) {
      return {
        status: 'fail',
        type: 'create',
        metadataName: 'objectMetadata',
        flatEntityMinimalInformation: {
          universalIdentifier: sourceObject.universalIdentifier,
          nameSingular: sourceObject.nameSingular,
        },
        errors: [
          {
            code: MetadataSideEffectExceptionCode.SIDE_EFFECT_PARENT_METADATA_NOT_FOUND,
            message:
              'Cannot provision record ownership without workspace member metadata',
            userFriendlyMessage: msg`Workspace member metadata is missing`,
          },
        ],
      };
    }

    const pendingFields = Object.values(
      allFlatEntityOperationRecordByMetadataName.fieldMetadata
        ?.flatEntityToCreate ?? {},
    ).filter(isDefined);
    const { flatFieldMetadatas, indexMetadatas, conflictingNames } =
      buildRecordOwnershipFlatFieldMetadatas({
        sourceObject,
        workspaceMemberObject,
        sourceFields: pendingFields.filter(
          (field) =>
            field.objectMetadataUniversalIdentifier ===
            sourceObject.universalIdentifier,
        ),
        workspaceMemberFields: [
          ...workspaceMemberObject.fieldUniversalIdentifiers
            .map(
              (identifier) =>
                relatedFlatEntityMaps.flatFieldMetadataMaps
                  .byUniversalIdentifier[identifier],
            )
            .filter(isDefined),
          ...pendingFields.filter(
            (field) =>
              field.objectMetadataUniversalIdentifier ===
              workspaceMemberIdentifier,
          ),
        ],
        applicationUniversalIdentifier:
          sourceObject.applicationUniversalIdentifier,
      });

    if (conflictingNames.length > 0) {
      return {
        status: 'fail',
        type: 'create',
        metadataName: 'objectMetadata',
        flatEntityMinimalInformation: {
          universalIdentifier: sourceObject.universalIdentifier,
          nameSingular: sourceObject.nameSingular,
        },
        errors: [
          {
            code: MetadataSideEffectExceptionCode.RESERVED_SYSTEM_UNIVERSAL_IDENTIFIER,
            message: `Record ownership field or column names are reserved: ${conflictingNames.join(', ')}`,
            userFriendlyMessage: msg`One or more field names are reserved for record ownership`,
          },
        ],
      };
    }

    return {
      status: 'success',
      operations: {
        fieldMetadata: {
          flatEntityToCreate: fromArrayToUniqueKeyRecord({
            array: flatFieldMetadatas,
            uniqueKey: 'universalIdentifier',
          }),
        },
        index: {
          flatEntityToCreate: fromArrayToUniqueKeyRecord({
            array: indexMetadatas,
            uniqueKey: 'universalIdentifier',
          }),
        },
      },
    };
  }
}
