import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import {
  FieldMetadataType,
  MetadataReadability,
  MetadataWritability,
  type ObjectsPermissions,
} from 'twenty-shared/types';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { PermissionsException } from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';
import { resolveRecordOwnershipTargetIds } from 'src/engine/twenty-orm/repository/utils/resolve-record-ownership-target-ids.util';
import { WorkspaceRepository } from 'src/engine/twenty-orm/repository/workspace-repository';
import { type CompiledStatement } from 'src/engine/twenty-orm/sql/utils/compile-named-parameters.util';
import { type WorkspaceTableShape } from 'src/engine/twenty-orm/table-shape/types/workspace-table-shape.type';

const RECORD_ID = '89b11637-b32d-4ef2-b2be-9f42f6cc3780';
const OTHER_RECORD_ID = '6e92d0fe-6113-4663-9b27-400a1727471e';
const ROLE_ID = '6289d853-5a89-4f60-9e0a-0a468257dbd4';
const OBJECT_ID = 'company-metadata-id';
const WORKSPACE_MEMBER_OBJECT_ID = 'workspace-member-metadata-id';
const WORKSPACE_ID = 'workspace-id';
const ROLE_FIELD_ID = 'role-field-id';
const MEMBER_FIELD_ID = 'member-field-id';

const makeRepository = ({
  canUpdate = true,
  canUpdateRoleField = true,
  canUpdateMemberField = true,
  isUIEditable = true,
} = {}) => {
  const fields = [
    {
      id: 'id-field-id',
      name: 'id',
      type: FieldMetadataType.UUID,
    },
    {
      id: ROLE_FIELD_ID,
      name: 'responsibleRoleId',
      type: FieldMetadataType.UUID,
      writability: MetadataWritability.OPEN,
      isSystem: true,
    },
    {
      id: MEMBER_FIELD_ID,
      name: 'accountOwner',
      type: FieldMetadataType.RELATION,
      relationTargetObjectMetadataId: WORKSPACE_MEMBER_OBJECT_ID,
      settings: {
        relationType: RelationType.MANY_TO_ONE,
        joinColumnName: 'accountOwnerId',
      },
    },
  ].map((field) => ({
    ...field,
    isActive: true,
    universalIdentifier: field.id,
  }));
  const flatObjectMetadata = {
    id: OBJECT_ID,
    universalIdentifier: OBJECT_ID,
    nameSingular: 'company',
    workspaceId: WORKSPACE_ID,
    fieldIds: fields.map(({ id }) => id),
    isActive: true,
    isSystem: false,
    isRemote: false,
    isUIEditable,
    readability: MetadataReadability.OPEN,
    writability: MetadataWritability.OPEN,
  } as FlatObjectMetadata;
  const tableShape: WorkspaceTableShape = {
    objectMetadataId: OBJECT_ID,
    nameSingular: 'company',
    schemaName: 'workspace_test',
    tableName: 'company',
    hasDeletedAtColumn: false,
    relationShapeByFieldName: {},
    columnNames: ['id', 'responsibleRoleId', 'accountOwnerId'],
    columnShapeByColumnName: Object.fromEntries(
      fields.map((field) => {
        const columnName = field.settings?.joinColumnName ?? field.name;

        return [
          columnName,
          {
            fieldMetadataId: field.id,
            columnName,
            fieldName: field.name,
            fieldMetadataType: field.type,
          },
        ];
      }),
    ),
  };
  const objectRecordsPermissions: ObjectsPermissions = {
    [OBJECT_ID]: {
      canReadObjectRecords: true,
      canUpdateObjectRecords: canUpdate,
      canSoftDeleteObjectRecords: false,
      canDestroyObjectRecords: false,
      restrictedFields: {
        [ROLE_FIELD_ID]: { canUpdate: canUpdateRoleField },
        [MEMBER_FIELD_ID]: { canUpdate: canUpdateMemberField },
      },
      rowLevelPermissionPredicates: [],
      rowLevelPermissionPredicateGroups: [],
    },
  };
  const execute = jest.fn<
    Promise<Record<string, unknown>[]>,
    [CompiledStatement]
  >();
  const runInNewTransaction = jest.fn();
  const repository = new WorkspaceRepository({
    tableShape,
    flatObjectMetadata,
    internalContext: {
      workspaceId: WORKSPACE_ID,
      objectIdByNameSingular: {
        company: OBJECT_ID,
        workspaceMember: WORKSPACE_MEMBER_OBJECT_ID,
      },
      flatObjectMetadataMaps: {
        byUniversalIdentifier: { [OBJECT_ID]: flatObjectMetadata },
        universalIdentifierById: { [OBJECT_ID]: OBJECT_ID },
      },
      flatFieldMetadataMaps: {
        byUniversalIdentifier: Object.fromEntries(
          fields.map((field) => [field.id, field]),
        ),
        universalIdentifierById: Object.fromEntries(
          fields.map(({ id }) => [id, id]),
        ),
      },
      flatRowLevelPermissionPredicateMaps: {
        byUniversalIdentifier: {},
        universalIdentifierById: {},
      },
      flatRowLevelPermissionPredicateGroupMaps: {
        byUniversalIdentifier: {},
        universalIdentifierById: {},
      },
      isRecordSharingEnabled: false,
      userWorkspaceRoleMap: {},
      apiKeyRoleMap: {},
      coreDataSource: { getRepository: jest.fn() },
    } as unknown as WorkspaceInternalContext,
    authContext: {
      type: 'system',
      workspace: { id: WORKSPACE_ID },
    } as WorkspaceAuthContext,
    executor: { execute },
    objectRecordsPermissions,
    shouldBypassPermissionChecks: false,
    shouldSkipEventEmission: true,
    isTransactional: true,
    runInNewTransaction,
    tableShapeByObjectMetadataId: () => tableShape,
    flatObjectMetadataByObjectMetadataId: () => flatObjectMetadata,
    getRepositoryForObjectMetadataId: jest.fn(),
  });

  return { repository, execute };
};

