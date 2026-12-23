import { type RecordAccessPolicy } from 'twenty-shared/types';

export type CreateObjectPermissionInput = {
  roleId: string;
  objectMetadataId: string;
  canReadObjectRecords?: boolean;
  canUpdateObjectRecords?: boolean;
  canSoftDeleteObjectRecords?: boolean;
  canDestroyObjectRecords?: boolean;
  recordAccessPolicy?: RecordAccessPolicy | null;
  inheritsObjectPermissionsFrom?: string[] | null;
};
