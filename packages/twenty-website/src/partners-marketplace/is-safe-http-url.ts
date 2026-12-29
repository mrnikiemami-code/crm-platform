import { getMarketplaceMarkdownHref } from 'twenty-shared/utils';

import { isPartnerDestination } from '../platform/http/partner-destination';

export const isSafeHttpUrl = isPartnerDestination;

export const partnerMarkdownHref = (href?: string): string | undefined => {
  if (!href) return undefined;
  if (href.startsWith('#')) return href;
  if (/^(?:\/|mailto:|tel:)/i.test(href))
    return getMarketplaceMarkdownHref(href);
  return isSafeHttpUrl(href) ? href : undefined;
};
