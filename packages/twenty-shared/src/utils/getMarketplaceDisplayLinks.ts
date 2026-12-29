import { isBlockedOutboundHost } from './isBlockedOutboundHost';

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

// Direct display destinations only: never use this as a transport allowlist.
const parseDisplayHttpUrl = (value?: string | null): URL | undefined => {
  if (typeof value !== 'string' || !value) {
    return undefined;
  }

  try {
    const url = new URL(value);

    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    ) {
      return url;
    }
  } catch {
    // Invalid display URL.
  }

  return undefined;
};

export const getMarketplaceDisplayHttpUrl = (
  value?: string | null,
): string | undefined => {
  try {
    const url = parseDisplayHttpUrl(value);

    if (
      url &&
      !isBlockedOutboundHost(url.hostname) &&
      !isUpstreamGithubUrl(url)
    ) {
      return url.href;
    }
    return undefined;
  } catch {
    // Invalid encoded path on shared hosting.
    return undefined;
  }
};

// Support links are rendered as mailto:<address>, not arbitrary mailto URIs.
// Exclude URL query/fragment injection and upstream-owned mail domains.
export const getMarketplaceSupportEmail = (
  email?: string | null,
): string | undefined => {
  if (typeof email !== 'string' || email !== email.trim()) {
    return undefined;
  }

  const match =
    /^[^\s@<>(),;:"\\/?#%&]+@([\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.?)$/u.exec(
      email,
    );

  return match && !isBlockedOutboundHost(match[1]) ? email : undefined;
};

export const getMarketplaceDisplayAssetUrl = (
  asset?: string | null,
  allowPackageRelativePath = false,
): string | undefined => {
  if (
    typeof asset !== 'string' ||
    !asset ||
    asset !== asset.trim() ||
    /[\u0000-\u001f\u007f\\]/.test(asset)
  ) {
    return undefined;
  }

  // No protocol-relative URLs or arbitrary schemes. Preserve relative assets
  // from manifests; cached catalog URLs may only be absolute or root-relative.
  if (/^[a-z][a-z0-9+.-]*:/i.test(asset)) {
    return getMarketplaceDisplayHttpUrl(asset);
  }

  if (asset.startsWith('//')) {
    return undefined;
  }

  return asset.startsWith('/') || allowPackageRelativePath ? asset : undefined;
};

// Used only for marketplace Markdown anchors (after the Markdown parser's
// built-in URL transform). Keep text intact and preserve the exact declared
// contractual terms link; the legal field is not part of the branding policy.
export const getMarketplaceMarkdownHref = (
  href?: string | null,
  termsUrl?: string,
): string | undefined => {
  if (
    typeof href !== 'string' ||
    !href ||
    href !== href.trim() ||
    /[\u0000-\u001f\u007f\\]/.test(href) ||
    href.startsWith('//')
  ) {
    return undefined;
  }

  if (href.startsWith('/')) {
    return href;
  }

  if (/^mailto:/i.test(href)) {
    try {
      const email = getMarketplaceSupportEmail(
        decodeURIComponent(href.slice('mailto:'.length)),
      );

      return email ? 'mailto:' + email : undefined;
    } catch {
      return undefined;
    }
  }

  // A telephone link does not resolve to a branded web destination.
  if (/^tel:/i.test(href)) {
    return href;
  }

  const url = parseDisplayHttpUrl(href);
  const declaredTerms = parseDisplayHttpUrl(termsUrl);

  if (url && declaredTerms && url.href === declaredTerms.href) {
    return url.href;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    return getMarketplaceDisplayHttpUrl(href);
  }

  // Existing Markdown supports bare website hosts as well as explicit URLs.
  return getMarketplaceDisplayHttpUrl('https://' + href);
};
