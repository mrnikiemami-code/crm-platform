import {
  type ObjectsPermissions,
  type RecordAccessPolicy,
  type RestrictedFieldPermissions,
  type RowLevelPermissionPredicate,
} from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';

// An intersection has no combined predicate tree to expose, since each role
// compiles separately. Keeping a field constrained by one role alone would
// let that role's rule cancel another role's deny in the insert guard.
const intersectRowLevelPermissionPredicates = (
  rowLevelPermissionPredicatesPerRole: RowLevelPermissionPredicate[][],
): RowLevelPermissionPredicate[] => {
  const [firstRolePredicates = [], ...otherRolesPredicates] =
    rowLevelPermissionPredicatesPerRole;

  const constrainedFieldMetadataIdsPerOtherRole = otherRolesPredicates.map(
    (predicates) =>
      new Set(predicates.map((predicate) => predicate.fieldMetadataId)),
  );

  return firstRolePredicates.filter((predicate) =>
    constrainedFieldMetadataIdsPerOtherRole.every((fieldMetadataIds) =>
      fieldMetadataIds.has(predicate.fieldMetadataId),
    ),
  );
};

export const computePermissionIntersection = (
  permissionsArray: ObjectsPermissions[],
): ObjectsPermissions => {
  if (permissionsArray.length === 0) {
    return {};
  }

  if (permissionsArray.length === 1) {
    return permissionsArray[0];
  }

  const result: ObjectsPermissions = {};

  const allObjectMetadataIds = new Set<string>();

  for (const permissions of permissionsArray) {
    for (const id of Object.keys(permissions)) {
      allObjectMetadataIds.add(id);
    }
  }

  for (const objectMetadataId of allObjectMetadataIds) {
    let canReadObjectRecords = true;
    let canUpdateObjectRecords = true;
    let canSoftDeleteObjectRecords = true;
    let canDestroyObjectRecords = true;
    let hasExplicitGrants = false;
    let canExplicitlyReadObjectRecords = true;
    let canExplicitlyUpdateObjectRecords = true;
    const restrictedFields: Record<string, RestrictedFieldPermissions> = {};
    const rowLevelPermissionPredicatesPerRole: RowLevelPermissionPredicate[][] =
      [];
    const recordAccessPolicies: (RecordAccessPolicy | null)[] = [];

    for (const permissions of permissionsArray) {
      const objPerm = permissions[objectMetadataId] as
        | ObjectPermissionsWithExplicitGrants
        | undefined;

      if (!objPerm) {
        canReadObjectRecords = false;
        canUpdateObjectRecords = false;
        canSoftDeleteObjectRecords = false;
        canDestroyObjectRecords = false;
        canExplicitlyReadObjectRecords = false;
        canExplicitlyUpdateObjectRecords = false;
        rowLevelPermissionPredicatesPerRole.push([]);
        continue;
      }

      hasExplicitGrants ||= isDefined(objPerm.explicitObjectRecordsGrants);
      canExplicitlyReadObjectRecords =
        canExplicitlyReadObjectRecords &&
        objPerm.explicitObjectRecordsGrants?.canReadObjectRecords === true;
      canExplicitlyUpdateObjectRecords =
        canExplicitlyUpdateObjectRecords &&
        objPerm.explicitObjectRecordsGrants?.canUpdateObjectRecords === true;

      canReadObjectRecords =
        canReadObjectRecords && objPerm.canReadObjectRecords === true;
      canUpdateObjectRecords =
        canUpdateObjectRecords && objPerm.canUpdateObjectRecords === true;
      canSoftDeleteObjectRecords =
        canSoftDeleteObjectRecords &&
        objPerm.canSoftDeleteObjectRecords === true;
      canDestroyObjectRecords =
        canDestroyObjectRecords && objPerm.canDestroyObjectRecords === true;

      rowLevelPermissionPredicatesPerRole.push(
        objPerm.rowLevelPermissionPredicates,
      );
      recordAccessPolicies.push(...(objPerm.recordAccessPolicies ?? []));

      if (objPerm.restrictedFields) {
        for (const [fieldName, fieldPerm] of Object.entries(
          objPerm.restrictedFields,
        )) {
          if (!restrictedFields[fieldName]) {
            restrictedFields[fieldName] = {
              canRead: null,
              canUpdate: null,
            };
          }

          const current = restrictedFields[fieldName];

          restrictedFields[fieldName] = {
            canRead:
              current.canRead === false || fieldPerm.canRead === false
                ? false
                : null,
            canUpdate:
              current.canUpdate === false || fieldPerm.canUpdate === false
                ? false
                : null,
          };
        }
      }
    }

    const intersectedPermissions: ObjectPermissionsWithExplicitGrants = {
      canReadObjectRecords,
      canUpdateObjectRecords,
      canSoftDeleteObjectRecords,
      canDestroyObjectRecords,
      ...(hasExplicitGrants
        ? {
            explicitObjectRecordsGrants: {
              canReadObjectRecords: canExplicitlyReadObjectRecords,
              canUpdateObjectRecords: canExplicitlyUpdateObjectRecords,
            },
          }
        : {}),
      restrictedFields,
      rowLevelPermissionPredicates: intersectRowLevelPermissionPredicates(
        rowLevelPermissionPredicatesPerRole,
      ),
      rowLevelPermissionPredicateGroups: [],
      ...(recordAccessPolicies.length > 0 ? { recordAccessPolicies } : {}),
    };

    result[objectMetadataId] = intersectedPermissions;
  }

  return result;
};
