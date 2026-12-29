import { isBlockedOutboundHost } from 'twenty-shared/utils';

export const getCodeInterpreterServerUrl = (serverUrl: string): string => {
  const authority = serverUrl.match(/^https?:\/\/([^/]+)/i)?.[1];

  if (
    !authority ||
    /[\s\u0000-\u001f\u007f\\?#]/.test(serverUrl) ||
    authority.includes('@')
  ) {
    throw new Error('Invalid CRM server URL');
  }

  const endpoint = new URL(serverUrl);

  if (
    endpoint.username ||
    endpoint.password ||
    isBlockedOutboundHost(endpoint.hostname)
  ) {
    throw new Error('Destination blocked by outbound policy');
  }

  return endpoint.href.replace(/\/+$/, '');
};
