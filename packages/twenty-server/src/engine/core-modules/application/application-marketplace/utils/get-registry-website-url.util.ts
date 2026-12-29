import { getMarketplaceDisplayHttpUrl } from 'twenty-shared/utils';

// The package registry supplies untrusted links, not approved destinations.
// Try the package page if its homepage is not eligible for display.
export const getRegistryWebsiteUrl = (
  homepage?: string | null,
  packagePage?: string | null,
): string | undefined =>
  getMarketplaceDisplayHttpUrl(homepage) ??
  getMarketplaceDisplayHttpUrl(packagePage);
