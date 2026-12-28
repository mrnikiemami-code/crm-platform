import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  FieldMetadataType,
  MetadataReadability,
  MetadataWritability,
  RelationType,
} from 'twenty-shared/types';

import { getDefaultFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/get-default-flat-field-metadata-from-create-field-input.util';
import { getFlatObjectMetadataMock } from 'src/engine/metadata-modules/flat-object-metadata/__mocks__/get-flat-object-metadata.mock';
import { buildRecordOwnershipFlatFieldMetadatas } from 'src/engine/metadata-modules/object-metadata/utils/build-record-ownership-flat-field-metadatas.util';
import { type UniversalFlatFieldMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-field-metadata.type';

const applicationUniversalIdentifier = '8a5e64d7-7b15-4235-a849-cabb802e31f8';
const sourceObject = getFlatObjectMetadataMock({
  universalIdentifier: 'f59b33cb-f802-4db4-8e39-786dd7e17150',
  applicationUniversalIdentifier,
});
const workspaceMemberObject = getFlatObjectMetadataMock({
  universalIdentifier: STANDARD_OBJECTS.workspaceMember.universalIdentifier,
  applicationUniversalIdentifier:
    TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
  isSystem: true,
});

const ownershipInput = {
  sourceObject,
  workspaceMemberObject,
  sourceFields: [],
  workspaceMemberFields: [],
  applicationUniversalIdentifier,
};

const buildOwnershipCandidate = (
  overrides: Partial<UniversalFlatFieldMetadata> = {},
): UniversalFlatFieldMetadata => ({
  ...getDefaultFlatFieldMetadata({
    createFieldInput: {
      name: 'assignee',
      label: 'Assignee',
      type: FieldMetadataType.RELATION,
    },
    applicationUniversalIdentifier,
    objectMetadataUniversalIdentifier: sourceObject.universalIdentifier,
  }),
  relationTargetObjectMetadataUniversalIdentifier:
    workspaceMemberObject.universalIdentifier,
  universalSettings: {
    relationType: RelationType.MANY_TO_ONE,
    joinColumnName: 'assigneeId',
  },
  ...overrides,
});

describe('buildRecordOwnershipFlatFieldMetadatas', () => {
  it('provisions nullable role storage, a workspace member relation pair, and its index without replacing any fields', () => {
    const { flatFieldMetadatas, indexMetadatas } =
      buildRecordOwnershipFlatFieldMetadatas(ownershipInput);

    expect(flatFieldMetadatas).toMatchObject([
      {
        name: 'responsibleRoleId',
        type: FieldMetadataType.UUID,
        isSystem: true,
        isSystemSideEffect: true,
        isActive: true,
        isNullable: true,
        isUIEditable: false,
        defaultValue: null,
        writability: MetadataWritability.OPEN,
      },
      {
        name: 'responsibleMember',
        type: FieldMetadataType.RELATION,
        isNullable: true,
        isUIEditable: true,
        relationTargetObjectMetadataUniversalIdentifier:
          workspaceMemberObject.universalIdentifier,
        universalSettings: {
          relationType: RelationType.MANY_TO_ONE,
          joinColumnName: 'responsibleMemberId',
        },
      },
      {
        objectMetadataUniversalIdentifier:
          workspaceMemberObject.universalIdentifier,
        relationTargetObjectMetadataUniversalIdentifier:
          sourceObject.universalIdentifier,
        writability: MetadataWritability.SYSTEM,
        universalSettings: { relationType: RelationType.ONE_TO_MANY },
      },
    ]);
    expect(indexMetadatas).toHaveLength(1);
  });

  it('retains an existing valid owner and only adds the role field', () => {
    const { flatFieldMetadatas, indexMetadatas } =
      buildRecordOwnershipFlatFieldMetadatas({
        ...ownershipInput,
        sourceFields: [buildOwnershipCandidate()],
      });

    expect(flatFieldMetadatas.map(({ name }) => name)).toEqual([
      'responsibleRoleId',
    ]);
    expect(indexMetadatas).toEqual([]);
  });

  it.each([
    { isActive: false },
    {
      relationTargetObjectMetadataUniversalIdentifier:
        sourceObject.universalIdentifier,
    },
    { universalSettings: { relationType: RelationType.ONE_TO_MANY } },
  ])('does not treat an unusable assignee as an owner (%j)', (overrides) => {
    const { flatFieldMetadatas } = buildRecordOwnershipFlatFieldMetadatas({
      ...ownershipInput,
      sourceFields: [buildOwnershipCandidate(overrides)],
    });

    expect(
      flatFieldMetadatas.some(({ name }) => name === 'responsibleMember'),
    ).toBe(true);
  });

  it('does not replace existing metadata occupying the reserved name', () => {
    const { conflictingNames, flatFieldMetadatas } =
      buildRecordOwnershipFlatFieldMetadatas({
        ...ownershipInput,
        sourceFields: [
          buildOwnershipCandidate(),
          buildOwnershipCandidate({
            name: 'responsibleRoleId',
            type: FieldMetadataType.UUID,
            universalSettings: null,
          }),
        ],
      });

    expect(conflictingNames).toEqual(['responsibleRoleId']);
    expect(flatFieldMetadatas).toEqual([]);
  });

  it('does not provision duplicate ownership fields on a rerun', () => {
    const { flatFieldMetadatas } =
      buildRecordOwnershipFlatFieldMetadatas(ownershipInput);
    const { flatFieldMetadatas: retryFields, indexMetadatas } =
      buildRecordOwnershipFlatFieldMetadatas({
        ...ownershipInput,
        sourceFields: flatFieldMetadatas.filter(
          (field) =>
            field.objectMetadataUniversalIdentifier ===
            sourceObject.universalIdentifier,
        ),
        workspaceMemberFields: flatFieldMetadatas.filter(
          (field) =>
            field.objectMetadataUniversalIdentifier ===
            workspaceMemberObject.universalIdentifier,
        ),
      });

    expect(retryFields).toEqual([]);
    expect(indexMetadatas).toEqual([]);
  });

  it.each([
    { isSystem: true },
    { isRemote: true },
    { isUIEditable: false },
    { isActive: false },
    { readability: MetadataReadability.PRIVATE },
    { writability: MetadataWritability.APPLICATION },
    {
      applicationUniversalIdentifier:
        TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
      universalIdentifier: STANDARD_OBJECTS.workflow.universalIdentifier,
    },
  ])('does not provision ineligible objects (%j)', (overrides) => {
    expect(
      buildRecordOwnershipFlatFieldMetadatas({
        ...ownershipInput,
        sourceObject: { ...sourceObject, ...overrides },
      }).flatFieldMetadatas,
    ).toEqual([]);
  });
});
