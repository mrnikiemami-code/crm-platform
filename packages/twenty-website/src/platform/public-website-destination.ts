import { getMarketplaceDeploymentBaseUrl } from '../apps-marketplace/marketplace-deployment-url.ts';

// Public deployment destinations only; the returned object contains no secrets.
export const getPublicWebsiteDestination = (
  value?: string,
): string | undefined => {
  const base = getMarketplaceDeploymentBaseUrl(value);
  if (!base) return undefined;

  const url = new URL(base);
  return isExcludedWebsiteAccount(url) ? undefined : base;
};

// Check the account separately so partner links can retain signed query strings.
export const isExcludedWebsiteAccount = (url: URL): boolean => {
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  const path = decodeURIComponent(url.pathname)
    .toLowerCase()
    .replace(/\/+$/, '');

  // Known vendor-owned accounts on shared services are exclusions, not
  // defaults. Apply them even if supplied under another shell setting.
  return (
    (host === 'discord.gg' && /^\/cx5n4jzs57(?:\/|$)/.test(path)) ||
    (['discord.com', 'www.discord.com'].includes(host) &&
      /^\/invite\/cx5n4jzs57(?:\/|$)/.test(path)) ||
    (['linkedin.com', 'www.linkedin.com'].includes(host) &&
      /^\/company\/twenty(?:\/|$)/.test(path)) ||
    (['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(host) &&
      /^\/twentycrm(?:\/|$)/.test(path)) ||
    (['cal.com', 'www.cal.com'].includes(host) &&
      /^\/forms\/f7841033-0a20-4958-8c92-4e34ec128a81(?:\/|$)/.test(path))
  );
};

export const getPublicWebsiteHttpsDestination = (
  value?: string,
): string | undefined => {
  const base = getPublicWebsiteDestination(value);
  return base?.startsWith('https://') ? base : undefined;
};
