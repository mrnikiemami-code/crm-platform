import { isBlockedOutboundHost } from 'twenty-shared/utils';

// Public shared hosting services are not blocked as a whole. Only known
// upstream-owned namespaces are excluded from Marketplace display links.
const isUpstreamGithubUrl = (url: URL): boolean => {
  const hostname = url.hostname.toLowerCase().replace(/\.+$/, '');

  if (
    ![
      'github.com',
      'www.github.com',
      'raw.githubusercontent.com',
      'codeload.github.com',
      'api.github.com',
    ].includes(hostname)
  ) {
    return false;
  }

  const segments = decodeURIComponent(url.pathname)
    .toLowerCase()
    .split('/')
    .filter(Boolean);

  if (hostname === 'api.github.com') {
    return (
      ['repos', 'orgs', 'users'].includes(segments[0]) &&
      segments[1] === 'twentyhq'
    );
  }

  return (
    segments[0] === 'twentyhq' ||
    (['github.com', 'www.github.com'].includes(hostname) &&
      ['orgs', 'users'].includes(segments[0]) &&
      segments[1] === 'twentyhq')
  );
};

// The package registry supplies untrusted links, not approved destinations.
// This is a display-only policy; package identifiers and transport are separate.
export const getRegistryWebsiteUrl = (
  homepage?: string | null,
  packagePage?: string | null,
): string | undefined => {
  for (const candidate of [homepage, packagePage]) {
    if (typeof candidate !== 'string' || !candidate) {
      continue;
    }

    try {
      const url = new URL(candidate);

      if (
        ['https:', 'http:'].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        !isBlockedOutboundHost(url.hostname) &&
        !isUpstreamGithubUrl(url)
      ) {
        return url.href;
      }
    } catch {
      // A malformed homepage must not suppress a valid package page.
    }
  }

  return undefined;
};
