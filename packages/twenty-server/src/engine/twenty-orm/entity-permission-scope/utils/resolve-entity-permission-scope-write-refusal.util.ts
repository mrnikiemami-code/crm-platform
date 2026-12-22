import { type ObjectsPermissions } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type EntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';
import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';
import { isEntityPermissionScopeDenied } from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';

export type EntityPermissionScopeWriteKind =
  | 'insert'
  | 'update'
  | 'batch-update'
  | 'upsert'
  | 'soft-delete'
  | 'restore'
  | 'delete';

// Returns why the write is refused, or undefined when only the row-level gate
// and the insert scope check still apply
export const resolveEntityPermissionScopeWriteRefusal = ({
  index,
  flatObjectMetadata,
  kind,
  objectsPermissions,
  writtenRecords,
}: {
  index: EntityPermissionScopeIndex;
  flatObjectMetadata: FlatObjectMetadata;
  kind: EntityPermissionScopeWriteKind;
  objectsPermissions: ObjectsPermissions;
  writtenRecords: Record<string, unknown>[];
}): string | undefined => {
  const objectMetadataId = flatObjectMetadata.id;
  const boundObject = index.boundObjectByObjectMetadataId.get(objectMetadataId);
  const registry = index.registryByObjectMetadataId.get(objectMetadataId);

  if (isEntityPermissionScopeDenied(index, flatObjectMetadata)) {
    return 'the permission scope configuration of this object is not valid';
  }

  if (boundObject?.kind === 'bound') {
    if (kind !== 'insert' && kind !== 'update') {
      return `${kind} is not available for permission-scoped records`;
    }

    if (
      kind === 'update' &&
      writtenRecords.some((record) => boundObject.scopeJoinColumnName in record)
    ) {
      return 'the permission scope of a record cannot be changed';
    }
  }

  if (registry?.kind === 'registry') {
    const registryPermissions = objectsPermissions[objectMetadataId] as
      | ObjectPermissionsWithExplicitGrants
      | undefined;

    if (
      registryPermissions?.explicitObjectRecordsGrants
        ?.canUpdateObjectRecords !== true
    ) {
      return 'only an explicitly granted operator may change the permission scope registry';
    }

    // destroying a scope would orphan the records that depend on it; a
    // registry is only removed through the declaration retirement flow
    if (kind === 'batch-update' || kind === 'upsert' || kind === 'delete') {
      return `${kind} is not available for the permission scope registry`;
    }

    if (
      kind === 'update' &&
      writtenRecords.some((record) => registry.anchorColumnName in record)
    ) {
      return 'the anchor of a permission scope cannot be changed';
    }
  }

  const references = index.referencesByObjectMetadataId.get(objectMetadataId);

  if (
    isDefined(references) &&
    writtenRecords.some((record) =>
      references.some((reference) =>
        isDefined(record[reference.joinColumnName]),
      ),
    )
  ) {
    return 'records cannot be linked to a permission-scoped record';
  }

  return undefined;
};
