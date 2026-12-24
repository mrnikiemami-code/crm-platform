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

  it('caps explicit grants along the inheritance chain instead of keeping the dependent grant', () => {
    const compute = (override?: Record<string, unknown>) =>
      new WorkspaceRolesPermissionsCacheService().computeForCache({
        workspaceId: 'workspace-id',
        rows: {
          role: [
            {
              id: 'role-id',
              canReadAllObjectRecords: false,
              canUpdateAllObjectRecords: false,
              canSoftDeleteAllObjectRecords: false,
              canDestroyAllObjectRecords: false,
              canUpdateAllSettings: false,
            },
          ],
          objectPermission: {
            byRoleId: new Map([
              [
                'role-id',
                [
                  {
                    objectMetadataId: 'item-id',
                    canReadObjectRecords: true,
                    canUpdateObjectRecords: true,
                    inheritsObjectPermissionsFrom: ['parent-uid'],
                  },
                  {
                    objectMetadataId: 'parent-id',
                    ...override,
                  },
                ],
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
              id: 'parent-id',
              isSystem: false,
              universalIdentifier: 'parent-uid',
              labelIdentifierFieldMetadataId: null,
            },
            {
              id: 'item-id',
              isSystem: false,
              universalIdentifier: 'item-uid',
              labelIdentifierFieldMetadataId: null,
            },
          ],
        },
      } as never)['role-id'];

    const dependantWithDeny = compute({ canReadObjectRecords: true, canUpdateObjectRecords: false })['item-id'] as ObjectPermissionsWithExplicitGrants;

    expect(dependantWithDeny.canReadObjectRecords).toBe(true);
    expect(dependantWithDeny.canUpdateObjectRecords).toBe(false);
    expect(dependantWithDeny.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: true,
      canUpdateObjectRecords: false,
    });

    const dependantWithDefault = compute()['item-id'] as ObjectPermissionsWithExplicitGrants;

    // the parent row carries no explicit grant, so access comes from the broad default only
    expect(dependantWithDefault.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
  });

  it('caps explicit grants on a dependent object when the parent is denied and the dependent is a cycle', () => {
    const computed = new WorkspaceRolesPermissionsCacheService().computeForCache({
      workspaceId: 'workspace-id',
      rows: {
        role: [
          {
            id: 'role-id',
            canReadAllObjectRecords: false,
            canUpdateAllObjectRecords: false,
            canSoftDeleteAllObjectRecords: false,
            canDestroyAllObjectRecords: false,
            canUpdateAllSettings: false,
          },
        ],
        objectPermission: {
          byRoleId: new Map([
            [
              'role-id',
              [
                {
                  objectMetadataId: 'item-id',
                  canReadObjectRecords: true,
                  canUpdateObjectRecords: true,
                  inheritsObjectPermissionsFrom: ['parent-uid'],
                },
                {
                  objectMetadataId: 'parent-id',
                  canReadObjectRecords: true,
                  canUpdateObjectRecords: true,
                  inheritsObjectPermissionsFrom: ['item-uid'],
                },
              ],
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
            id: 'parent-id',
            isSystem: false,
            universalIdentifier: 'parent-uid',
            labelIdentifierFieldMetadataId: null,
          },
          {
            id: 'item-id',
            isSystem: false,
            universalIdentifier: 'item-uid',
            labelIdentifierFieldMetadataId: null,
          },
        ],
      },
    } as never)['role-id'];

    const dependant = computed['item-id'] as ObjectPermissionsWithExplicitGrants;
    const parent = computed['parent-id'] as ObjectPermissionsWithExplicitGrants;

    expect(dependant.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
    expect(parent.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
  });
});


