import {
  appendRegistryPath,
  assertRegistryPackageCoordinates,
  getRegistryBaseUrl,
} from './registry-url.util';

export const buildRegistryCdnUrl = ({
  cdnBaseUrl,
  packageName,
  version,
  filePath,
}: {
  cdnBaseUrl: string;
  packageName: string;
  version: string;
  filePath: string;
}): string => {
  const base = getRegistryBaseUrl(cdnBaseUrl);
  assertRegistryPackageCoordinates(packageName, version);

  // Manifest asset paths are raw relative paths, not URLs. Encode each
  // segment independently so spaces, # and ? remain part of the file name.
  const relativePath = filePath.replace(/^(?:\.\/)+/, '');
  const segments = relativePath.split('/');

  if (
    /^[a-z][a-z\d+.-]*:/i.test(relativePath) ||
    /%[\da-f]{2}|[\\\u0000-\u001f\u007f]/i.test(relativePath) ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error('Invalid registry asset path');
  }

  const encodedPath = segments.map(encodeURIComponent).join('/');

  return appendRegistryPath(
    base,
    `${packageName}@${encodeURIComponent(version)}/${encodedPath}`,
  );
};
