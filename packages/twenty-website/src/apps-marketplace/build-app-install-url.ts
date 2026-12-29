import 'server-only';

import { getMarketplaceDeploymentBaseUrl } from './marketplace-deployment-url';

export const buildAppInstallUrl = (
  universalIdentifier: string,
): string | undefined => {
  const baseUrl = getMarketplaceDeploymentBaseUrl(
    process.env.CRM_APP_BASE_URL ?? process.env.TWENTY_APP_BASE_URL,
  );

  // Registration identifiers are UUIDs, not arbitrary return paths.
  if (
    baseUrl === undefined ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(universalIdentifier)
  ) {
    return undefined;
  }

  const returnToPath = `/settings/applications/available/${universalIdentifier}`;

  return `${baseUrl}/?returnToPath=${encodeURIComponent(returnToPath)}`;
};
