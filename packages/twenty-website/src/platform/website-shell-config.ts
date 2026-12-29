import 'server-only';

import {
  getPublicWebsiteDestination,
  getPublicWebsiteHttpsDestination,
} from './public-website-destination';

export type WebsiteShellConfig = {
  appWelcome?: string;
  docsUserGuide?: string;
  docsDevelopers?: string;
  docsGettingStarted?: string;
  docsSelfHost?: string;
  docsSelfHostLicense?: string;
  github?: string;
  discord?: string;
  linkedin?: string;
  x?: string;
  trustCenter?: string;
  calLink?: string;
};

const providerPath = (value: string | undefined, hosts: string[]) => {
  const base = getPublicWebsiteHttpsDestination(value);
  if (!base) return undefined;

  const url = new URL(base);
  if (url.port || !hosts.includes(url.hostname)) return undefined;

  return decodeURIComponent(url.pathname).replace(/\/+$/, '');
};

export const getWebsiteShellConfig = (): WebsiteShellConfig => {
  const app = getPublicWebsiteDestination(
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
    docsUserGuide: getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_USER_GUIDE_URL),
    docsDevelopers: getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_DEVELOPERS_URL),
    docsGettingStarted: getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_GETTING_STARTED_URL),
    docsSelfHost: getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_SELF_HOST_URL),
    docsSelfHostLicense: getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_SELF_HOST_LICENSE_URL),
    github,
    discord,
    linkedin,
    x,
    trustCenter: getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_TRUST_CENTER_URL),
    calLink,
  };
};
