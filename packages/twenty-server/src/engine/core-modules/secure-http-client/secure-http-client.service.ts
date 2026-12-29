import * as http from 'http';
import { isIP } from 'net';

import { Injectable, Logger } from '@nestjs/common';

import axios, { type AxiosInstance, type CreateAxiosDefaults } from 'axios';
import axiosRetry from 'axios-retry';
import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';

import { buildAxiosFetch } from '@lifeomic/axios-fetch';

import { createSsrfSafeAgent } from 'src/engine/core-modules/secure-http-client/utils/create-ssrf-safe-agent.util';
import { ALLOW_ALL_INTERNAL_HOSTS } from 'src/engine/core-modules/secure-http-client/constants/allow-all-internal-hosts.constant';
import { normalizeAllowedInternalHost } from 'src/engine/core-modules/secure-http-client/utils/normalize-allowed-internal-host.util';
import { resolveAndValidateHostname } from 'src/engine/core-modules/secure-http-client/utils/resolve-and-validate-hostname.util';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';

import { assertOutboundHost } from './utils/assert-outbound-host.util';
import { assertOutboundProxyEnvironment } from './utils/assert-outbound-proxy-environment.util';
import { type OutboundRequestContext } from './outbound-request-context.type';

const MAX_REDIRECTS = 5;
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

type SecureHttpClientConfig = CreateAxiosDefaults & {
  retries?: number;
  shouldResetTimeout?: boolean;
};

@Injectable()
export class SecureHttpClientService {
  private readonly logger = new Logger(SecureHttpClientService.name);
  private hasWarnedAboutDeprecatedSafeModeFlag = false;

  constructor(private readonly twentyConfigService: TwentyConfigService) {}

  // Returns an SSRF-protected HTTP client for external requests.
  // Protection is enforced at the connection level via custom agents
  // that validate resolved IPs, which covers redirects automatically.
  // When context is provided, outbound requests are logged with
  // workspace/user info for GuardDuty correlation.
  getHttpClient(
    config?: SecureHttpClientConfig,
    context?: OutboundRequestContext,
  ): AxiosInstance {
    const { retries, shouldResetTimeout, ...axiosConfig } = config ?? {};

    const allowedInternalHosts = this.getAllowedInternalHosts();
    const isSafeModeEnabled = this.isSafeModeEnabled(allowedInternalHosts);

    const client = isSafeModeEnabled
      ? axios.create({
          ...axiosConfig,
          httpAgent: createSsrfSafeAgent('http', allowedInternalHosts),
          httpsAgent: createSsrfSafeAgent('https', allowedInternalHosts),
          maxRedirects: Math.min(
            axiosConfig.maxRedirects ?? MAX_REDIRECTS,
            MAX_REDIRECTS,
          ),
        })
      : axios.create(axiosConfig);

    this.enforceOutboundPolicy(client);

    if (isDefined(retries) && retries > 0) {
      axiosRetry(client, {
        retries,
        shouldResetTimeout,
        retryCondition: (error) =>
          axiosRetry.isNetworkOrIdempotentRequestError(error) &&
          error.code !== 'ECONNABORTED' &&
          error.code !== 'ETIMEDOUT',
      });
    }

    if (isSafeModeEnabled) {
      client.interceptors.request.use((requestConfig) => {
        const url = requestConfig.url || requestConfig.baseURL;

        if (url) {
          const parsed = new URL(url, requestConfig.baseURL);

          if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
            throw new Error(
              `Protocol ${parsed.protocol} is not allowed. Only HTTP and HTTPS are permitted.`,
            );
          }
        }

        return requestConfig;
      });
    }

    if (context) {
      client.interceptors.request.use((requestConfig) => {
        this.logger.log(
          `Outbound HTTP request: ${requestConfig.method?.toUpperCase()} ` +
            `[workspace=${context.workspaceId}, source=${context.source}` +
            `${context.userId ? `, user=${context.userId}` : ''}]`,
        );

        return requestConfig;
      });
    }

