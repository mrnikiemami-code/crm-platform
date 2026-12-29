// Node 24: actual URL, metadata, sitemap, routing and pricing resolvers;
// framework modules are intentionally replaced by small local fixtures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';

const root = new URL('../', import.meta.url);
const website = 'packages/twenty-website/';
const src = website + 'src/';
const file = (path) => new URL(path, root).href;
const stub = (code) => 'data:text/javascript,' + encodeURIComponent(code);
const shared = 'packages/twenty-shared/src/utils/';
const originalEnv = process.env;
const stubs = {
  'server-only': stub('export {}'),
  'next': stub('export {}'),
  '@lingui/core': stub('export {}'),
  '@lingui/core/macro': stub('export const msg = (strings, ...args) => ({ message: String.raw({raw: strings}, ...args) })'),
  'twenty-shared/utils': stub([
    'export * from ' + JSON.stringify(file(shared + 'getMarketplaceDisplayLinks.ts')),
    'export * from ' + JSON.stringify(file(shared + 'isBlockedOutboundHost.ts')),
  ].join(';')),
  'twenty-shared/constants': stub("export const DOCUMENTATION_DEFAULT_LANGUAGE = 'en'; export const DOCUMENTATION_SUPPORTED_LANGUAGES = ['en','fr','es']"),
  '@/platform/i18n/create-i18n-instance': stub('export const createI18nInstance = () => ({ _: (value) => value.message })'),
  '@/pricing-state': stub('export {}'),
};
registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) return next(stubs[specifier], context);
    if (specifier.startsWith('@/')) return next(file(src + specifier.slice(2) + '.ts'), context);
    if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const load = (path) => import(file(src + path));
const { withSourceMessage } = await load('platform/i18n/with-source-message.ts');
const { getSiteUrl } = await load('platform/seo/get-site-url.ts');
const { buildPageMetadata } = await load('platform/seo/build-page-metadata.ts');
const { buildMarketplaceMetadata, getMarketplaceSiteUrl } = await load('apps-marketplace/build-marketplace-metadata.ts');
const { buildBreadcrumbListJsonLd } = await load('platform/seo/build-breadcrumb-list-json-ld.ts');
const { buildFaqPageJsonLd } = await load('platform/seo/build-faq-page-json-ld.ts');
const { getWebsiteShellConfig } = await load('platform/website-shell-config.ts');
const { buildWebsiteExternalRedirects } = await load('platform/routing/website-external-redirects.ts');
const { STATIC_WEBSITE_ROUTES } = await load('platform/routing/static-website-routes.ts');
const { PLANS_DATA, resolvePlanCtaHref } = await load('sections/pricing-plans/plans-data.ts');
const { default: robots } = await load('app/robots.ts');
const { default: sitemap } = await load('app/sitemap.ts');
const site = 'NEXT_PUBLIC_WEBSITE_URL';
const docs = 'CRM_WEBSITE_DOCS_BASE_URL';
const www = 'CRM_WEBSITE_REDIRECT_WWW';
const origin = 'https://crm.example.test';
const metadata = (overrides = {}) => buildPageMetadata({
  title: { message: 'Product' }, description: { message: 'Features' },
  locale: 'fr', path: '/product', ogImagePath: '/images/og/default.png', ...overrides,
});
const read = (path) => readFileSync(new URL(website + path, root), 'utf8');

beforeEach(() => {
  process.env = { ...originalEnv };
  for (const key of Object.keys(process.env)) {
    if (/^CRM_WEBSITE_|^NEXT_PUBLIC_WEBSITE_URL$|^CRM_APP_BASE_URL$|^TWENTY_APP_BASE_URL$/.test(key)) delete process.env[key];
  }
});
afterEach(() => { process.env = originalEnv; });

test('missing origin: no canonical, sitemap, breadcrumb, OG URL or legacy Twitter account', async () => {
  assert.equal(getSiteUrl(), undefined);
  assert.equal(getMarketplaceSiteUrl(), undefined);
  const result = metadata();
  assert.equal(result.robots.index, false);
  assert.equal(result.metadataBase, undefined);
  assert.equal(result.alternates, undefined);
  assert.equal(result.openGraph.url, undefined);
  assert.equal(result.openGraph.images, undefined);
  assert.equal(result.twitter.site, undefined);
  assert.equal(result.twitter.creator, undefined);
  assert.equal(buildMarketplaceMetadata({ title: 'Apps', path: '/apps', locale: 'en' }).robots.index, false);
  assert.deepEqual(robots(), { rules: { userAgent: '*', disallow: '/' } });
  assert.deepEqual(await sitemap(), []);
  assert.equal(buildBreadcrumbListJsonLd([{ name: 'Home', path: '/' }], 'en'), null);
});

