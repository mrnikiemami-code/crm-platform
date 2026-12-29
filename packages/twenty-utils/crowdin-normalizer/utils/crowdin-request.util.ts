import { CrowdinApiError } from '../errors/crowdin-api.error';
import { type CrowdinContext } from '../types/crowdin-context.type';

import { getCrowdinBaseUrl } from './get-crowdin-base-url.util';

export async function crowdinRequest<T>(
  { token }: CrowdinContext,
  endpoint: string,
  options: RequestInit = {},
): Promise<T | undefined> {
  const response = await fetch(`${getCrowdinBaseUrl()}/api/v2${endpoint}`, {
    ...options,
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const body = await response.text();

  if (!response.ok) {
    if (response.status === 404) return undefined;

    throw new CrowdinApiError(response.status, body);
  }

  if (!body) return undefined;

  return JSON.parse(body) as T;
}
