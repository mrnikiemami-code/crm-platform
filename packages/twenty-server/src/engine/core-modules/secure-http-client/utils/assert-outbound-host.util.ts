import { isBlockedOutboundHost } from 'twenty-shared/utils';

export const assertOutboundHost = (hostname: string): void => {
  if (isBlockedOutboundHost(hostname)) {
    throw new Error('Destination blocked by outbound policy');
  }
};
