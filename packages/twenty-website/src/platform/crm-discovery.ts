import { getPublicWebsiteDestination } from './public-website-destination';

export function getDiscoveryLinks() {
  const app = getPublicWebsiteDestination(
    process.env.CRM_APP_BASE_URL ?? process.env.TWENTY_APP_BASE_URL,
  );
  const api = getPublicWebsiteDestination(process.env.CRM_API_BASE_URL || app);
  if (!app || !api) return null;

  const docs = getPublicWebsiteDestination(
    process.env.CRM_WEBSITE_DOCS_BASE_URL,
  );
  return {
    app,
    api,
    help: app + '/help',
    card: api + '/.well-known/mcp/server-card.json',
    apiGuide: docs ? docs + '/developers/extend/api' : app + '/help',
    mcpGuide: docs ? docs + '/user-guide/ai/capabilities/mcp' : app + '/help',
  };
}

export const discoveryHeaders = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export const unavailable = () =>
  new Response(null, { status: 503, headers: discoveryHeaders });
