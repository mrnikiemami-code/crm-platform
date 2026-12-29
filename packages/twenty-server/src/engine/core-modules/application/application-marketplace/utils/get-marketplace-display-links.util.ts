import type { Manifest } from 'twenty-shared/application';
import {
  getMarketplaceDisplayAssetUrl,
  getMarketplaceDisplayHttpUrl,
  getMarketplaceSupportEmail,
} from 'twenty-shared/utils';

export { getMarketplaceDisplayAssetUrl, getMarketplaceSupportEmail };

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
      websiteUrl: getMarketplaceDisplayHttpUrl(application.websiteUrl),
      issueReportUrl: getMarketplaceDisplayHttpUrl(application.issueReportUrl),
      emailSupport: getMarketplaceSupportEmail(application.emailSupport),
      logo: getMarketplaceDisplayAssetUrl(application.logo, true),
      logoUrl: getMarketplaceDisplayAssetUrl(application.logoUrl, true),
      galleryImages: getMarketplaceManifestAssets(application.galleryImages),
      screenshots: getMarketplaceManifestAssets(application.screenshots),
    },
  };
};
