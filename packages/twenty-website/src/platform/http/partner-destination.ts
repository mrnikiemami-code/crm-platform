import {
  getMarketplaceDisplayHttpUrl,
  isBlockedOutboundHost,
} from 'twenty-shared/utils';

import { isExcludedWebsiteAccount } from '../public-website-destination';

// Validate the actual absolute URL without rebuilding signed paths or queries.
export function isPartnerDestination(value: string): boolean {
  if (typeof value !== 'string') return false;
  if (!/^https?:\/\/[^/]/i.test(value) || /[\\\u0000-\u001f\u007f]/.test(value))
    return false;
  try {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      !isBlockedOutboundHost(url.hostname) &&
      Boolean(getMarketplaceDisplayHttpUrl(value)) &&
      !isExcludedWebsiteAccount(url)
    );
  } catch {
    return false;
  }
}
