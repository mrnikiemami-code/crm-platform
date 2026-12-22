import { type ObjectPermissions } from 'twenty-shared/types';

// Only a role's own object permission override sets these; a grant inherited
// from canReadAllObjectRecords / canUpdateAllObjectRecords never does, which is
// what keeps a broad default role from opening a permission anchor
export type ExplicitObjectRecordsGrants = {
  canReadObjectRecords: boolean;
  canUpdateObjectRecords: boolean;
};

export type ObjectPermissionsWithExplicitGrants = ObjectPermissions & {
  explicitObjectRecordsGrants?: ExplicitObjectRecordsGrants;
};
