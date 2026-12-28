import type { Manifest } from 'twenty-shared/application';
import { isBlockedOutboundHost } from 'twenty-shared/utils';

import { getRegistryWebsiteUrl } from 'src/engine/core-modules/application/application-marketplace/utils/get-registry-website-url.util';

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
    return getRegistryWebsiteUrl(asset);
  }

  if (asset.startsWith('//')) {
    return undefined;
  }

  return asset.startsWith('/') || allowPackageRelativePath ? asset : undefined;
};

const getMarketplaceManifestAssets = (
  assets?: string[],
): string[] | undefined =>
  Array.isArray(assets)
    ? assets
        .map((asset) => getMarketplaceDisplayAssetUrl(asset, true))
        .filter((asset): asset is string => asset !== undefined)
    : undefined;

// The deprecated JSON field is still read for object/role details in the UI.
// Project only the known display fields, without mutating stored manifests,
// license/terms links, permissions, or package metadata.
export const getMarketplaceDisplayManifest = (
  manifest?: Manifest | null,
): Manifest | undefined => {
  if (!manifest?.application) {
    return manifest ?? undefined;
  }

  const application = manifest.application;

  return {
    ...manifest,
    application: {
      ...application,
      websiteUrl: getRegistryWebsiteUrl(application.websiteUrl),
      issueReportUrl: getRegistryWebsiteUrl(application.issueReportUrl),
      emailSupport: getMarketplaceSupportEmail(application.emailSupport),
      logo: getMarketplaceDisplayAssetUrl(application.logo, true),
      logoUrl: getMarketplaceDisplayAssetUrl(application.logoUrl, true),
      galleryImages: getMarketplaceManifestAssets(application.galleryImages),
      screenshots: getMarketplaceManifestAssets(application.screenshots),
    },
  };
};
