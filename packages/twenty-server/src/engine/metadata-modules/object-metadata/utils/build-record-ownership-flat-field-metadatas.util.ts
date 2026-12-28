import {
  getFieldUniversalIdentifier,
  TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
} from 'twenty-shared/application';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  FieldMetadataType,
  MetadataWritability,
  RelationType,
} from 'twenty-shared/types';
import {
  findRecordOwnershipMemberField,
  isDefined,
  isRecordOwnershipObjectEligible,
  isRecordOwnershipRoleField,
  RECORD_OWNERSHIP_ROLE_FIELD_NAME,
} from 'twenty-shared/utils';

import { generateMorphOrRelationFlatFieldMetadataPair } from 'src/engine/metadata-modules/flat-field-metadata/utils/generate-morph-or-relation-flat-field-metadata-pair.util';
import { getDefaultFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/get-default-flat-field-metadata-from-create-field-input.util';
import { isMorphOrRelationUniversalFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-morph-or-relation-flat-field-metadata.util';
import {
  RESPONSIBLE_MEMBER_FIELD_LABEL,
  RESPONSIBLE_ROLE_FIELD_LABEL,
} from 'src/engine/metadata-modules/object-metadata/constants/custom-object-default-field-properties.constant';
import { type UniversalFlatFieldMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-field-metadata.type';
import { type UniversalFlatIndexMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-index-metadata.type';
import { type UniversalFlatObjectMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-object-metadata.type';

const STANDARD_RECORD_OWNERSHIP_OBJECT_IDENTIFIERS = new Set<string>([
  STANDARD_OBJECTS.company.universalIdentifier,
  STANDARD_OBJECTS.person.universalIdentifier,
  STANDARD_OBJECTS.opportunity.universalIdentifier,
  STANDARD_OBJECTS.task.universalIdentifier,
  STANDARD_OBJECTS.note.universalIdentifier,
]);

const RESPONSIBLE_MEMBER_FIELD_NAME = 'responsibleMember';
const RESPONSIBLE_MEMBER_JOIN_COLUMN_NAME = 'responsibleMemberId';

export const isRecordOwnershipObject = (
  objectMetadata: UniversalFlatObjectMetadata,
): boolean =>
  isRecordOwnershipObjectEligible(objectMetadata) &&
  (objectMetadata.applicationUniversalIdentifier !==
    TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER ||
    STANDARD_RECORD_OWNERSHIP_OBJECT_IDENTIFIERS.has(
      objectMetadata.universalIdentifier,
    ));

const getJoinColumnName = (fieldMetadata: UniversalFlatFieldMetadata) =>
  isMorphOrRelationUniversalFlatFieldMetadata(fieldMetadata) &&
  fieldMetadata.universalSettings.relationType === RelationType.MANY_TO_ONE
    ? fieldMetadata.universalSettings.joinColumnName
    : undefined;

const occupiesName = (
  fieldMetadatas: readonly UniversalFlatFieldMetadata[],
  name: string,
) =>
  fieldMetadatas.some(
    (field) => field.name === name || getJoinColumnName(field) === name,
  );

type BuildRecordOwnershipFlatFieldMetadatasArgs = {
  sourceObject: UniversalFlatObjectMetadata;
  workspaceMemberObject: UniversalFlatObjectMetadata;
  sourceFields: readonly UniversalFlatFieldMetadata[];
  workspaceMemberFields: readonly UniversalFlatFieldMetadata[];
  applicationUniversalIdentifier: string;
};

export const buildRecordOwnershipFlatFieldMetadatas = ({
  sourceObject,
  workspaceMemberObject,
  sourceFields,
  workspaceMemberFields,
  applicationUniversalIdentifier,
}: BuildRecordOwnershipFlatFieldMetadatasArgs) => {
  const flatFieldMetadatas: UniversalFlatFieldMetadata[] = [];
  const indexMetadatas: UniversalFlatIndexMetadata[] = [];
  const conflictingNames: string[] = [];

  if (!isRecordOwnershipObject(sourceObject)) {
    return { flatFieldMetadatas, indexMetadatas, conflictingNames };
  }

  // Using the source identity keeps the reverse field stable when the object is renamed.
  const reverseFieldName = `responsibilities${sourceObject.universalIdentifier.replace(/-/g, '')}`;
  const getUniversalIdentifier = (
    object: UniversalFlatObjectMetadata,
    name: string,
  ) =>
    getFieldUniversalIdentifier({
      applicationUniversalIdentifier,
      objectUniversalIdentifier: object.universalIdentifier,
      name,
    });

  if (
    !sourceFields.some(
      (field) => isRecordOwnershipRoleField(field) && field.isActive,
    )
  ) {
    if (occupiesName(sourceFields, RECORD_OWNERSHIP_ROLE_FIELD_NAME)) {
      conflictingNames.push(RECORD_OWNERSHIP_ROLE_FIELD_NAME);
    } else {
      flatFieldMetadatas.push(
        getDefaultFlatFieldMetadata({
          createFieldInput: {
            universalIdentifier: getUniversalIdentifier(
              sourceObject,
              RECORD_OWNERSHIP_ROLE_FIELD_NAME,
            ),
            type: FieldMetadataType.UUID,
            name: RECORD_OWNERSHIP_ROLE_FIELD_NAME,
            label: RESPONSIBLE_ROLE_FIELD_LABEL,
            icon: 'IconUsers',
            isSystem: true,
            isNullable: true,
            isUIEditable: false,
          },
          applicationUniversalIdentifier,
          objectMetadataUniversalIdentifier: sourceObject.universalIdentifier,
          isSystemSideEffect: true,
        }),
      );
    }
  }

  const existingOwner = findRecordOwnershipMemberField(
    sourceFields,
    (field) =>
      field.type === FieldMetadataType.RELATION &&
      field.relationTargetObjectMetadataUniversalIdentifier ===
        workspaceMemberObject.universalIdentifier &&
      isDefined(getJoinColumnName(field)),
  );

  if (isDefined(existingOwner)) {
    return { flatFieldMetadatas, indexMetadatas, conflictingNames };
  }

  const relationConflicts = [
    ...[
      RESPONSIBLE_MEMBER_FIELD_NAME,
      RESPONSIBLE_MEMBER_JOIN_COLUMN_NAME,
    ].filter((name) => occupiesName(sourceFields, name)),
    ...[reverseFieldName].filter((name) =>
      occupiesName(workspaceMemberFields, name),
    ),
  ];

  if (relationConflicts.length > 0) {
    return {
      flatFieldMetadatas: [],
      indexMetadatas: [],
      conflictingNames: [...conflictingNames, ...relationConflicts],
    };
  }

  const {
    flatFieldMetadatas: relationFields,
    indexMetadatas: relationIndexes,
  } = generateMorphOrRelationFlatFieldMetadataPair({
    sourceFlatObjectMetadata: sourceObject,
    targetFlatObjectMetadata: workspaceMemberObject,
    targetFlatFieldMetadataType: FieldMetadataType.RELATION,
    applicationUniversalIdentifier,
    sourceFlatObjectMetadataJoinColumnName: RESPONSIBLE_MEMBER_JOIN_COLUMN_NAME,
    sourceFieldUniversalIdentifier: getUniversalIdentifier(
      sourceObject,
      RESPONSIBLE_MEMBER_FIELD_NAME,
    ),
    targetFieldUniversalIdentifier: getUniversalIdentifier(
      workspaceMemberObject,
      reverseFieldName,
    ),
    targetFieldName: reverseFieldName,
    isSystemSideEffect: true,
    createFieldInput: {
      name: RESPONSIBLE_MEMBER_FIELD_NAME,
      label: RESPONSIBLE_MEMBER_FIELD_LABEL,
      icon: 'IconUsers',
      type: FieldMetadataType.RELATION,
      isNullable: true,
      isUIEditable: true,
      relationCreationPayload: {
        type: RelationType.MANY_TO_ONE,
        targetObjectMetadataId: workspaceMemberObject.universalIdentifier,
        targetFieldLabel: sourceObject.labelPlural,
        targetFieldIcon: sourceObject.icon ?? 'IconUsers',
      },
    },
  });

  const [memberField, reverseField] = relationFields;

  flatFieldMetadatas.push(memberField, {
    ...reverseField,
    isUIEditable: false,
    writability: MetadataWritability.SYSTEM,
  });
  indexMetadatas.push(...relationIndexes);

  return { flatFieldMetadatas, indexMetadatas, conflictingNames };
};
