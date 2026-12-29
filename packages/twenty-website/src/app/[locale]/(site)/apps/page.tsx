import { msg } from '@lingui/core/macro';
import { type Metadata } from 'next';

import {
  AppsMarketplaceClient,
  AppsMarketplaceHeader,
  fetchMarketplaceApps,
} from '@/apps-marketplace';
import {
  buildMarketplaceMetadata,
  getMarketplaceSiteUrl,
} from '@/apps-marketplace/build-marketplace-metadata';
import {
  getRouteI18n,
  type LocaleRouteParams,
} from '@/platform/i18n/get-route-i18n';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { resolveLocaleParam } from '@/platform/i18n/resolve-locale-param';
import { buildBreadcrumbListJsonLd, JsonLd } from '@/platform/seo';
import { Menu } from '@/sections/menu';

export async function generateMetadata({
  params,
}: {
  params: Promise<LocaleRouteParams>;
}): Promise<Metadata> {
  await getRouteI18n(params);
  const i18n = getServerI18n();

  return buildMarketplaceMetadata({
    title: i18n._(msg`Marketplace`),
    path: '/apps',
    locale: resolveLocaleParam((await params).locale),
  });
}

export const dynamic = 'force-dynamic';

export default async function AppsMarketplacePage({
  params,
}: {
  params: Promise<LocaleRouteParams>;
}) {
  const [, apps] = await Promise.all([
    getRouteI18n(params),
    fetchMarketplaceApps(),
  ]);
  const locale = resolveLocaleParam((await params).locale);
  const siteUrl = getMarketplaceSiteUrl();

  return (
    <>
      {siteUrl !== undefined && (
        <JsonLd
          data={buildBreadcrumbListJsonLd(
            [
              { name: 'Home', path: '/' },
              { name: 'Apps', path: '/apps' },
            ],
            locale,
            siteUrl,
          )}
        />
      )}
      <Menu
        communityStats={{ githubStars: null, discordMembers: null }}
        scheme="light"
      />
      <main>
        <AppsMarketplaceHeader />
        <AppsMarketplaceClient apps={apps} />
      </main>
    </>
  );
}