const updateOwnership = (
  repository: WorkspaceRepository,
  filter: unknown,
  data: { responsibleRoleId?: string; accountOwnerId?: string } = {
    responsibleRoleId: ROLE_ID,
  },
) =>
  repository.runMutation({
    selectQueryBuilder: repository.createQueryBuilder(),
    rowLevelPermissionsApplied: true,
    kind: 'update',
    columnsToReturn: ['id'],
    data,
    ownershipTargetIds: resolveRecordOwnershipTargetIds(filter),
    isBulkUpdate: true,
  });

describe('record ownership writes', () => {
  it('accepts only bounded and explicit targets', () => {
    expect(
      resolveRecordOwnershipTargetIds({
        id: { in: [RECORD_ID, RECORD_ID.toUpperCase()] },
      }),
    ).toEqual([RECORD_ID]);
    expect(resolveRecordOwnershipTargetIds({ id: { eq: RECORD_ID } })).toEqual([
      RECORD_ID,
    ]);
    for (const filter of [
      {},
      { id: { in: [] } },
      { id: { in: ['invalid'] } },
      { id: { in: Array(QUERY_MAX_RECORDS + 1).fill(RECORD_ID) } },
      { id: { in: [RECORD_ID], neq: OTHER_RECORD_ID } },
      { id: { in: [RECORD_ID] }, or: [{ id: { eq: OTHER_RECORD_ID } }] },
    ]) {
      expect(resolveRecordOwnershipTargetIds(filter)).toBeUndefined();
    }
  });

  it.each([
    { canUpdate: false },
    { canUpdateRoleField: false },
    { isUIEditable: false },
  ])(
    'denies a role write without effective ownership eligibility (%j)',
    async (permissions) => {
      const { repository, execute } = makeRepository(permissions);

      await expect(
        updateOwnership(repository, { id: { in: [RECORD_ID] } }),
      ).rejects.toThrow(PermissionsException);
      await expect(
        repository.insert({ id: RECORD_ID, responsibleRoleId: ROLE_ID }),
      ).rejects.toThrow(PermissionsException);
      await expect(
        repository.updateMany([
          {
            criteria: RECORD_ID,
            partialEntity: { responsibleRoleId: ROLE_ID },
          },
        ]),
      ).rejects.toThrow(PermissionsException);
      await expect(
        repository
          .createQueryBuilder()
          .update()
          .set({ responsibleRoleId: ROLE_ID })
          .execute(),
      ).rejects.toThrow(PermissionsException);
      expect(execute).not.toHaveBeenCalled();
    },
  );

  it('denies bulk updates to the existing member assignment when its field is restricted', async () => {
    const { repository, execute } = makeRepository({
      canUpdateMemberField: false,
    });

    await expect(
      updateOwnership(
        repository,
        { id: { eq: RECORD_ID } },
        { accountOwnerId: OTHER_RECORD_ID },
      ),
    ).rejects.toThrow(PermissionsException);
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not update any target if one requested record is missing or not writable', async () => {
    const { repository, execute } = makeRepository();

    execute.mockResolvedValueOnce([{ company_id: RECORD_ID }]);
    await expect(
      updateOwnership(repository, { id: { in: [RECORD_ID, OTHER_RECORD_ID] } }),
    ).rejects.toThrow(PermissionsException);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('checks and locks destination roles in the current workspace before writing', async () => {
    const { repository, execute } = makeRepository();

    execute
      .mockResolvedValueOnce([{ company_id: RECORD_ID }])
      .mockResolvedValueOnce([]);

    await expect(
      updateOwnership(repository, { id: { in: [RECORD_ID] } }),
    ).rejects.toThrow(PermissionsException);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[1][0]).toMatchObject({
      text: expect.stringContaining('FOR KEY SHARE'),
      values: [WORKSPACE_ID, ROLE_ID],
    });
  });
});
