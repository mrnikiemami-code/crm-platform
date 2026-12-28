import {
  getMarketplaceDisplayHttpUrl,
  isBlockedOutboundHost,
} from 'twenty-shared/utils';

// The operator, not catalog data or the browser, chooses these destinations.
// Keep deployment prefixes; reject ambiguous paths and URL credentials.
export const getMarketplaceDeploymentBaseUrl = (
  value?: string,
): string | undefined => {
  if (
    typeof value !== 'string' ||
    !/^https?:\/\//i.test(value) ||
    /[\s\u0000-\u001f\u007f\\?#]/.test(value)
  ) {
    return undefined;
  }

  try {
    const url = new URL(value);
    const authority = value.match(/^https?:\/\/([^/]+)/i)?.[1];
    const rawPath = value.replace(/^https?:\/\/[^/]+/i, '');
    const decodedPath = decodeURIComponent(rawPath);

    if (
      authority?.includes('@') ||
      url.username ||
      url.password ||
      isBlockedOutboundHost(url.hostname) ||
      !getMarketplaceDisplayHttpUrl(value) ||
      /%2f|%5c/i.test(rawPath) ||
      /%[\da-f]{2}|[\\\u0000-\u001f\u007f?#]/i.test(decodedPath) ||
      decodedPath.includes('//') ||
      decodedPath
        .split('/')
        .some((segment) => segment === '.' || segment === '..')
    ) {
      return undefined;
    }

    return url.href.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
};
