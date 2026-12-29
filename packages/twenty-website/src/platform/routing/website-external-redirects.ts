import { getPublicWebsiteHttpsDestination } from '../public-website-destination.ts';
import { getSiteUrl } from '../seo/get-site-url.ts';

type ExternalRedirect = {
  source: string;
  destination: string;
  permanent: true;
  has?: { type: 'host'; value: string }[];
};

export const buildWebsiteExternalRedirects = (): ExternalRedirect[] => {
  const rules: ExternalRedirect[] = [];
  const origin = getSiteUrl();

  // Only opt in to a www alias of the explicitly configured HTTPS origin.
  // Match literal host dots and keep the root case ahead of the wildcard.
  if (origin && process.env.CRM_WEBSITE_REDIRECT_WWW === 'true') {
    const url = new URL(origin);
    if (
      url.protocol === 'https:' &&
      !url.port &&
      !url.hostname.startsWith('www.') &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(url.hostname)
    ) {
      const has = [{ type: 'host' as const, value: 'www\\.' + url.hostname.replaceAll('.', '\\.') }];
      rules.push(
        { source: '/', has, destination: origin + '/', permanent: true },
        { source: '/:path*', has, destination: origin + '/:path*', permanent: true },
      );
    }
  }

  // Legacy documentation paths keep their mapping only when the owner has
  // configured a compatible docs installation. No destination means no rule.
  const docs = getPublicWebsiteHttpsDestination(process.env.CRM_WEBSITE_DOCS_BASE_URL);
  if (
    docs &&
    new URL(docs).origin !== origin &&
    /^\/[a-z0-9_./-]*$/i.test(new URL(docs).pathname)
  ) {
    for (const section of ['user-guide', 'developers', 'twenty-ui']) {
      rules.push(
        { source: '/' + section, destination: docs + '/' + section + '/introduction', permanent: true },
        { source: '/' + section + '/section/:folder/:slug*', destination: docs + '/' + section + '/:folder/:slug*', permanent: true },
        { source: '/' + section + '/:folder/:slug*', destination: docs + '/' + section + '/:folder/:slug*', permanent: true },
      );
    }
  }
  return rules;
};