test('configured origin: localized canonical and language links, no unreviewed OG art', () => {
  process.env[site] = origin + '/';
  assert.equal(getSiteUrl(), origin);
  assert.equal(getMarketplaceSiteUrl(), origin);
  const result = metadata();
  assert.equal(result.robots.index, true);
  assert.equal(result.metadataBase.origin, origin);
  assert.equal(result.alternates.canonical, origin + '/fr/product');
  assert.deepEqual(result.alternates.languages, { en: origin + '/product', fr: origin + '/fr/product', es: origin + '/es/product', 'x-default': origin + '/product' });
  assert.equal(result.openGraph.url, origin + '/fr/product');
  assert.deepEqual(result.openGraph.images, [{ url: origin + '/images/og/crm-default.png', width: 1200, height: 630 }]);
  assert.equal(result.twitter.images, undefined);
  assert.equal(result.twitter.card, 'summary');
  assert.equal(metadata({ indexed: false }).robots.index, false);
});

test('no fallback on prohibited, credential-bearing, ambiguous or non-origin values', async () => {
  for (const invalid of ['', 'https://twenty.com', 'https://www.twenty-main.com', 'https://preview.twentyhq.workers.dev', 'https://user:secret@crm.example.test', origin + '/prefix', origin + '?q=secret', origin + '#frag', '//crm.example.test']) {
    process.env[site] = invalid;
    assert.equal(getSiteUrl(), undefined, invalid);
    assert.equal(metadata().robots.index, false, invalid);
    assert.deepEqual(await sitemap(), [], invalid);
    assert.equal(robots().sitemap, undefined, invalid);
  }
});

test('sitemap and robots use only configured origin and preserve route indexing policy', async () => {
  process.env[site] = origin;
  const entries = await sitemap();
  assert.ok(entries.length > 0);
  assert.ok(entries.every((entry) => new URL(entry.url).origin === origin));
  assert.ok(entries.some((entry) => entry.url === origin + '/fr/product'));
  assert.ok(!entries.some((entry) => entry.url === origin + '/privacy-policy'));
  assert.ok(!entries.some((entry) => entry.url.includes('/organization/activate')));
  assert.ok(entries.every((entry) => Object.values(entry.alternates.languages).every((url) => new URL(url).origin === origin)));
  assert.equal(robots().sitemap, origin + '/sitemap.xml');
  process.env[site] = 'https://new.example.test';
  assert.ok((await sitemap()).every((entry) => entry.url.startsWith('https://new.example.test')));
});

test('breadcrumb is emitted only for configured origin and never alternate caller URL', () => {
  process.env[site] = origin;
  const items = [{ name: 'Home', path: '/' }, { name: 'Product', path: '/product' }];
  const result = buildBreadcrumbListJsonLd(items, 'fr');
  assert.equal(result.itemListElement[1].item, origin + '/fr/product');
  assert.equal(buildBreadcrumbListJsonLd(items, 'fr', 'https://twenty.com'), null);
  assert.equal(buildFaqPageJsonLd({}, []), null);
});

test('default and invalid legacy external redirects are absent', () => {
  assert.deepEqual(buildWebsiteExternalRedirects(), []);
  process.env[site] = 'https://twenty.com';
  process.env[www] = 'true';
  process.env[docs] = 'https://docs.twenty.com';
  assert.deepEqual(buildWebsiteExternalRedirects(), []);
});

test('www alias requires opt-in and matches exact configured hostname', () => {
  process.env[site] = origin;
  assert.deepEqual(buildWebsiteExternalRedirects(), []);
  process.env[www] = 'true';
  const rules = buildWebsiteExternalRedirects();
  assert.equal(rules.length, 2);
  assert.deepEqual(rules.map((rule) => rule.source), ['/', '/:path*']);
  assert.equal(rules[0].destination, origin + '/');
  assert.equal(rules[1].destination, origin + '/:path*');
  const host = new RegExp('^' + rules[0].has[0].value + '$');
  assert.ok(host.test('www.crm.example.test'));
  assert.ok(!host.test('wwwXcrmXexampleXtest'));
  assert.ok(!host.test('www.crm.example.test.evil'));
  process.env[site] = 'https://www.crm.example.test';
  assert.deepEqual(buildWebsiteExternalRedirects(), []);
});

