import { useMemo } from 'react';

import { flatObjectMetadataItemsSelector } from '@/object-metadata/states/flatObjectMetadataItemsSelector';
import { getObjectPermissionsForObject } from '@/object-metadata/utils/getObjectPermissionsForObject';
import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { type ObjectPermissions } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

type useObjectPermissionsReturnType = {
  objectPermissionsByObjectMetadataId: Record<
    string,
    ObjectPermissions & { objectMetadataId: string }
  >;
};

const EMPTY_PERMISSIONS: Record<
  string,
  ObjectPermissions & { objectMetadataId: string }
> = {};

export const useObjectPermissions = (): useObjectPermissionsReturnType => {
  const currentUserWorkspace = useAtomStateValue(currentUserWorkspaceState);
  const objectsPermissions = currentUserWorkspace?.objectsPermissions;
  const flatObjects = useAtomStateValue(flatObjectMetadataItemsSelector);

  const objectPermissionsByObjectMetadataId = useMemo(() => {
    if (!isDefined(objectsPermissions)) {
      return EMPTY_PERMISSIONS;
    }

    const permissions = objectsPermissions.reduce(
      (
        acc: Record<string, ObjectPermissions & { objectMetadataId: string }>,
        objectPermission,
      ) => {
        acc[objectPermission.objectMetadataId] = objectPermission;
        return acc;
      },
      {},
    );
    // Generic record actions must not advertise writes that belong to the
    // versioned pricing workspace. This is UI policy only; server guards own
    // authority and the custom workspace uses its separately authorized API.
    for (const object of flatObjects) {
      if (!['price', 'priceListVersion', 'priceList'].includes(object.nameSingular)) continue;
      const existing = getObjectPermissionsForObject(permissions, object.id);
      permissions[object.id] = {
        ...existing,
        canUpdateObjectRecords: object.nameSingular === 'priceList' && existing.canUpdateObjectRecords,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      };
    }
    return permissions;
  }, [objectsPermissions, flatObjects]);

  return {
    objectPermissionsByObjectMetadataId,
  };
};
