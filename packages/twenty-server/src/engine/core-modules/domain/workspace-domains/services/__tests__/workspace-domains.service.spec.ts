import { type Repository } from 'typeorm';

import { DomainServerConfigService } from 'src/engine/core-modules/domain/domain-server-config/services/domain-server-config.service';
import { WorkspaceDomainsService } from 'src/engine/core-modules/domain/workspace-domains/services/workspace-domains.service';
import { PublicDomainEntity } from 'src/engine/core-modules/public-domain/public-domain.entity';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { SEED_APPLE_WORKSPACE_ID } from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

const buildWorkspace = (id: string, subdomain: string) =>
  ({ id, subdomain }) as WorkspaceEntity;

const buildService = ({
  config,
  workspaces,
}: {
  config: Record<string, unknown>;
  workspaces: WorkspaceEntity[];
}) => {
  const configService = {
    get: (key: string) => config[key],
  } as unknown as TwentyConfigService;

  const workspaceRepository = {
    find: jest.fn().mockResolvedValue(workspaces),
    findOne: jest.fn().mockResolvedValue(null),
  } as unknown as Repository<WorkspaceEntity>;

  const publicDomainRepository = {
    findOne: jest.fn().mockResolvedValue(null),
  } as unknown as Repository<PublicDomainEntity>;

  const domainServerConfigService = {
    getFrontUrl: () => new URL('http://localhost:3002'),
    getSubdomainAndDomainFromUrl: () => ({
      subdomain: undefined,
      domain: 'localhost',
      isPublicDomainOrigin: false,
    }),
    getPublicBaseHostnameOrUndefined: () => undefined,
  } as unknown as DomainServerConfigService;

  return new WorkspaceDomainsService(
    domainServerConfigService,
    configService,
    workspaceRepository,
    publicDomainRepository,
  );
};

describe('WorkspaceDomainsService single-workspace resolution', () => {
  const otherWorkspace = buildWorkspace('other-id', 'g090mx0044pg');
  const namedWorkspace = buildWorkspace('4d-id', 'glorious-aqua-whale');

  it('serves the workspace the deployment names, not the newest one', async () => {
    const service = buildService({
      config: {
        IS_MULTIWORKSPACE_ENABLED: false,
        DEFAULT_SUBDOMAIN: 'glorious-aqua-whale',
      },
      workspaces: [otherWorkspace, namedWorkspace],
    });

    await expect(
      service.getWorkspaceByOriginOrDefaultWorkspace('http://localhost:3002'),
    ).resolves.toBe(namedWorkspace);
  });

  it('keeps the previous fallback when no workspace is named', async () => {
    const appleSeed = buildWorkspace(SEED_APPLE_WORKSPACE_ID, 'apple');
    const service = buildService({
      config: { IS_MULTIWORKSPACE_ENABLED: false, DEFAULT_SUBDOMAIN: 'app' },
      workspaces: [otherWorkspace, appleSeed, namedWorkspace],
    });

    await expect(
      service.getWorkspaceByOriginOrDefaultWorkspace('http://localhost:3002'),
    ).resolves.toBe(appleSeed);
  });

  it('reports the app origin itself, without a subdomain, as the workspace URL', () => {
    const service = buildService({
      config: {
        IS_MULTIWORKSPACE_ENABLED: false,
        DEFAULT_SUBDOMAIN: 'glorious-aqua-whale',
        SERVER_URL: 'http://localhost:3002',
      },
      workspaces: [namedWorkspace],
    });

    expect(
      service.getWorkspaceUrls({
        subdomain: 'glorious-aqua-whale',
        customDomain: null,
        isCustomDomainEnabled: false,
      }).subdomainUrl,
    ).toBe('http://localhost:3002/');
  });
});
