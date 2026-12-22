import { type ApiKeyRoleService } from 'src/engine/core-modules/api-key/services/api-key-role.service';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { RecordCrudException } from 'src/engine/core-modules/record-crud/exceptions/record-crud.exception';
import { CommonApiContextBuilderService } from 'src/engine/core-modules/record-crud/services/common-api-context-builder.service';
import { type WorkspaceManyOrAllFlatEntityMapsCacheService } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service';
import { type UserRoleService } from 'src/engine/metadata-modules/user-role/user-role.service';
import {
  ALL_SCOPE_OBJECTS,
  DECLARED,
  anchorField,
  buildScopeRelationField,
  toMaps,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const buildService = () => {
  const flatEntityMapsCacheService = {
    getOrRecomputeManyOrAllFlatEntityMaps: jest.fn().mockResolvedValue({
      flatObjectMetadataMaps: toMaps(
        ALL_SCOPE_OBJECTS.map((object) => ({ ...object, fieldIds: [] })),
      ),
      flatFieldMetadataMaps: toMaps([anchorField, buildScopeRelationField()]),
      flatIndexMaps: toMaps([]),
    }),
  } as unknown as WorkspaceManyOrAllFlatEntityMapsCacheService;
  const workspaceCacheService = {
    getOrRecompute: jest.fn().mockResolvedValue({
      rolesPermissions: {},
      entityPermissionScopeDeclaration: DECLARED,
    }),
  } as unknown as WorkspaceCacheService;

  return new CommonApiContextBuilderService(
    flatEntityMapsCacheService,
    workspaceCacheService,
    {} as UserRoleService,
    {} as ApiKeyRoleService,
  );
};

const authContext = {
  workspace: { id: 'workspace-id' },
} as WorkspaceAuthContext;

describe('CommonApiContextBuilderService permission-scoped objects', () => {
  it('refuses role-less access to a permission-scoped object', async () => {
    await expect(
      buildService().build({
        authContext,
        objectName: 'workRecord',
        rolePermissionConfig: { shouldBypassPermissionChecks: true },
      }),
    ).rejects.toThrow(RecordCrudException);
  });

  it('refuses role-less access to a permission scope registry', async () => {
    await expect(
      buildService().build({
        authContext,
        objectName: 'accessScope',
        rolePermissionConfig: { shouldBypassPermissionChecks: true },
      }),
    ).rejects.toThrow('cannot be accessed without a role');
  });

  it('keeps role-less access to unregistered objects', async () => {
    const context = await buildService().build({
      authContext,
      objectName: 'person',
      rolePermissionConfig: { shouldBypassPermissionChecks: true },
    });

    expect(context.flatObjectMetadata.nameSingular).toBe('person');
  });

  it('lets a role-scoped caller reach a permission-scoped object', async () => {
    const context = await buildService().build({
      authContext,
      objectName: 'workRecord',
      rolePermissionConfig: { unionOf: ['role-id'] },
    });

    expect(context.flatObjectMetadata.nameSingular).toBe('workRecord');
  });
});
