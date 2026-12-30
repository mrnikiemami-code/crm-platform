import crypto from 'crypto';

import gql from 'graphql-tag';
import request from 'supertest';
import { makeMetadataAPIRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';

import { type ApiKeyService } from 'src/engine/core-modules/api-key/services/api-key.service';
import { SEED_APPLE_WORKSPACE_ID, SEED_YCOMBINATOR_WORKSPACE_ID } from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

describe('R02 independent CRM MCP and OAuth (integration)', () => {
  const base = () => `http://localhost:${APP_PORT}`;
  const callback = 'http://127.0.0.1:12345/callback';
  const keyIds: { id: string; workspaceId: string }[] = [];
  let keyService: ApiKeyService;

  const rpc = (token: string | undefined, method: string, params?: Record<string, unknown>) => {
    const req = request(base()).post('/mcp').set('Accept', 'application/json');
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req.send({ jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) });
  };

  const call = async (token: string, name: string, args: Record<string, unknown>) => {
    const response = await rpc(token, 'tools/call', { name, arguments: args }).expect(200);

    expect(response.body.error).toBeUndefined();

    return JSON.parse(response.body.result.content[0].text);
  };

  const createKey = async (workspaceId: string) => {
    const [role] = await global.testDataSource.query(
      'SELECT id FROM core."role" WHERE "workspaceId" = $1 AND label = $2',
      [workspaceId, 'Admin'],
    );
    expect(role).toBeDefined();

    const expiresAt = new Date(Date.now() + 600_000);
    const key = await keyService.create({
      workspaceId,
      name: 'R02 synthetic MCP',
      roleId: role.id,
      expiresAt,
      revokedAt: undefined,
    });
    keyIds.push({ id: key.id, workspaceId });
    const generated = await keyService.generateApiKeyToken(workspaceId, key.id, expiresAt);
    if (!generated) throw new Error('Missing synthetic test key');
    return generated.token;
  };

  beforeAll(() => {
    keyService = getAppProviderByClassName<ApiKeyService>('ApiKeyService');
  });

  afterAll(async () => {
    for (const key of keyIds) await keyService.revoke(key.id, key.workspaceId);
  });

  it('keeps discovery and the OAuth challenge on the configured API origin', async () => {
    const discovery = await request(base()).get('/.well-known/oauth-authorization-server').expect(200);
    const issuer = discovery.body.issuer;
    const protectedResource = await request(base()).get('/.well-known/oauth-protected-resource/mcp').expect(200);
    expect(protectedResource.body.resource).toBe(issuer + '/mcp');
    expect(protectedResource.body.authorization_servers).toEqual([issuer]);

    const unauthenticated = await rpc(undefined, 'tools/list').expect(401);
    expect(unauthenticated.headers['www-authenticate']).toContain(
      issuer + '/.well-known/oauth-protected-resource/mcp',
    );
    const spoofed = await request(base())
      .get('/.well-known/oauth-authorization-server')
      .set('Host', 'app.twenty.com')
      .set('X-Forwarded-Host', 'attacker.example')
      .expect(200);
    expect(spoofed.body).toEqual(discovery.body);
  });

  it('rejects vendor callbacks but preserves public PKCE clients and real workspace isolation', async () => {
    const rejected = await request(base()).post('/oauth/register').send({
      client_name: 'R02 blocked fixture',
      redirect_uris: ['https://app.twenty.com/callback'],
      scope: 'api',
    }).expect(400);
    expect(rejected.body.error).toBe('invalid_client_metadata');

    const discovery = await request(base()).get('/.well-known/oauth-authorization-server').expect(200);
    const issuer = discovery.body.issuer;
    const registration = await request(base()).post('/oauth/register').send({
      client_name: 'R02 synthetic public MCP',
      redirect_uris: [callback],
      scope: 'api profile',
    }).expect(201);
    const clientId = registration.body.client_id;
    expect(registration.body.registration_client_uri).toBe(issuer + '/oauth/register/' + clientId);
    const readback = await request(base()).get('/oauth/register/' + clientId).expect(200);
    expect(readback.body.registration_client_uri).toBe(registration.body.registration_client_uri);

    const verifier = crypto.randomBytes(48).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const query = gql`
      mutation R02Authorize($clientId: String!, $redirectUrl: String!, $codeChallenge: String!, $issuer: String!, $scope: String!) {
        authorizeApp(clientId: $clientId, redirectUrl: $redirectUrl, codeChallenge: $codeChallenge, issuer: $issuer, scope: $scope) {
          redirectUrl
        }
      }
    `;
    const variables = { clientId, redirectUrl: callback, codeChallenge, issuer, scope: 'api' };
    const blocked = await makeMetadataAPIRequest({ query, variables: { ...variables, issuer: 'https://api.twenty.com' } });
    expect(blocked.body.errors).toBeDefined();
    const badScope = await makeMetadataAPIRequest({ query, variables: { ...variables, scope: 'unregistered' } });
    expect(badScope.body.errors).toBeDefined();
    const limited = await makeMetadataAPIRequest({
      query,
      variables: { ...variables, scope: 'profile' },
    });
    expect(limited.body.errors).toBeUndefined();
    const limitedCode = new URL(limited.body.data.authorizeApp.redirectUrl).searchParams.get('code');
    const issued = await request(base()).post('/oauth/token').send({
      grant_type: 'authorization_code',
      client_id: clientId,
      code: limitedCode,
      code_verifier: verifier,
      redirect_uri: callback,
    }).expect(200);
    const refresh = {
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: issued.body.refresh_token,
    };
    const expanded = await request(base()).post('/oauth/token').send({
      ...refresh, scope: 'api',
    }).expect(400);
    expect(expanded.body.error).toBe('invalid_scope');
    const renewed = await request(base()).post('/oauth/token').send(refresh).expect(200);
    for (const pair of [issued.body, renewed.body]) {
      expect(pair.scope).toBe('profile');
      const denied = await rpc(pair.access_token, 'tools/list').expect(403);
      expect(denied.headers['www-authenticate']).toContain('insufficient_scope');
    }

    const granted = await makeMetadataAPIRequest({ query, variables });
    expect(granted.body.errors).toBeUndefined();
    const redirect = new URL(granted.body.data.authorizeApp.redirectUrl);
    expect(redirect.origin + redirect.pathname).toBe(callback);
    expect(redirect.searchParams.get('iss')).toBe(issuer);
    const tokenResponse = await request(base()).post('/oauth/token').send({
      grant_type: 'authorization_code',
      client_id: clientId,
      code: redirect.searchParams.get('code'),
      code_verifier: verifier,
      redirect_uri: callback,
    }).expect(200);
    const oauthToken = tokenResponse.body.access_token;
    expect(typeof oauthToken).toBe('string');

    const appleKey = await createKey(SEED_APPLE_WORKSPACE_ID);
    const otherKey = await createKey(SEED_YCOMBINATOR_WORKSPACE_ID);
    for (const token of [oauthToken, appleKey, otherKey]) {
      const initialized = await rpc(token, 'initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'R02 synthetic', version: '1.0' },
      }).expect(200);
      expect(initialized.body.result.serverInfo.name).toBe('CRM MCP Server');
      const tools = await rpc(token, 'tools/list').expect(200);
      expect(tools.body.result.tools).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'get_tool_catalog' }),
        expect.objectContaining({ name: 'learn_tools' }),
        expect.objectContaining({ name: 'execute_tool' }),
      ]));
    }
    const catalog = await call(appleKey, 'get_tool_catalog', {});
    expect(JSON.stringify(catalog)).toContain('create_one_company');
    const learned = await call(appleKey, 'learn_tools', { toolNames: ['create_one_company', 'find_one_company'] });
    expect(JSON.stringify(learned)).toContain('create_one_company');

    const marker = 'R02 synthetic ' + crypto.randomUUID();
    const created = await call(appleKey, 'execute_tool', { toolName: 'create_one_company', arguments: { name: marker } });
    expect(created.success).toBe(true);
    const id = created.result.id;
    expect(typeof id).toBe('string');
    const read = (token: string) => call(token, 'execute_tool', { toolName: 'find_one_company', arguments: { id, select: ['id', 'name'] } });
    expect(JSON.stringify(await read(appleKey))).toContain(marker);
    expect(JSON.stringify(await read(oauthToken))).toContain(marker);
    expect(JSON.stringify(await read(otherKey))).not.toContain(marker);
    const otherMarker = 'R02 second workspace ' + crypto.randomUUID();
    const otherRecord = await call(otherKey, 'execute_tool', { toolName: 'create_one_company', arguments: { name: otherMarker } });
    expect(otherRecord.success).toBe(true);

    const key = keyIds[0];
    await keyService.revoke(key.id, key.workspaceId);
    await rpc(appleKey, 'tools/list').expect(401);
  });
});
