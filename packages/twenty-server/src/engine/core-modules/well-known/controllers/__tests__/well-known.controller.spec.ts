import { Test, type TestingModule } from '@nestjs/testing';

import { type Request } from 'express';

import { WellKnownController } from 'src/engine/core-modules/well-known/controllers/well-known.controller';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';

import { DiscoveryOriginService } from 'src/engine/core-modules/well-known/discovery-origin.service';
import { WorkspaceDomainsService } from 'src/engine/core-modules/domain/workspace-domains/services/workspace-domains.service';

describe('WellKnownController', () => {
  let controller: WellKnownController;
  const configGet = jest.fn();

  const buildMockRequest = (host: string, protocol = 'https') =>
    ({
      protocol,
      get: (header: string) =>
        header.toLowerCase() === 'host' ? host : undefined,
    }) as unknown as Request;

  beforeEach(async () => {
    configGet.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WellKnownController],
      providers: [
        DiscoveryOriginService,
        {
          provide: WorkspaceDomainsService,
          useValue: {
            resolveWorkspaceAndPublicDomain: async (origin: string) => ({
              workspace: {},
              isIsolatedOrigin: origin.includes('isolated'),
            }),
            getWorkspaceUrls: () => ({
              subdomainUrl: 'https://one.crm.example',
              customUrl: 'https://two.example',
            }),
          },
        },
        {
          provide: TwentyConfigService,
          useValue: { get: configGet },
        },
      ],
    }).compile();

    controller = module.get(WellKnownController);
  });

  describe('getMcpServerCard', () => {
    it('builds the card for the configured API', async () => {
      configGet.mockImplementation((key: string) =>
        key === 'APP_VERSION' ? '1.2.3' : 'https://workspace.crm.example',
      );

      const card = await controller.getMcpServerCard(
        buildMockRequest('workspace.crm.example'),
      );

      expect(card.remotes[0].url).toBe('https://workspace.crm.example/mcp');
      expect(card.version).toBe('1.2.3');
    });

    it('falls back to 0.0.0 when APP_VERSION is unset', async () => {
      configGet.mockImplementation((key: string) =>
        key === 'SERVER_URL' ? 'https://workspace.crm.example' : undefined,
      );

      const card = await controller.getMcpServerCard(
        buildMockRequest('workspace.crm.example'),
      );

      expect(card.version).toBe('0.0.0');
    });
  });

  describe('getApiCatalog', () => {
    const configReturning =
      (values: Record<string, string | undefined>) => (key: string) =>
        values[key];

    it('returns a parseable linkset anchored on the configured host', async () => {
      configGet.mockImplementation(
        configReturning({ SERVER_URL: 'https://workspace.crm.example' }),
      );

      const body = await controller.getApiCatalog(
        buildMockRequest('workspace.crm.example'),
      );

      const parsed = JSON.parse(body);

      expect(
        parsed.linkset.map((entry: { anchor: string }) => entry.anchor),
      ).toContain('https://workspace.crm.example/rest');
    });

    it('supports configured HTTP on loopback', async () => {
      configGet.mockImplementation(
        configReturning({ SERVER_URL: 'http://localhost:3000' }),
      );

      const body = await controller.getApiCatalog(
        buildMockRequest('localhost:3000', 'http'),
      );

      expect(JSON.parse(body).linkset[0].anchor).toBe(
        'http://localhost:3000/rest',
      );
    });

    it('never derives the help origin from a hostile Host header', async () => {
      configGet.mockImplementation(
        configReturning({ SERVER_URL: 'https://api.customer.example' }),
      );

      const body = await controller.getApiCatalog(
        buildMockRequest('attacker.example', 'https'),
      );

      for (const entry of JSON.parse(body).linkset) {
        expect(entry['service-doc'][0].href).toBe(
          'https://api.customer.example/help',
        );
        expect(entry.anchor.startsWith('https://api.customer.example/')).toBe(
          true,
        );
      }
    });

    it('points help at the front origin when API and front are split', async () => {
      configGet.mockImplementation(
        configReturning({
          FRONTEND_URL: 'https://app.customer.example',
          SERVER_URL: 'https://api.customer.example',
        }),
      );

      const body = await controller.getApiCatalog(
        buildMockRequest('api.customer.example'),
      );

      for (const entry of JSON.parse(body).linkset) {
        expect(entry.anchor.startsWith('https://api.customer.example')).toBe(
          true,
        );
        expect(entry['service-doc'][0].href).toBe(
          'https://app.customer.example/help',
        );
      }
    });

    it.each(['', 'https://app.twenty.com', 'https://user:pass@api.example'])(
      'rejects invalid SERVER_URL %s',
      async (server) => {
        configGet.mockImplementation(configReturning({ SERVER_URL: server }));
        await expect(
          controller.getApiCatalog(buildMockRequest('workspace.crm.example')),
        ).rejects.toThrow('Missing public API origin');
      },
    );
    it.each([
      'one.crm.example',
      'two.example',
      'isolated.example',
      'spoof.example',
      'one.crm.example:444',
      'app.twenty.com',
    ])('validates tenant %s behind a proxy', async (host) => {
      configGet.mockImplementation((key: string) =>
        key === 'IS_MULTIWORKSPACE_ENABLED'
          ? true
          : key === 'SERVER_URL'
            ? 'https://crm.example'
            : undefined,
      );
      const card = await controller.getMcpServerCard(
        buildMockRequest(host, 'http'),
      );
      const expected = ['one.crm.example', 'two.example'].includes(host)
        ? host
        : 'crm.example';
      expect(card.remotes[0].url).toBe('https://' + expected + '/mcp');
    });
  });
});
