import { isBlockedOutboundHost } from 'twenty-shared/utils';

// Registry configuration and metadata are not trusted URLs. Never include
// their raw value in an error: userinfo or signed query values can be secret.
export const parseRegistryHttpUrl = (value: string): URL => {
  try {
    const url = new URL(value);

    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !isBlockedOutboundHost(url.hostname)
    ) {
      return url;
    }
  } catch {
    // Report one generic error for all invalid URL forms.
  }

  throw new Error('Invalid or prohibited registry URL');
};

const trimTrailingSlashes = (path: string): string =>
  path.replace(/\/+$/, '') || '/';

// Compare both URL and decoded paths. Reject ambiguous double encodings,
// encoded traversal, and duplicate separators before authorizing downloads.
const getRegistryPaths = (url: URL): { raw: string; decoded: string } => {
  const raw = trimTrailingSlashes(url.pathname);

  try {
    const decoded = decodeURIComponent(raw);

    if (
      /%[\da-f]{2}|[\\\u0000-\u001f\u007f?#]/i.test(decoded) ||
      decoded.includes('//') ||
      decoded.split('/').some((part) => part === '.' || part === '..')
    ) {
      throw new Error();
    }

    return { raw, decoded: trimTrailingSlashes(decoded) };
  } catch {
    throw new Error('Invalid registry URL path');
  }
};

export const getRegistryBaseUrl = (value: string): URL => {
  const url = parseRegistryHttpUrl(value);

  if (url.search || url.hash) {
    throw new Error('Registry base URL must not contain a query or fragment');
  }

  const { raw } = getRegistryPaths(url);
  url.pathname = raw;
  url.search = '';
  url.hash = '';

  return url;
};

export const appendRegistryPath = (base: URL, encodedPath: string): string => {
  base.pathname = `${base.pathname.replace(/\/+$/, '')}/${encodedPath}`;

  return base.toString();
};

export const assertRegistryPackageCoordinates = (
  packageName: string,
  version: string,
): void => {
  // Preserve the scope separator for CDN URLs. Metadata encodes the entire
  // package name as one path segment, as required by the npm registry.
  if (
    !/^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i.test(
      packageName,
    ) ||
    packageName.includes('..') ||
    !/^[a-z0-9][a-z0-9._+-]*$/i.test(version) ||
    version.includes('..')
  ) {
    throw new Error('Invalid registry package coordinates');
  }
};

const isWithinPath = (path: string, base: string): boolean =>
  base === '/' || path === base || path.startsWith(base + '/');

export const getRegistryTarballDestination = ({
  tarballUrl,
  registryUrl,
  cdnBaseUrl,
}: {
  tarballUrl: string;
  registryUrl: string;
  cdnBaseUrl: string;
}): { url: string; sendRegistryToken: boolean } => {
  const target = parseRegistryHttpUrl(tarballUrl);
  const registry = getRegistryBaseUrl(registryUrl);
  const cdn = getRegistryBaseUrl(cdnBaseUrl);
  const targetPaths = getRegistryPaths(target);

  const matchBase = (base: URL) => {
    const basePaths = getRegistryPaths(base);
    const sameOrigin = target.origin === base.origin;
    const raw = sameOrigin && isWithinPath(targetPaths.raw, basePaths.raw);
    const decoded =
      sameOrigin && isWithinPath(targetPaths.decoded, basePaths.decoded);

    return { both: raw && decoded, either: raw || decoded };
  };

  const registryMatch = matchBase(registry);
  const cdnMatch = matchBase(cdn);

  if (!registryMatch.both && !cdnMatch.both) {
    throw new Error('Package download origin or path is not configured');
  }

  // If registry and CDN share an origin or overlap, never attach credentials
  // to a path that could be routed to the configured CDN.
  return {
    url: target.href,
    sendRegistryToken: registryMatch.both && !cdnMatch.either,
  };
};
