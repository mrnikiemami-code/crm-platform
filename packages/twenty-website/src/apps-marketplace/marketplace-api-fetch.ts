import 'server-only';

import { getMarketplaceDeploymentBaseUrl } from './marketplace-deployment-url';

const REVALIDATE_SECONDS = 300;

export async function marketplaceGraphqlRequest<TData>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<TData> {
  const baseUrl = getMarketplaceDeploymentBaseUrl(
    process.env.CRM_MARKETPLACE_API_URL ??
      process.env.TWENTY_MARKETPLACE_API_URL,
  );

  if (baseUrl === undefined) {
    throw new Error('CRM marketplace API is not configured or prohibited');
  }

  const response = await fetch(`${baseUrl}/metadata`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
    redirect: 'error',
    next: { revalidate: REVALIDATE_SECONDS },
  });

  if (!response.ok) {
    throw new Error(`CRM marketplace API request failed (${response.status})`);
  }

  const json = (await response.json()) as {
    data?: TData;
    errors?: { message: string }[];
  };

  if (json.errors !== undefined && json.errors.length > 0) {
    throw new Error('CRM marketplace API returned GraphQL errors');
  }

  if (json.data === undefined) {
    throw new Error('CRM marketplace API returned no data');
  }

  return json.data;
}
