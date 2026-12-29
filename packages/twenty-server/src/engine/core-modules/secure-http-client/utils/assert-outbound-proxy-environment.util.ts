import { assertOutboundHost } from './assert-outbound-host.util';

// Check the whole proxy environment rather than duplicating an HTTP library's
// proxy and NO_PROXY selection rules. A prohibited proxy is a configuration
// error even if a specific request might bypass it.
const PROXY_ENVIRONMENT_KEYS = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NPM_CONFIG_HTTP_PROXY',
  'NPM_CONFIG_HTTPS_PROXY',
  'NPM_CONFIG_PROXY',
] as const;

export const assertOutboundProxyEnvironment = (
  env: NodeJS.ProcessEnv = process.env,
): void => {
  for (const key of PROXY_ENVIRONMENT_KEYS) {
    for (const value of [env[key], env[key.toLowerCase()]]) {
      const proxy = value?.trim();

      if (!proxy) {
        continue;
      }

      let hostname: string;

      try {
        hostname = new URL(
          proxy.includes('://') ? proxy : `http://${proxy}`,
        ).hostname;

        if (!hostname) {
          throw new Error();
        }
      } catch {
        // Never expose proxy URLs: they may contain credentials.
        throw new Error('Invalid outbound proxy configuration');
      }

      assertOutboundHost(hostname);
    }
  }
};
