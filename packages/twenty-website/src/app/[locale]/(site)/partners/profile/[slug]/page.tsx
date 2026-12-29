import { msg } from '@lingui/core/macro';

import { withSourceMessage } from '@/platform/i18n/with-source-message';
import { type Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ClientBriefModalRoot, GetMatchedButton } from '@/client-brief';
import { getCommunityStats } from '@/platform/community';
import { getRouteI18n } from '@/platform/i18n/get-route-i18n';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { resolveLocaleParam } from '@/platform/i18n/resolve-locale-param';
import { getMarketplacePartnerBySlug } from '@/partners-marketplace/marketplace-partners-source';
import { PartnerProfile } from '@/partners-marketplace/PartnerProfile';
import { richTextExcerpt } from '@/partners-marketplace/rich-text-excerpt';
import { buildBreadcrumbListJsonLd, JsonLd } from '@/platform/seo';
import { Menu } from '@/sections/menu';

type PartnerProfileParams = { locale: string; slug: string };

export const dynamic = 'force-dynamic';

export const dynamicParams = true;

export async function generateMetadata({
  params,
}: {
  params: Promise<PartnerProfileParams>;
}): Promise<Metadata> {
  await getRouteI18n(params);
  const i18n = getServerI18n();
  const { slug } = await params;
  const partner = await getMarketplacePartnerBySlug(slug);
  if (!partner) {
    return { title: i18n._(withSourceMessage(msg`Partner not found`, "Partner not found")) };
  }
  return {
    title: `${partner.name} — Partner Profile`,
    description: richTextExcerpt(partner.description, 160),
  };
}

export default async function PartnerProfilePage({
  params,
}: {
  params: Promise<PartnerProfileParams>;
}) {
  const [, communityStats] = await Promise.all([
    getRouteI18n(params),
    getCommunityStats(),
  ]);
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocaleParam(rawLocale);
  const partner = await getMarketplacePartnerBySlug(slug);
  if (!partner) {
    notFound();
  }

  return (
    <>
      <JsonLd
        data={buildBreadcrumbListJsonLd(
          [
            { name: 'Home', path: '/' },
            { name: 'Partners', path: '/partners' },
            { name: partner.name, path: `/partners/profile/${partner.slug}` },
          ],
          locale,
        )}
      />
      <Menu communityStats={communityStats} scheme="muted" />
      <ClientBriefModalRoot>
        <main aria-labelledby="partner-name">
          <PartnerProfile
            cta={
              <GetMatchedButton
                label={msg`Submit a brief`}
                partnerSlug={partner.slug}
                variant="outlined"
              />
            }
            partner={partner}
          />
        </main>
      </ClientBriefModalRoot>
    </>
  );
}
