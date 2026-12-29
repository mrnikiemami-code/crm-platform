import { MCP_PROTOCOL_VERSION } from 'src/engine/api/mcp/constants/mcp-protocol-version.const';
import { buildMcpServerCard } from 'src/engine/core-modules/well-known/utils/build-mcp-server-card.util';

describe('buildMcpServerCard', () => {
  it('advertises the streamable-http endpoint on the given host', () => {
    const card = buildMcpServerCard({
      baseUrl: 'https://mycompany.crm.example',
      version: '1.2.3',
    });

    expect(card.remotes).toHaveLength(1);
    expect(card.remotes[0]).toMatchObject({
      type: 'streamable-http',
      url: 'https://mycompany.crm.example/mcp',
      supportedProtocolVersions: [MCP_PROTOCOL_VERSION],
    });
  });

  it('carries the registry schema, stable identity and passed version', () => {
    const card = buildMcpServerCard({
      baseUrl: 'https://api.crm.example',
      version: '0.42.0',
    });

    expect(card.$schema).toBe(
      'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    );
    expect(card.name).toBe('local.crm/crm');
    expect(card.version).toBe('0.42.0');
    expect(card).not.toHaveProperty('repository');
    expect(card).not.toHaveProperty('websiteUrl');
  });

  it('takes public identity from the configured site and retains the workspace endpoint', () => {
    const card = buildMcpServerCard({
      baseUrl: 'https://tenant.example',
      publishedHelpUrl: 'https://crm.example/help',
      version: '1.0.0',
    });

    expect(card.name).toBe('example.crm/crm');
    expect(card.websiteUrl).toBe('https://crm.example');
    expect(card.remotes[0].url).toBe('https://tenant.example/mcp');
  });

  it('marks the Authorization header optional and secret (OAuth or API key)', () => {
    const card = buildMcpServerCard({
      baseUrl: 'https://mycompany.crm.example',
      version: '1.0.0',
    });

    expect(card.remotes[0].headers).toEqual([
      expect.objectContaining({
        name: 'Authorization',
        isRequired: false,
        isSecret: true,
      }),
    ]);
  });
});
