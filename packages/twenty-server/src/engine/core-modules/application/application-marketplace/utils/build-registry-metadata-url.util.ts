import {
  appendRegistryPath,
  assertRegistryPackageCoordinates,
  getRegistryBaseUrl,
} from './registry-url.util';

export const buildRegistryMetadataUrl = ({
  registryUrl,
  packageName,
  versionSpec,
}: {
  registryUrl: string;
  packageName: string;
  versionSpec: string;
}): string => {
  const base = getRegistryBaseUrl(registryUrl);
  assertRegistryPackageCoordinates(packageName, versionSpec);

  return appendRegistryPath(
    base,
    `${encodeURIComponent(packageName)}/${encodeURIComponent(versionSpec)}`,
  );
};
