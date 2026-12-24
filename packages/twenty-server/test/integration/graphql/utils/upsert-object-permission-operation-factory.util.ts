import gql from 'graphql-tag';
import { type RecordAccessPolicy } from 'twenty-shared/types';

export const createUpsertObjectPermissionsOperation = (
  roleId: string,
  objectPermissions: Array<{
    objectMetadataId: string;
    canReadObjectRecords?: boolean;
    canUpdateObjectRecords?: boolean;
    canSoftDeleteObjectRecords?: boolean;
    canDestroyObjectRecords?: boolean;
    recordAccessPolicy?: RecordAccessPolicy | null;
  }>,
  selectedFields: string[] = [
    'objectMetadataId',
    'canReadObjectRecords',
    'canUpdateObjectRecords',
    'canSoftDeleteObjectRecords',
    'canDestroyObjectRecords',
  ],
) => ({
  query: gql`
      mutation UpsertObjectPermissions(
        $roleId: UUID!
        $objectPermissions: [ObjectPermissionInput!]!
      ) {
        upsertObjectPermissions(
          upsertObjectPermissionsInput: {
            roleId: $roleId
            objectPermissions: $objectPermissions
          }
        ) {
          ${selectedFields.join('\n')}
        }
      }
    `,
  variables: {
    roleId,
    objectPermissions,
  },
});
