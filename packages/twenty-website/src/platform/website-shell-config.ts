import 'server-only';

import { getMarketplaceDeploymentBaseUrl } from '@/apps-marketplace/marketplace-deployment-url';

export type WebsiteShellConfig = {
  appWelcome?: string;
  docsUserGuide?: string;
  docsDevelopers?: string;
  docsGettingStarted?: string;
  github?: string;
  discord?: string;
  linkedin?: string;
  x?: string;
  trustCenter?: string;
  calLink?: string;
};

// Public deployment destinations only; the returned object contains no secrets.
const getShellUrl = (value?: string): string | undefined => {
  const base = getMarketplaceDeploymentBaseUrl(value);
  if (!base) return undefined;

  const url = new URL(base);
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  const path = decodeURIComponent(url.pathname).toLowerCase().replace(/\/+$/, '');

  // Known vendor-owned accounts on shared services are exclusions, not
  // defaults. Apply them even if supplied under another shell setting.
  if (
    ((host === 'discord.gg' && /^\/cx5n4jzs57(?:\/|$)/.test(path)) ||
      (['discord.com', 'www.discord.com'].includes(host) &&
        /^\/invite\/cx5n4jzs57(?:\/|$)/.test(path))) ||
    (['linkedin.com', 'www.linkedin.com'].includes(host) &&
      /^\/company\/twenty(?:\/|$)/.test(path)) ||
    (['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(host) &&
      /^\/twentycrm(?:\/|$)/.test(path)) ||
    (['cal.com', 'www.cal.com'].includes(host) &&
      /^\/forms\/f7841033-0a20-4958-8c92-4e34ec128a81(?:\/|$)/.test(path))
  ) {
    return undefined;
  }

  return base;
};

const externalUrl = (value?: string): string | undefined => {
  const base = getShellUrl(value);
  return base?.startsWith('https://') ? base : undefined;
};

const providerPath = (value: string | undefined, hosts: string[]) => {
  const base = externalUrl(value);
  if (!base) return undefined;

  const url = new URL(base);
  if (url.port || !hosts.includes(url.hostname)) return undefined;

  return decodeURIComponent(url.pathname).replace(/\/+$/, '');
};

export const getWebsiteShellConfig = (): WebsiteShellConfig => {
  const app = getShellUrl(
    process.env.CRM_APP_BASE_URL ?? process.env.TWENTY_APP_BASE_URL,
  );

  const githubPath = providerPath(process.env.CRM_WEBSITE_GITHUB_URL, [
    'github.com',
    'www.github.com',
  ]);
  const github =
    githubPath &&
    /^\/[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(githubPath) &&
    !/\.git$/i.test(githubPath)
      ? 'https://github.com' + githubPath
      : undefined;

  const discordPath =
    providerPath(process.env.CRM_WEBSITE_DISCORD_URL, ['discord.gg']) ??
    providerPath(process.env.CRM_WEBSITE_DISCORD_URL, [
      'discord.com',
      'www.discord.com',
    ])?.match(/^\/invite(\/[a-z0-9-]+)$/i)?.[1];
  const discord =
    discordPath && /^\/[a-z0-9-]+$/i.test(discordPath)
      ? 'https://discord.gg' + discordPath
      : undefined;

  const linkedinPath = providerPath(process.env.CRM_WEBSITE_LINKEDIN_URL, [
    'linkedin.com',
    'www.linkedin.com',
  ]);
  const linkedin =
    linkedinPath && /^\/(?:company|in)\/[a-z0-9_-]+$/i.test(linkedinPath)
      ? 'https://www.linkedin.com' + linkedinPath
      : undefined;

  const xPath = providerPath(process.env.CRM_WEBSITE_X_URL, [
    'x.com',
    'www.x.com',
    'twitter.com',
    'www.twitter.com',
  ]);
  const x =
    xPath && /^\/[a-z0-9_]+$/i.test(xPath)
      ? 'https://x.com' + xPath
      : undefined;

  const calPath = providerPath(process.env.CRM_WEBSITE_CAL_FORM_URL, [
    'cal.com',
    'www.cal.com',
  ]);
  const calLink =
    calPath &&
    /^\/forms\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(calPath)
      ? calPath.slice(1)
      : undefined;

  return {
    appWelcome: app ? app + '/welcome' : undefined,
    docsUserGuide: externalUrl(process.env.CRM_WEBSITE_USER_GUIDE_URL),
    docsDevelopers: externalUrl(process.env.CRM_WEBSITE_DEVELOPERS_URL),
    docsGettingStarted: externalUrl(process.env.CRM_WEBSITE_GETTING_STARTED_URL),
    github,
    discord,
    linkedin,
    x,
    trustCenter: externalUrl(process.env.CRM_WEBSITE_TRUST_CENTER_URL),
    calLink,
  };
};