test('docs mapping preserves prefix; rejects same-origin loop and unsafe template path', () => {
  process.env[site] = origin;
  process.env[docs] = 'https://docs.example.test/manual/';
  const rules = buildWebsiteExternalRedirects();
  assert.equal(rules.length, 9);
  assert.equal(rules.find((rule) => rule.source === '/user-guide').destination, 'https://docs.example.test/manual/user-guide/introduction');
  assert.equal(rules.find((rule) => rule.source === '/developers/section/:folder/:slug*').destination, 'https://docs.example.test/manual/developers/:folder/:slug*');
  for (const invalid of [origin, origin + '/manual', 'http://docs.example.test', 'https://docs.example.test/:unknown', 'https://docs.example.test/a%2Fb']) {
    process.env[docs] = invalid;
    assert.deepEqual(buildWebsiteExternalRedirects(), [], invalid);
  }
});

test('source message fallback preserves neutral wording before catalog compilation', () => {
  assert.deepEqual(withSourceMessage({ id: 'new-key' }, 'CRM Features'), { id: 'new-key', message: 'CRM Features' });
});

test('all nonlegal static metadata no longer markets inherited upstream prices or certification', () => {
  for (const route of STATIC_WEBSITE_ROUTES) {
    if (['privacyPolicy','terms'].includes(route.id)) continue;
    assert.doesNotMatch(route.title.message + ' ' + route.description.message, /Twenty|certified|\$\d+/i);
  }
  assert.ok(!STATIC_WEBSITE_ROUTES.some((route) => ['privacyPolicy', 'terms'].includes(route.id)));
});

test('pricing links resolved explicitly; missing links never turn into contact actions', () => {
  const pro = PLANS_DATA.pro.cta, org = PLANS_DATA.organization.cta, ent = PLANS_DATA.enterprise.cta;
  let config = getWebsiteShellConfig();
  for (const cta of [pro.cloud, pro.selfHost, org.cloud, org.selfHost, ent.cloud]) assert.equal(resolvePlanCtaHref(cta, config), undefined);
  assert.equal(ent.cloud.destination, 'contact');
  assert.equal(pro.cloud.destination, 'appWelcome');
  process.env.CRM_APP_BASE_URL = 'https://app.example.test/instance';
  process.env.CRM_WEBSITE_SELF_HOST_URL = 'https://docs.example.test/self-host';
  process.env.CRM_WEBSITE_SELF_HOST_LICENSE_URL = 'https://docs.example.test/license';
  config = getWebsiteShellConfig();
  assert.equal(resolvePlanCtaHref(pro.cloud, config), 'https://app.example.test/instance/welcome');
  assert.equal(resolvePlanCtaHref(pro.selfHost, config), 'https://docs.example.test/self-host');
  assert.equal(resolvePlanCtaHref(org.selfHost, config), 'https://docs.example.test/license');
  process.env.CRM_WEBSITE_SELF_HOST_LICENSE_URL = 'https://docs.twenty.com/license';
  assert.equal(resolvePlanCtaHref(org.selfHost, getWebsiteShellConfig()), undefined);
});

test('page CTA guards, legal/local redirects, and FAQ schema gate in actual source', () => {
  for (const path of ['HomeHero','Faq','ProductSignoff','CustomersCatalogSignoff','CustomersCaseStudySignoff','WhyTwentySignoff']) {
    const directory = { HomeHero: 'home-hero', Faq: 'faq', ProductSignoff: 'product-signoff', CustomersCatalogSignoff: 'customers-catalog-signoff', CustomersCaseStudySignoff: 'case-study-detail', WhyTwentySignoff: 'why-twenty-signoff' }[path];
    const source = read('src/sections/' + directory + '/' + path + '.tsx');
    assert.match(source, /appWelcome !== undefined/);
    assert.doesNotMatch(source, /SITE_URLS|app\.twenty\.com/);
  }
  const config = read('next.config.mjs');
  assert.match(config, /buildWebsiteExternalRedirects\(\)/);
  assert.doesNotMatch(config, /https:\/\/(?:docs\.|www\.)?twenty(?:-main)?\.com/);
  assert.doesNotMatch(config, /source: '\/legal\/privacy'/);
  assert.match(config, /source: '\/enterprise\/activate'/);
  assert.match(read('src/sections/pricing-plans/PlanCard.tsx'), /cta\.destination === 'contact'/);
  assert.match(read('src/platform/seo/JsonLd.tsx'), /data === null \|\| getSiteUrl\(\) === undefined/);
});
