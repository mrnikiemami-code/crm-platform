import 'server-only';

import type { Metadata } from 'next';
import {
  DOCUMENTATION_DEFAULT_LANGUAGE,
  type DocumentationSupportedLanguage,
} from 'twenty-shared/constants';

import { WEBSITE_LOCALE_LIST } from '@/platform/i18n/website-locale-list';

import { getMarketplaceDeploymentBaseUrl } from './marketplace-deployment-url';

// Do not reuse the global website's branded default canonical/OG image/social
// identity. An absent canonical origin must never advertise the old website.
export const getMarketplaceSiteUrl = (): string | undefined => {
  const base = getMarketplaceDeploymentBaseUrl(
    process.env.NEXT_PUBLIC_WEBSITE_URL,
  );

  return base !== undefined && new URL(base).pathname === '/'
    ? base
    : undefined;
};

const localizePath = (
  path: string,
  locale: DocumentationSupportedLanguage,
) => (locale === DOCUMENTATION_DEFAULT_LANGUAGE ? path : `/${locale}${path}`);

export const buildMarketplaceMetadata = ({
  title,
  description,
  path,
  locale,
  indexed = true,
}: {
  title: string;
  description?: string;
  path: string;
  locale: DocumentationSupportedLanguage;
  indexed?: boolean;
}): Metadata => {
  const siteUrl = getMarketplaceSiteUrl();

  return {
    title: { absolute: title },
    description,
    robots: { index: indexed && siteUrl !== undefined, follow: true },
    ...(siteUrl !== undefined
      ? {
          metadataBase: new URL(siteUrl),
          alternates: {
            canonical: siteUrl + localizePath(path, locale),
            languages: {
              ...Object.fromEntries(
                WEBSITE_LOCALE_LIST.map((language) => [
                  language,
                  siteUrl + localizePath(path, language),
                ]),
              ),
              'x-default':
                siteUrl + localizePath(path, DOCUMENTATION_DEFAULT_LANGUAGE),
            },
          },
        }
      : {}),
    openGraph: {
      title,
      description,
      locale,
      type: 'website',
      ...(siteUrl === undefined
        ? {}
        : { url: siteUrl + localizePath(path, locale) }),
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
};
