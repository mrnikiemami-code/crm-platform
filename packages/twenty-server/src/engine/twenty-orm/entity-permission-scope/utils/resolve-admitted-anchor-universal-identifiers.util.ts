import { type ObjectsPermissions } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type EntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';
import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';

export type AnchorAdmission = 'read' | 'readAndUpdate';

export const resolveAnchorAdmissionForOperation = (
  operationType: OperationType,
): AnchorAdmission => (operationType === 'select' ? 'read' : 'readAndUpdate');

// Only anchors designated for this registry in the protected declaration
// count, and only through grants written on the role itself
export const resolveAdmittedAnchorUniversalIdentifiers = ({
  objectsPermissions,
  flatObjectMetadataMaps,
  index,
  admission,
  registryObjectMetadataId,
}: {
  objectsPermissions: ObjectsPermissions | undefined;
  flatObjectMetadataMaps: Pick<
    FlatEntityMaps<FlatObjectMetadata>,
    'byUniversalIdentifier' | 'universalIdentifierById'
  >;
  index: EntityPermissionScopeIndex;
  admission: AnchorAdmission;
  registryObjectMetadataId: string;
}): string[] => {
  if (!isDefined(objectsPermissions)) {
    return [];
  }

  const admittedAnchorUniversalIdentifiers: string[] = [];

  for (const [
    anchorObjectMetadataId,
    anchorRegistryObjectMetadataId,
  ] of index.registryObjectMetadataIdByAnchorObjectMetadataId) {
    if (anchorRegistryObjectMetadataId !== registryObjectMetadataId) {
      continue;
    }

    const objectPermissions = (
      objectsPermissions as Record<string, ObjectPermissionsWithExplicitGrants>
    )[anchorObjectMetadataId];
    const explicitGrants = objectPermissions?.explicitObjectRecordsGrants;

    const isReadAdmitted =
      explicitGrants?.canReadObjectRecords === true &&
      objectPermissions.canReadObjectRecords === true;
    const isUpdateAdmitted =
      explicitGrants?.canUpdateObjectRecords === true &&
      objectPermissions.canUpdateObjectRecords === true;

    if (
      !isReadAdmitted ||
      (admission === 'readAndUpdate' && !isUpdateAdmitted)
    ) {
      continue;
    }

    const universalIdentifier =
      flatObjectMetadataMaps.universalIdentifierById[anchorObjectMetadataId];

    if (isDefined(universalIdentifier)) {
      admittedAnchorUniversalIdentifiers.push(universalIdentifier);
    }
  }

  return admittedAnchorUniversalIdentifiers.sort();
};
