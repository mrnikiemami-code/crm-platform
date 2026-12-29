import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { type Request } from 'express';

import { OAuthDiscoveryController } from 'src/engine/core-modules/application/application-oauth/controllers/oauth-discovery.controller';
import { ApplicationRegistrationService } from 'src/engine/core-modules/application/application-registration/application-registration.service';
import { DomainServerConfigService } from 'src/engine/core-modules/domain/domain-server-config/services/domain-server-config.service';
import { WorkspaceDomainsService } from 'src/engine/core-modules/domain/workspace-domains/services/workspace-domains.service';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { DiscoveryOriginService } from 'src/engine/core-modules/well-known/discovery-origin.service';

describe('OAuthDiscoveryController', () => {
  let controller: OAuthDiscoveryController;
  let config: Record<string, string | boolean>;
  let frontend: string;
  const workspace = { id: 'test-workspace' };

  const request = (host: string) =>
    ({
      protocol: 'http',
      get: (header: string) =>
        header.toLowerCase() === 'host' ? host : 'spoofed.example',
    }) as unknown as Request;

  beforeEach(async () => {
    config = {
      SERVER_URL: 'https://api.crm.example',
      FRONTEND_URL: 'https://app.crm.example',
      IS_MULTIWORKSPACE_ENABLED: true,
    };
    frontend = 'https://app.crm.example';
    const module = await Test.createTestingModule({
      controllers: [OAuthDiscoveryController],
      providers: [
        DiscoveryOriginService,
        {
          provide: TwentyConfigService,
          useValue: { get: (key: string) => config[key] },
        },
        {
          provide: DomainServerConfigService,
          useValue: { getBaseUrl: () => new URL(frontend) },
        },
        {
          provide: WorkspaceDomainsService,
          useValue: {
            resolveWorkspaceAndPublicDomain: (origin: string) => ({
              workspace: ['https://one.crm.example', 'https://custom.example', 'https://isolated.crm.example'].includes(origin)
                ? workspace
                : null,
              isIsolatedOrigin: origin === 'https://isolated.crm.example',
            }),
            getWorkspaceUrls: () => ({
              customUrl: 'https://custom.example',
              subdomainUrl: 'https://one.crm.example',
            }),
          },
        },
        {
          provide: ApplicationRegistrationService,
          useValue: { findOneByUniversalIdentifierGlobal: jest.fn() },
        },
      ],
    }).compile();
    controller = module.get(OAuthDiscoveryController);
  });

  it.each(['api.crm.example', 'app.crm.example', 'app.twenty.com', 'unknown.example', 'one.crm.example'])(
    'publishes only configured split origins for Host %s, even behind a proxy',
    async (host) => {
      const metadata = await controller.getAuthorizationServerMetadata(request(host));

      expect(metadata).toMatchObject({
        issuer: 'https://api.crm.example',
        authorization_endpoint:
          'https://app.crm.example/authorize?iss=https%3A%2F%2Fapi.crm.example',
        token_endpoint: 'https://api.crm.example/oauth/token',
        registration_endpoint: 'https://api.crm.example/oauth/register',
        revocation_endpoint: 'https://api.crm.example/oauth/revoke',
        introspection_endpoint: 'https://api.crm.example/oauth/introspect',
        authorization_response_iss_parameter_supported: true,
      });
      expect(await controller.getProtectedResourceMetadataRoot(request(host))).toMatchObject({
        resource: 'https://api.crm.example',
        authorization_servers: ['https://api.crm.example'],
      });
      expect(await controller.getProtectedResourceMetadataMcp(request(host))).toMatchObject({
        resource: 'https://api.crm.example/mcp',
        authorization_servers: ['https://api.crm.example'],
      });
    },
  );

  it.each(['one.crm.example', 'custom.example'])(
    'retains an exact registered same-origin workspace %s',
    async (host) => {
      frontend = 'https://api.crm.example';
      config.FRONTEND_URL = frontend;
      const origin = 'https://' + host;

      expect(await controller.getAuthorizationServerMetadata(request(host))).toMatchObject({
        issuer: origin,
        authorization_endpoint: origin + '/authorize',
      });
      expect(await controller.getProtectedResourceMetadataMcp(request(host))).toMatchObject({
        resource: origin + '/mcp',
        authorization_servers: [origin],
      });
    },
  );

  it.each(['app.twenty.com', 'unknown.example', 'isolated.crm.example', 'one.crm.example:8443'])(
    'falls back to the configured single origin for unapproved Host %s',
    async (host) => {
      frontend = 'https://api.crm.example';
      config.FRONTEND_URL = frontend;

      expect(await controller.getAuthorizationServerMetadata(request(host))).toMatchObject({
        issuer: frontend,
        authorization_endpoint: frontend + '/authorize',
      });
    },
  );

  it('fails closed for an upstream API configuration', async () => {
    config.SERVER_URL = 'https://api.twenty.com';

    await expect(controller.getAuthorizationServerMetadata(request('api.crm.example'))).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(controller.getProtectedResourceMetadataMcp(request('api.crm.example'))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not publish a configured upstream authorization destination', async () => {
    frontend = 'https://app.twenty.com';
    config.FRONTEND_URL = frontend;

    await expect(controller.getAuthorizationServerMetadata(request('api.crm.example'))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
