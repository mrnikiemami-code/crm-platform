import { type ObjectsPermissions } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';

const OBJECT_LEVEL_PERMISSION_KEYS = [
  'canReadObjectRecords',
  'canUpdateObjectRecords',
  'canSoftDeleteObjectRecords',
  'canDestroyObjectRecords',
] as const;

type ExplicitGrants = NonNullable<
  ObjectPermissionsWithExplicitGrants['explicitObjectRecordsGrants']
>;

const getExplicitGrants = (
  objectPermissions: ObjectsPermissions[string],
): ExplicitGrants | undefined =>
  (objectPermissions as ObjectPermissionsWithExplicitGrants)
    .explicitObjectRecordsGrants;

const denyEverything = (objectsPermissions: ObjectsPermissions, id: string) => {
  for (const key of OBJECT_LEVEL_PERMISSION_KEYS) {
    objectsPermissions[id][key] = false;
  }

  const explicitGrants = getExplicitGrants(objectsPermissions[id]);

  if (isDefined(explicitGrants)) {
    explicitGrants.canReadObjectRecords = false;
    explicitGrants.canUpdateObjectRecords = false;
  }
};

// caps the object-level permissions of every object by those of the objects it
// inherits from, in dependency order; objects on a cycle or inheriting from an
// unknown object are denied. Field permissions and policies are left as they
// are, and a permission can only ever be lowered
export const applyObjectPermissionInheritance = ({
  objectsPermissions,
  objectMetadataIdByUniversalIdentifier,
}: {
  objectsPermissions: ObjectsPermissions;
  objectMetadataIdByUniversalIdentifier: Map<string, string>;
}): void => {
  const sourceIdsByObjectMetadataId = new Map<string, (string | undefined)[]>();

  for (const [objectMetadataId, objectPermissions] of Object.entries(
    objectsPermissions,
  )) {
    const sourceUniversalIdentifiers =
      objectPermissions.inheritsObjectPermissionsFrom ?? [];

    if (sourceUniversalIdentifiers.length > 0) {
      sourceIdsByObjectMetadataId.set(
        objectMetadataId,
        sourceUniversalIdentifiers.map((sourceUniversalIdentifier) =>
          objectMetadataIdByUniversalIdentifier.get(sourceUniversalIdentifier),
        ),
      );
    }
  }

  const resolved = new Set<string>();
  const inProgress: string[] = [];
  const onCycle = new Set<string>();

  const resolve = (objectMetadataId: string): void => {
    if (resolved.has(objectMetadataId)) {
      return;
    }

    const cycleStart = inProgress.indexOf(objectMetadataId);

    if (cycleStart !== -1) {
      for (const cycleMember of inProgress.slice(cycleStart)) {
        onCycle.add(cycleMember);
      }

      return;
    }

    inProgress.push(objectMetadataId);

    const sourceIds = sourceIdsByObjectMetadataId.get(objectMetadataId) ?? [];

    for (const sourceId of sourceIds) {
      if (isDefined(sourceId) && isDefined(objectsPermissions[sourceId])) {
        resolve(sourceId);
      }
    }

    inProgress.pop();

    if (
      onCycle.has(objectMetadataId) ||
      sourceIds.some(
        (sourceId) =>
          !isDefined(sourceId) ||
          !isDefined(objectsPermissions[sourceId]) ||
          onCycle.has(sourceId),
      )
    ) {
      denyEverything(objectsPermissions, objectMetadataId);
    } else {
      for (const sourceId of sourceIds as string[]) {
        for (const key of OBJECT_LEVEL_PERMISSION_KEYS) {
          objectsPermissions[objectMetadataId][key] &&=
            objectsPermissions[sourceId][key];
        }

        // the explicit grants are a narrower view of the same object-level
        // permission; capping them too keeps residual consumers from reading a
        // grant the parent already denied
        const explicitGrants = getExplicitGrants(
          objectsPermissions[objectMetadataId],
        );

        if (isDefined(explicitGrants)) {
          const sourceGrants = getExplicitGrants(
            objectsPermissions[sourceId],
          );

          explicitGrants.canReadObjectRecords &&=
            (sourceGrants?.canReadObjectRecords ??
              objectsPermissions[sourceId].canReadObjectRecords === true);
          explicitGrants.canUpdateObjectRecords &&=
            (sourceGrants?.canUpdateObjectRecords ??
              objectsPermissions[sourceId].canUpdateObjectRecords === true);
        }
      }
    }

    resolved.add(objectMetadataId);
  };

  for (const objectMetadataId of sourceIdsByObjectMetadataId.keys()) {
    resolve(objectMetadataId);
  }

  // a cycle member resolved before the cycle was found still has its own value
  for (const objectMetadataId of onCycle) {
    denyEverything(objectsPermissions, objectMetadataId);
  }
};
