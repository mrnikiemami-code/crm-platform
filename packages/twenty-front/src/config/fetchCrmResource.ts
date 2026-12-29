import { isBlockedOutboundHost } from 'twenty-shared/utils';

import { REACT_APP_SERVER_BASE_URL } from '~/config';

const configuredApiOrigin = (): string | undefined => {
  try {
    const api = new URL(REACT_APP_SERVER_BASE_URL, window.location.origin);

    if (
      ['http:', 'https:'].includes(api.protocol) &&
      !api.username &&
      !api.password &&
      !/[\\?#\s]/.test(REACT_APP_SERVER_BASE_URL) &&
      !isBlockedOutboundHost(api.hostname)
    ) {
      return api.origin;
    }
  } catch {
    // An invalid API setting must not grant access to another origin.
  }

  return undefined;
};

export const fetchCrmResource = async (
  input: string,
  init: RequestInit = {},
  allowBlob = false,
): Promise<Response> => {
  const origin = window.location.origin;
  const url = new URL(input, origin);
  const local = url.origin === origin;
  const localBlob = allowBlob && local && url.protocol === 'blob:';
  const api = url.origin === configuredApiOrigin();

  if (
    origin === 'null' ||
    (!local && !api) ||
    (!localBlob && !['http:', 'https:'].includes(url.protocol)) ||
    (new Headers(init.headers).has('authorization') && (!api || localBlob)) ||
    url.username ||
    url.password ||
    isBlockedOutboundHost(localBlob ? window.location.hostname : url.hostname)
  ) {
    throw new Error('Destination blocked by outbound policy');
  }

  return fetch(url.href, {
    ...init,
    redirect: 'error',
    ...(local
      ? { mode: 'same-origin' as const }
      : { mode: 'cors' as const, credentials: 'omit' as const }),
  });
};
