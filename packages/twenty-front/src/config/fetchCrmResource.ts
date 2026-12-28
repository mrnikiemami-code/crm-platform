import { isBlockedOutboundHost } from 'twenty-shared/utils';

// These endpoints use the CRM's same-origin reverse proxy. Only preview
// callers may consume a locally created object URL.
export const fetchCrmResource = async (
  input: string,
  init: RequestInit = {},
  allowBlob = false,
): Promise<Response> => {
  const origin = window.location.origin;
  const url = new URL(input, origin);
  const localBlob = allowBlob && url.protocol === 'blob:';

  if (
    origin === 'null' ||
    url.origin !== origin ||
    (!localBlob && !['http:', 'https:'].includes(url.protocol)) ||
    url.username ||
    url.password ||
    isBlockedOutboundHost(url.hostname)
  ) {
    throw new Error('Destination blocked by outbound policy');
  }

  return fetch(url.href, { ...init, redirect: 'error', mode: 'same-origin' });
};
