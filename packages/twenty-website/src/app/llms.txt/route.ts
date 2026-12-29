import {
  discoveryHeaders,
  getDiscoveryLinks,
  unavailable,
} from '@/platform/crm-discovery';

export const dynamic = 'force-dynamic';

export async function GET() {
  const links = getDiscoveryLinks();
  if (!links) return unavailable();
  const { app, api, help, apiGuide, mcpGuide, card } = links;
  return new Response(
    `# CRM

> Workspace-scoped customer relationship management. Use the installation and workspace approved by your administrator.

- [Application](${app})
- [Help](${help})
- [API guide](${apiGuide})
- [API catalog](${api}/.well-known/api-catalog)
- [REST OpenAPI](${api}/rest/open-api/core)
- [Metadata OpenAPI](${api}/rest/open-api/metadata)
- [GraphQL](${api}/graphql)
- [MCP guide](${mcpGuide})
- [MCP server card](${card})
- [MCP endpoint](${api}/mcp)
- [OAuth protected resource](${api}/.well-known/oauth-protected-resource/mcp)

Use OAuth or an API key in the Authorization header. Never include credentials in URLs.
`,
    {
      headers: {
        ...discoveryHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
      },
    },
  );
}
