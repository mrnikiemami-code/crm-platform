import {
  discoveryHeaders,
  getDiscoveryLinks,
  unavailable,
} from '@/platform/crm-discovery';

export const dynamic = 'force-dynamic';

export async function GET() {
  const links = getDiscoveryLinks();
  if (!links) return unavailable();
  const apiCatalog = {
    linkset: [
      {
        anchor: `${links.api}/rest`,
        'service-desc': [
          { href: `${links.api}/rest/open-api/core`, type: 'application/json' },
        ],
        'service-doc': [{ href: links.apiGuide, type: 'text/html' }],
        'service-meta': [
          {
            href: `${links.api}/.well-known/oauth-protected-resource`,
            type: 'application/json',
          },
        ],
      },
      {
        anchor: `${links.api}/rest/metadata`,
        'service-desc': [
          {
            href: `${links.api}/rest/open-api/metadata`,
            type: 'application/json',
          },
        ],
        'service-doc': [{ href: links.apiGuide, type: 'text/html' }],
      },
      {
        anchor: `${links.api}/graphql`,
        'service-doc': [{ href: links.apiGuide, type: 'text/html' }],
      },
      {
        anchor: `${links.api}/mcp`,
        'service-desc': [
          {
            href: links.card,
            type: 'application/json',
          },
        ],
        'service-doc': [{ href: links.mcpGuide, type: 'text/html' }],
      },
    ],
  };

  return new Response(JSON.stringify(apiCatalog, null, 2), {
    headers: {
      ...discoveryHeaders,
      'Content-Type':
        'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
    },
  });
}
