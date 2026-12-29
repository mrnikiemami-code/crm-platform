import { getMarketplaceDisplayAssetUrl } from 'twenty-shared/utils';

import { getAbsoluteImageUrl } from '~/utils/image/getAbsoluteImageUrl';

// Apply the display policy after resolving the final logo, including installed
// application fallbacks. Preserve local previews and the existing empty image.
export const getApplicationDisplayLogoUrl = (
  logoUrl?: string | null,
): string | undefined => {
  const resolved = getAbsoluteImageUrl(logoUrl);

  if (resolved && /^(data|blob):/i.test(resolved)) {
    return resolved;
  }

  return getMarketplaceDisplayAssetUrl(resolved);
};
