import { type ObjectsPermissions } from 'twenty-shared/types';

import { applyObjectPermissionInheritance } from 'src/engine/metadata-modules/role/utils/apply-object-permission-inheritance.util';
import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';
import { computePermissionIntersection } from 'src/engine/twenty-orm/utils/compute-permission-intersection.util';

const permissions = (
  overrides: Partial<ObjectPermissionsWithExplicitGrants> = {},
): ObjectPermissionsWithExplicitGrants => ({
  canReadObjectRecords: true,
  canUpdateObjectRecords: true,
  canSoftDeleteObjectRecords: true,
  canDestroyObjectRecords: true,
  explicitObjectRecordsGrants: {
    canReadObjectRecords: true,
    canUpdateObjectRecords: true,
  },
  restrictedFields: {},
  rowLevelPermissionPredicates: [],
  rowLevelPermissionPredicateGroups: [],
  ...overrides,
});

const IDS = new Map([
  ['invoice-uid', 'invoice'],
  ['item-uid', 'item'],
  ['detail-uid', 'detail'],
]);

const apply = <TObjectsPermissions extends ObjectsPermissions>(
  objectsPermissions: TObjectsPermissions,
) => {
  applyObjectPermissionInheritance({
    objectsPermissions,
    objectMetadataIdByUniversalIdentifier: IDS,
  });

  return objectsPermissions;
};

describe('applyObjectPermissionInheritance', () => {
  it('caps a dependent object along a multi-level chain without touching field permissions', () => {
    const result = apply({
      detail: permissions({
        inheritsObjectPermissionsFrom: ['item-uid'],
        restrictedFields: { amount: { canRead: false, canUpdate: false } },
      }),
      item: permissions({
        canUpdateObjectRecords: false,
        inheritsObjectPermissionsFrom: ['invoice-uid'],
      }),
      invoice: permissions({ canDestroyObjectRecords: false }),
    });

    expect(result.item).toMatchObject({
      canReadObjectRecords: true,
      canUpdateObjectRecords: false,
      canDestroyObjectRecords: false,
    });
    expect(result.detail).toMatchObject({
      canReadObjectRecords: true,
      canUpdateObjectRecords: false,
      canSoftDeleteObjectRecords: true,
      canDestroyObjectRecords: false,
      restrictedFields: { amount: { canRead: false, canUpdate: false } },
    });
    expect(result.invoice.canReadObjectRecords).toBe(true);
  });

  it('never raises a permission', () => {
    const result = apply({
      item: permissions({
        canReadObjectRecords: false,
        inheritsObjectPermissionsFrom: ['invoice-uid'],
      }),
      invoice: permissions(),
    });

    expect(result.item.canReadObjectRecords).toBe(false);
  });

  it('caps explicit grants by the parent object permission even when the parent has an explicit grant', () => {
    const result = apply({
      item: permissions({ inheritsObjectPermissionsFrom: ['invoice-uid'] }),
      invoice: permissions({
        canReadObjectRecords: false,
        canUpdateObjectRecords: false,
      }),
    });

    expect(result.item.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
  });

  it('does not let a second role lift inherited denials or field restrictions', () => {
    const capped = apply({
      item: permissions({
        inheritsObjectPermissionsFrom: ['invoice-uid'],
        restrictedFields: { amount: { canRead: false, canUpdate: false } },
      }),
      invoice: permissions({ canReadObjectRecords: false }),
    });
    const intersection = computePermissionIntersection([
      capped,
      { item: permissions(), invoice: permissions() },
    ]);

    expect(intersection.item).toMatchObject({
      canReadObjectRecords: false,
      explicitObjectRecordsGrants: {
        canReadObjectRecords: false,
        canUpdateObjectRecords: true,
      },
      restrictedFields: { amount: { canRead: false, canUpdate: false } },
    });
  });

  it('denies every object on a cycle and objects depending on it', () => {
    const result = apply({
      invoice: permissions({ inheritsObjectPermissionsFrom: ['item-uid'] }),
      item: permissions({ inheritsObjectPermissionsFrom: ['invoice-uid'] }),
      detail: permissions({ inheritsObjectPermissionsFrom: ['item-uid'] }),
    });

    for (const objectMetadataId of ['invoice', 'item', 'detail'] as const) {
      expect(result[objectMetadataId]).toMatchObject({
        canReadObjectRecords: false,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
        explicitObjectRecordsGrants: {
          canReadObjectRecords: false,
          canUpdateObjectRecords: false,
        },
      });
    }
  });

  it('denies an object inheriting from an unknown object', () => {
    const result = apply({
      item: permissions({ inheritsObjectPermissionsFrom: ['deleted-uid'] }),
    });

    expect(result.item.canReadObjectRecords).toBe(false);
    expect(result.item.explicitObjectRecordsGrants).toEqual({
      canReadObjectRecords: false,
      canUpdateObjectRecords: false,
    });
  });
});

describe('computePermissionIntersection with record access policies', () => {
  it('keeps every role policy so all of them must hold', () => {
    const ownerPolicy = { version: 1 as const, read: 'all' as const };
    const intersection = computePermissionIntersection([
      { deal: permissions({ recordAccessPolicies: [ownerPolicy] }) },
      { deal: permissions({ recordAccessPolicies: [null] }) },
      { deal: permissions() },
    ]);

    expect(intersection.deal.recordAccessPolicies).toEqual([ownerPolicy, null]);
  });
});
