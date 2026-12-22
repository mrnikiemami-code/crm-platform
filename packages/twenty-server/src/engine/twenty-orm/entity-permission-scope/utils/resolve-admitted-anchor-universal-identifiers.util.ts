import { type ObjectsPermissions } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type EntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';
import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';
import {
  isEntityPermissionScopedObject,
  isOrdinaryCustomObject,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';

export type AnchorAdmission = 'read' | 'readAndUpdate';

export const resolveAnchorAdmissionForOperation = (
  operationType: OperationType,
): AnchorAdmission => (operationType === 'select' ? 'read' : 'readAndUpdate');

export const resolveAdmittedAnchorUniversalIdentifiers = ({
  objectsPermissions,
  flatObjectMetadataMaps,
  index,
  admission,
}: {
  objectsPermissions: ObjectsPermissions | undefined;
  flatObjectMetadataMaps: Pick<
    FlatEntityMaps<FlatObjectMetadata>,
    'byUniversalIdentifier' | 'universalIdentifierById'
  >;
  index: EntityPermissionScopeIndex;
  admission: AnchorAdmission;
}): string[] => {
  if (!isDefined(objectsPermissions)) {
    return [];
  }

  const admittedAnchorUniversalIdentifiers: string[] = [];

  for (const [objectMetadataId, objectPermissions] of Object.entries(
    objectsPermissions as Record<string, ObjectPermissionsWithExplicitGrants>,
  )) {
    const explicitGrants = objectPermissions.explicitObjectRecordsGrants;

    const isReadAdmitted =
      explicitGrants?.canReadObjectRecords === true &&
      objectPermissions.canReadObjectRecords === true;
    const isUpdateAdmitted =
      explicitGrants?.canUpdateObjectRecords === true &&
      objectPermissions.canUpdateObjectRecords === true;

    if (
      !isReadAdmitted ||
      (admission === 'readAndUpdate' && !isUpdateAdmitted) ||
      isEntityPermissionScopedObject(index, objectMetadataId)
    ) {
      continue;
    }

    const universalIdentifier =
      flatObjectMetadataMaps.universalIdentifierById[objectMetadataId];
    const anchorObject = isDefined(universalIdentifier)
      ? flatObjectMetadataMaps.byUniversalIdentifier[universalIdentifier]
      : undefined;

    if (isOrdinaryCustomObject(anchorObject)) {
      admittedAnchorUniversalIdentifiers.push(anchorObject.universalIdentifier);
    }
  }

  return admittedAnchorUniversalIdentifiers.sort();
};
