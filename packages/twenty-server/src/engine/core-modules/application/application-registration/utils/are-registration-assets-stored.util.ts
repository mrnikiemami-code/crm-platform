import { isDefined } from 'twenty-shared/utils';

import { type ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { isStorableAssetPath } from 'src/engine/core-modules/application/application-registration/utils/is-storable-asset-path.util';
import type { ApplicationManifest } from 'twenty-shared/application';

// Missing promotional files must never trigger a package retry.
export const areRegistrationAssetsStored = (
  registration: Pick<
    ApplicationRegistrationEntity,
    'logoFileId' | 'galleryImages'
  >,
  manifestApplication: ApplicationManifest | undefined,
): boolean => {
  const logoPath = manifestApplication?.logo ?? manifestApplication?.logoUrl;

  if (
    isDefined(logoPath) &&
    isStorableAssetPath(logoPath) &&
    !isDefined(registration.logoFileId)
  ) {
    return false;
  }

  return true;
};
