import { msg } from '@lingui/core/macro';
import { type Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AppDetail, fetchMarketplaceAppDetailBySlug } from '@/apps-marketplace';
import {
  buildMarketplaceMetadata,
  getMarketplaceSiteUrl,
} from '@/apps-marketplace/build-marketplace-metadata';
import { getRouteI18n } from '@/platform/i18n/get-route-i18n';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { resolveLocaleParam } from '@/platform/i18n/resolve-locale-param';
import { buildBreadcrumbListJsonLd, JsonLd } from '@/platform/seo';
import { Menu } from '@/sections/menu';

type AppParams = { locale: string; slug: string };

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<AppParams>;
}): Promise<Metadata> {
  await getRouteI18n(params);
  const i18n = getServerI18n();
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocaleParam(rawLocale);
  const app = await fetchMarketplaceAppDetailBySlug(slug);

  return buildMarketplaceMetadata({
    title: app?.name ?? i18n._(msg`Apps`),
    description: app?.tagline,
    path: `/apps/${encodeURIComponent(slug)}`,
    locale,
    indexed: app !== null,
  });
}

export default async function AppDetailPage({
  params,
}: {
  params: Promise<AppParams>;
}) {
  await getRouteI18n(params);
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocaleParam(rawLocale);
  const siteUrl = getMarketplaceSiteUrl();
  const app = await fetchMarketplaceAppDetailBySlug(slug);

  if (app === null) {
    notFound();
  }

  return (
    <>
      {siteUrl !== undefined && (
        <JsonLd
          data={buildBreadcrumbListJsonLd(
            [
              { name: 'Home', path: '/' },
              { name: 'Apps', path: '/apps' },
              { name: app.name, path: `/apps/${encodeURIComponent(slug)}` },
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
        <AppDetail app={app} />
      </main>
    </>
  );
}
