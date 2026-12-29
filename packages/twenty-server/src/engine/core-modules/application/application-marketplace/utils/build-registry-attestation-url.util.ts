import {
  appendRegistryPath,
  assertRegistryPackageCoordinates,
  getRegistryBaseUrl,
} from './registry-url.util';

export const buildRegistryAttestationUrl = ({
  registryUrl,
  packageName,
  version,
}: {
  registryUrl: string;
  packageName: string;
  version: string;
}): string => {
  const base = getRegistryBaseUrl(registryUrl);
  assertRegistryPackageCoordinates(packageName, version);

  // npm's attestations endpoint uses the scoped name with its slash encoded,
  // followed by @version. Preserve that contract and the registry base path.
  const encodedName = packageName.replace(/\//g, '%2F');

  return appendRegistryPath(
    base,
    `-/npm/v1/attestations/${encodedName}@${encodeURIComponent(version)}`,
  );
};
