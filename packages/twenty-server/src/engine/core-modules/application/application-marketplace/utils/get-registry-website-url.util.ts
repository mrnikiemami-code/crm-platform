import { isBlockedOutboundHost } from 'twenty-shared/utils';

// The package registry supplies untrusted links, not approved destinations.
export const getRegistryWebsiteUrl = (
  homepage?: string,
  packagePage?: string,
): string | undefined => {
  for (const candidate of [homepage, packagePage]) {
    if (!candidate) {
      continue;
    }

    try {
      const url = new URL(candidate);

      if (
        ['https:', 'http:'].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        !isBlockedOutboundHost(url.hostname)
      ) {
        return url.href;
      }
    } catch {
      // A malformed homepage must not suppress a valid package page.
    }
  }

  return undefined;
};
