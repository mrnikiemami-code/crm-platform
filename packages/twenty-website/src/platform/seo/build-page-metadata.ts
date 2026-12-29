import { type MessageDescriptor } from '@lingui/core';
import { type Metadata } from 'next';
import {
  DOCUMENTATION_DEFAULT_LANGUAGE,
  type DocumentationSupportedLanguage,
} from 'twenty-shared/constants';

import { createI18nInstance } from '@/platform/i18n/create-i18n-instance';
import { WEBSITE_LOCALE_LIST } from '@/platform/i18n/website-locale-list';

import { getSiteUrl } from './get-site-url';

type MetadataText = MessageDescriptor | string;

export type BuildPageMetadataInput = {
  description: MetadataText;
  indexed?: boolean;
  locale: DocumentationSupportedLanguage;
  locales?: readonly DocumentationSupportedLanguage[];
  // Historical route images are not used as current CRM branding.
  ogImagePath?: string;
  path: string;
  title: MetadataText;
};

const localizePath = (
  locale: DocumentationSupportedLanguage,
  path: string,
): string => {
  if (locale === DOCUMENTATION_DEFAULT_LANGUAGE) return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
};

const buildLanguageAlternates = (
  siteUrl: string,
  path: string,
  locales: readonly DocumentationSupportedLanguage[],
): Record<string, string> => {
  const languages: Record<string, string> = {};
  for (const locale of locales) {
    languages[locale] = siteUrl + localizePath(locale, path);
  }
  languages['x-default'] =
    siteUrl + localizePath(DOCUMENTATION_DEFAULT_LANGUAGE, path);
  return languages;
};

export function buildPageMetadata({
  description,
  indexed = true,
  locale,
  locales = WEBSITE_LOCALE_LIST,
  path,
  title,
}: BuildPageMetadataInput): Metadata {
  const siteUrl = getSiteUrl();
  const canonical =
    siteUrl === undefined ? undefined : siteUrl + localizePath(locale, path);
  const i18n = createI18nInstance(locale);
  const resolvedTitle = typeof title === 'string' ? title : i18n._(title);
  const resolvedDescription =
    typeof description === 'string' ? description : i18n._(description);

  return {
    title: { absolute: resolvedTitle },
    description: resolvedDescription,
    robots: { index: indexed && siteUrl !== undefined, follow: true },
    ...(siteUrl === undefined
      ? {}
      : {
          metadataBase: new URL(siteUrl),
          alternates: {
            canonical,
            languages: buildLanguageAlternates(siteUrl, path, locales),
          },
        }),
    openGraph: {
      title: resolvedTitle,
      description: resolvedDescription,
      ...(canonical === undefined || siteUrl === undefined
        ? {}
        : {
            url: canonical,
            images: [{ url: siteUrl + '/images/og/crm-default.png', width: 1200, height: 630 }],
          }),
      locale,
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title: resolvedTitle,
      description: resolvedDescription,
    },
  };
}