    return client;
  }

  // Returns a plain HTTP client for requests to trusted internal URLs
  // (e.g., the server's own API endpoints). Not SSRF-protected.
  getInternalHttpClient(config?: CreateAxiosDefaults): AxiosInstance {
    const client = axios.create(config);

    this.enforceOutboundPolicy(client);

    return client;
  }

  private enforceOutboundPolicy(client: AxiosInstance): void {
    client.interceptors.request.use((config) => {
      assertOutboundProxyEnvironment();

      const target = config.url || config.baseURL;

      if (config.baseURL) {
        assertOutboundHost(new URL(config.baseURL, 'http://localhost').hostname);
      }

      if (config.proxy && config.proxy.host) {
        assertOutboundHost(config.proxy.host);
      }

      if (target) {
        const base = config.baseURL || 'http://localhost';

        assertOutboundHost(new URL(target, base).hostname);
      }

      const beforeRedirect = config.beforeRedirect;

      config.beforeRedirect = (...args) => {
        const [options] = args;

        const checkDestination = () => {
          assertOutboundProxyEnvironment();

          if (options.href) {
            assertOutboundHost(new URL(options.href).hostname);
          }

          if (options.hostname) {
            assertOutboundHost(options.hostname);
          }

          if (options.host) {
            assertOutboundHost(options.host);
          }

          if (typeof options.path === 'string' && /^https?:\/\//i.test(options.path)) {
            assertOutboundHost(new URL(options.path).hostname);
          }
        };

        checkDestination();
        if (beforeRedirect) {
          beforeRedirect(...args);
          checkDestination();
        }
      };

      return config;
    });
  }

  createSsrfSafeFetch(): typeof globalThis.fetch {
    return buildAxiosFetch(this.getHttpClient()) as typeof globalThis.fetch;
  }

  // For libraries that own their HTTP stack and only accept an agent
  // (openid-client). Undefined means no restriction.
  getSsrfSafeAgent(url: URL): http.Agent | undefined {
    assertOutboundHost(url.hostname);

    const allowedInternalHosts = this.getAllowedInternalHosts();

    if (!this.isSafeModeEnabled(allowedInternalHosts)) {
      return undefined;
    }

    return createSsrfSafeAgent(
      url.protocol === 'https:' ? 'https' : 'http',
      allowedInternalHosts,
    );
  }

  async getValidatedHost(hostnameOrUrl: string): Promise<string> {
    if (hostnameOrUrl.includes('://')) {
      assertOutboundHost(new URL(hostnameOrUrl).hostname);
    } else if (!isIP(hostnameOrUrl)) {
      assertOutboundHost(new URL('http://' + hostnameOrUrl).hostname);
    }

    const allowedInternalHosts = this.getAllowedInternalHosts();

    if (!this.isSafeModeEnabled(allowedInternalHosts)) {
      return hostnameOrUrl;
    }

    return resolveAndValidateHostname(hostnameOrUrl, allowedInternalHosts);
  }

  private getAllowedInternalHosts(): string[] {
    // OUTBOUND_HTTP_SAFE_MODE_ENABLED is deprecated but still honoured so
    // self-hosted setups that turned it off keep working after upgrading.
    if (
      this.twentyConfigService.get('OUTBOUND_HTTP_SAFE_MODE_ENABLED') === false
    ) {
      if (!this.hasWarnedAboutDeprecatedSafeModeFlag) {
        this.hasWarnedAboutDeprecatedSafeModeFlag = true;
        this.logger.warn(
          'OUTBOUND_HTTP_SAFE_MODE_ENABLED=false is deprecated and overrides OUTBOUND_HTTP_ALLOWED_INTERNAL_HOSTS: every private address is reachable. Remove it and list the internal hosts you need instead.',
        );
      }

      return [ALLOW_ALL_INTERNAL_HOSTS];
    }

    return this.twentyConfigService
      .get('OUTBOUND_HTTP_ALLOWED_INTERNAL_HOSTS')
      .map(normalizeAllowedInternalHost)
      .filter(isNonEmptyString);
  }

  private isSafeModeEnabled(allowedInternalHosts: string[]): boolean {
    return !allowedInternalHosts.includes(ALLOW_ALL_INTERNAL_HOSTS);
  }
}
