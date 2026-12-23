import { type RecordAccessPolicy } from './RecordAccessPolicy';
import { type RestrictedFieldsPermissions } from './RestrictedFieldsPermissions';
import { type RowLevelPermissionPredicate } from './RowLevelPermissionPredicate';
import { type RowLevelPermissionPredicateGroup } from './RowLevelPermissionPredicateGroup';

export type ObjectPermissions = {
  canReadObjectRecords: boolean;
  canUpdateObjectRecords: boolean;
  canSoftDeleteObjectRecords: boolean;
  canDestroyObjectRecords: boolean;
  restrictedFields: RestrictedFieldsPermissions;
  rowLevelPermissionPredicates: RowLevelPermissionPredicate[];
  rowLevelPermissionPredicateGroups: RowLevelPermissionPredicateGroup[];
  // one entry per effective role, all of which must hold; null marks a stored
  // policy that did not parse and denies the object instead of being ignored
  recordAccessPolicies?: (RecordAccessPolicy | null)[];
  // object universal identifiers whose object-level permissions cap this one
  inheritsObjectPermissionsFrom?: string[];
};
