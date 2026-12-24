import { getObjectPermissionUniversalIdentifier } from 'twenty-shared/application';
import { v4 } from 'uuid';

import { type FlatApplication } from 'src/engine/core-modules/application/types/flat-application.type';
import { type AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { resolveEntityRelationUniversalIdentifiers } from 'src/engine/metadata-modules/flat-entity/utils/resolve-entity-relation-universal-identifiers.util';
import { type CreateObjectPermissionInput } from 'src/engine/metadata-modules/object-permission/dtos/create-object-permission.input';
import { getRecordAccessPolicyState } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-policy-lifecycle.util';
import { type UniversalFlatObjectPermission } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-object-permission.type';

export const fromCreateObjectPermissionInputToUniversalFlatObjectPermission = ({
  createObjectPermissionInput,
  flatApplication,
  flatRoleMaps,
  flatObjectMetadataMaps,
}: {
  createObjectPermissionInput: CreateObjectPermissionInput;
  flatApplication: FlatApplication;
} & Pick<
  AllFlatEntityMaps,
  'flatRoleMaps' | 'flatObjectMetadataMaps'
>): UniversalFlatObjectPermission & { id: string } => {
  const {
    roleId,
    objectMetadataId,
    canReadObjectRecords,
    canUpdateObjectRecords,
    canSoftDeleteObjectRecords,
    canDestroyObjectRecords,
    recordAccessPolicy,
    inheritsObjectPermissionsFrom,
  } = createObjectPermissionInput;
  const now = new Date().toISOString();

  const { roleUniversalIdentifier, objectMetadataUniversalIdentifier } =
    resolveEntityRelationUniversalIdentifiers({
      metadataName: 'objectPermission',
      foreignKeyValues: { roleId, objectMetadataId },
      flatEntityMaps: {
        flatRoleMaps,
        flatObjectMetadataMaps,
      },
    });
  return {
    id: v4(),
    universalIdentifier: getObjectPermissionUniversalIdentifier({
      applicationUniversalIdentifier: flatApplication.universalIdentifier,
      roleUniversalIdentifier,
      objectUniversalIdentifier: objectMetadataUniversalIdentifier,
    }),
    applicationUniversalIdentifier: flatApplication.universalIdentifier,
    roleUniversalIdentifier,
    objectMetadataUniversalIdentifier,
    canReadObjectRecords: canReadObjectRecords ?? undefined,
    canUpdateObjectRecords: canUpdateObjectRecords ?? undefined,
    canSoftDeleteObjectRecords: canSoftDeleteObjectRecords ?? undefined,
    canDestroyObjectRecords: canDestroyObjectRecords ?? undefined,
    recordAccessPolicy: recordAccessPolicy ?? null,
    recordAccessPolicyState: getRecordAccessPolicyState(recordAccessPolicy),
    inheritsObjectPermissionsFrom: inheritsObjectPermissionsFrom ?? null,
    createdAt: now,
    updatedAt: now,
  };
};
