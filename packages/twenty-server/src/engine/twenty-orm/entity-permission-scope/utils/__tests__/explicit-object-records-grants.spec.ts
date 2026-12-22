import { WorkspaceRolesPermissionsCacheService } from 'src/engine/metadata-modules/role/services/workspace-roles-permissions-cache.service';
import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';
import { grant } from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { computePermissionIntersection } from 'src/engine/twenty-orm/utils/compute-permission-intersection.util';

const ANCHOR_ID = 'anchor-id';

const computeRolePermissions = ({
  canReadAllObjectRecords,
  override,
}: {
  canReadAllObjectRecords: boolean;
  override?: Record<string, unknown>;
}) =>
  new WorkspaceRolesPermissionsCacheService().computeForCache({
    workspaceId: 'workspace-id',
    rows: {
      role: [
        {
          id: 'role-id',
          canReadAllObjectRecords,
          canUpdateAllObjectRecords: canReadAllObjectRecords,
          canSoftDeleteAllObjectRecords: false,
          canDestroyAllObjectRecords: false,
          canUpdateAllSettings: false,
        },
      ],
      objectPermission: {
        byRoleId: new Map([
          [
            'role-id',
            override ? [{ objectMetadataId: ANCHOR_ID, ...override }] : [],
          ],
        ]),
      },
      rolePermissionFlag: { byRoleId: new Map() },
      permissionFlag: [],
      fieldPermission: { byRoleId: new Map() },
      rowLevelPermissionPredicate: { byRoleId: new Map() },
      rowLevelPermissionPredicateGroup: { byRoleId: new Map() },
      objectMetadata: [
        {
          id: ANCHOR_ID,
          isSystem: false,
          universalIdentifier: 'anchor-uid',
          labelIdentifierFieldMetadataId: null,
        },
      ],
    },
  } as never)['role-id'][ANCHOR_ID] as ObjectPermissionsWithExplicitGrants;

describe('explicit object records grants', () => {
  it('records no explicit grant for access that only comes from a broad default', () => {
    const permissions = computeRolePermissions({
      canReadAllObjectRecords: true,
    });

    expect(permissions.canReadObjectRecords).toBe(true);
    expect(permissions.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
  });

  it('records the grant of an explicit override on a default-deny role', () => {
    const permissions = computeRolePermissions({
      canReadAllObjectRecords: false,
      override: { canReadObjectRecords: true, canUpdateObjectRecords: null },
    });

    expect(permissions.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: true,
      canUpdateObjectRecords: false,
    });
  });

  it('keeps an explicit grant only when every intersected role holds it', () => {
    const explicitRole = { [ANCHOR_ID]: grant({ read: true, update: true }) };
    const defaultRole = {
      [ANCHOR_ID]: grant({
        read: true,
        update: true,
        explicitRead: false,
        explicitUpdate: false,
      }),
    };

    const intersected = computePermissionIntersection([
      explicitRole,
      defaultRole,
    ])[ANCHOR_ID] as ObjectPermissionsWithExplicitGrants;

    expect(intersected.canReadObjectRecords).toBe(true);
    expect(intersected.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
  });

  it('drops the explicit grant when a role has no entry for the anchor', () => {
    const intersected = computePermissionIntersection([
      { [ANCHOR_ID]: grant({ read: true, update: true }) },
      {},
    ])[ANCHOR_ID] as ObjectPermissionsWithExplicitGrants;

    expect(intersected.explicitObjectRecordsGrants?.canReadObjectRecords).toBe(
      false,
    );
  });
});
