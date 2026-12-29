import { Injectable, ServiceUnavailableException } from '@nestjs/common';

import { type Request } from 'express';

import { WorkspaceDomainsService } from 'src/engine/core-modules/domain/workspace-domains/services/workspace-domains.service';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { resolvePublishedHelpOrigin } from 'src/engine/core-modules/well-known/utils/resolve-published-help-url.util';

@Injectable()
export class DiscoveryOriginService {
  constructor(
    private readonly config: TwentyConfigService,
    private readonly domains: WorkspaceDomainsService,
  ) {}

  async resolve(request: Request): Promise<string> {
    const server = resolvePublishedHelpOrigin({
      serverUrl: this.config.get('SERVER_URL'),
    });
    if (!server)
      throw new ServiceUnavailableException('Missing public API origin');

    // A split front-end domain is not a bearer-token destination. For shared
    // installations accept only an exact, registered workspace URL, with the
    // scheme and port of the configured server even behind a TLS proxy.
    const front = resolvePublishedHelpOrigin({
      frontendUrl: this.config.get('FRONTEND_URL'),
    });
    const host = request.get('host')?.toLowerCase();
    const base = new URL(server);
    if (
      !host ||
      host === base.host ||
      (front && front !== server) ||
      !this.config.get('IS_MULTIWORKSPACE_ENABLED') ||
      !/^[a-z0-9.-]+(?::[0-9]+)?$/.test(host)
    )
      return server;

    const origin = resolvePublishedHelpOrigin({
      serverUrl: base.protocol + '//' + host,
    });
    if (
      !origin ||
      new URL(origin).host !== host ||
      new URL(origin).port !== base.port
    )
      return server;
    const { workspace, isIsolatedOrigin } =
      await this.domains.resolveWorkspaceAndPublicDomain(origin);
    if (!workspace || isIsolatedOrigin) return server;
    const { customUrl, subdomainUrl } =
      this.domains.getWorkspaceUrls(workspace);
    return [customUrl, subdomainUrl].some(
      (url) => resolvePublishedHelpOrigin({ serverUrl: url }) === origin,
    )
      ? origin
      : server;
  }
}
