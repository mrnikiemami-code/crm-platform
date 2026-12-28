import { isBlockedOutboundHost } from './isBlockedOutboundHost';

export const isLocalReportingEndpoint = (
  endpoint: string | null | undefined,
  installation: string | null | undefined,
): boolean => {
  if (!endpoint || !installation) {
    return false;
  }

  try {
    const url = new URL(endpoint);

    return (
      ['https:', 'http:'].includes(url.protocol) &&
      !isBlockedOutboundHost(url.hostname) &&
      url.origin === new URL(installation).origin
    );
  } catch {
    return false;
  }
};
