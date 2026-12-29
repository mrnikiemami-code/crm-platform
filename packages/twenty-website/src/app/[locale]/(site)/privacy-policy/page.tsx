import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

import { getCommunityStats } from '@/platform/community';
import {
  getRouteI18n,
  type LocaleRouteParams,
} from '@/platform/i18n/get-route-i18n';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { resolveLocaleParam } from '@/platform/i18n/resolve-locale-param';
import {
  buildBreadcrumbListJsonLd,
  buildRouteMetadata,
  JsonLd,
} from '@/platform/seo';
import { LegalDocument, PrivacyPolicyDocument } from '@/sections/legal';
import { Menu } from '@/sections/menu';

export const generateMetadata = buildRouteMetadata('privacyPolicy');

export default async function PrivacyPolicyPage({
  params,
}: {
  params: Promise<LocaleRouteParams>;
}) {
  const [, communityStats] = await Promise.all([
    getRouteI18n(params),
    getCommunityStats(),
  ]);
  const i18n = getServerI18n();
  const locale = resolveLocaleParam((await params).locale);

  return (
    <>
      <JsonLd
        data={buildBreadcrumbListJsonLd(
          [
            { name: 'Home', path: '/' },
            { name: 'Privacy Policy', path: '/privacy-policy' },
          ],
          locale,
        )}
      />
      <Menu communityStats={communityStats} />
      <main>
        <LegalDocument title={i18n._(withSourceMessage(msg`Original Privacy Policy — reference`, `Original Privacy Policy — reference`))}>
          <p role="note">{i18n._(withSourceMessage(msg`Historical upstream document. The original parties and terms are preserved; confirm the applicable agreement with your CRM operator.`, `Historical upstream document. The original parties and terms are preserved; confirm the applicable agreement with your CRM operator.`))}</p>
          <PrivacyPolicyDocument />
        </LegalDocument>
      </main>
    </>
  );
}
