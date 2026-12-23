import {
  type ObjectPermissions,
  type ObjectsPermissions,
} from 'twenty-shared/types';

import { applyObjectPermissionInheritance } from 'src/engine/metadata-modules/role/utils/apply-object-permission-inheritance.util';
import { computePermissionIntersection } from 'src/engine/twenty-orm/utils/compute-permission-intersection.util';

const permissions = (
  overrides: Partial<ObjectPermissions> = {},
): ObjectPermissions => ({
  canReadObjectRecords: true,
  canUpdateObjectRecords: true,
  canSoftDeleteObjectRecords: true,
  canDestroyObjectRecords: true,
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

const apply = (objectsPermissions: ObjectsPermissions) => {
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

  it('denies every object on a cycle and objects depending on it', () => {
    const result = apply({
      invoice: permissions({ inheritsObjectPermissionsFrom: ['item-uid'] }),
      item: permissions({ inheritsObjectPermissionsFrom: ['invoice-uid'] }),
      detail: permissions({ inheritsObjectPermissionsFrom: ['item-uid'] }),
    });

    for (const objectMetadataId of ['invoice', 'item', 'detail']) {
      expect(result[objectMetadataId].canReadObjectRecords).toBe(false);
    }
  });

  it('denies an object inheriting from an unknown object', () => {
    const result = apply({
      item: permissions({ inheritsObjectPermissionsFrom: ['deleted-uid'] }),
    });

    expect(result.item.canReadObjectRecords).toBe(false);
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
