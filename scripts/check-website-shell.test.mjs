import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, test } from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const website = join(root, 'packages/twenty-website');
const shared = join(root, 'packages/twenty-shared/src/utils');
const originalEnv = process.env;
const originalFetch = globalThis.fetch;
const data = new Map();
const reads = [];
const writes = [];
const hits = [];
const bucket = {
  async get(key) {
    reads.push(key);
    return data.has(key) ? { text: async () => data.get(key) } : null;
  },
  async put(key, value) {
    writes.push(key);
    data.set(key, value);
  },
};
globalThis.__shellTestBucket = bucket;

const source = (code) => 'data:text/javascript,' + encodeURIComponent(code);
const stubs = {
  'server-only': source('export {}'),
  '@lingui/core': source('export {}'),
  'twenty-shared/utils': source([
    'export { getMarketplaceDisplayHttpUrl } from ' + JSON.stringify(pathToFileURL(join(shared, 'getMarketplaceDisplayLinks.ts')).href),
    'export { isBlockedOutboundHost } from ' + JSON.stringify(pathToFileURL(join(shared, 'isBlockedOutboundHost.ts')).href),
    'export const isDefined = (x) => x !== undefined && x !== null',
  ].join(';')),
  '@opennextjs/cloudflare': source('export const getCloudflareContext = async () => ({ env: { NEXT_INC_CACHE_R2_BUCKET: globalThis.__shellTestBucket } })'),
  '@lingui/core/macro': source('export const msg = (strings, ...args) => ({ message: String.raw({raw: strings}, ...args) })'),
  '@tabler/icons-react': source('export const IconApps = 1, IconBook = 2, IconBrandLinkedin = 3, IconBrandX = 4, IconBulb = 5, IconCode = 6, IconTag = 7, IconUsers = 8'),
  '@/icons': source('export const DiscordMark = 9, GitHubMark = 10'),
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (stubs[specifier]) return { url: stubs[specifier], shortCircuit: true };
    if (specifier.startsWith('@/')) {
      return nextResolve(pathToFileURL(join(website, 'src', specifier.slice(2) + '.ts')).href, context);
    }
    if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  },
});
const load = (path) => import(pathToFileURL(join(website, 'src', path)).href);
const { getWebsiteShellConfig } = await load('platform/website-shell-config.ts');
const { getCommunityStats } = await load('platform/community/get-community-stats.ts');
const { getMenu } = await load('sections/menu/data/menu.ts');
const { getFooter } = await load('sections/footer/footer.data.ts');

const set = (env = {}) => Object.assign(process.env, env);
const gh = 'CRM_WEBSITE_GITHUB_URL';
const dc = 'CRM_WEBSITE_DISCORD_URL';
const cal = 'CRM_WEBSITE_CAL_FORM_URL';
const owner = { [gh]: 'https://github.com/Example/CRM', [dc]: 'https://discord.com/invite/Example-1' };
const noStats = { githubStars: null, discordMembers: null };
const respond = (values) => {
  globalThis.fetch = async (url, options) => {
    hits.push({ url, options });
    const result = url.includes('api.github.com') ? values.github : values.discord;
    if (result instanceof Error) throw result;
    return new Response(JSON.stringify(result ?? {}), { status: result ? 200 : 503 });
  };
};
const activeKey = 'community-stats/v2/example%2Fcrm/Example-1.json';

beforeEach(() => {
  process.env = { ...originalEnv };
  for (const key of Object.keys(process.env)) {
    if (/^CRM_WEBSITE_|^CRM_APP_BASE_URL$|^TWENTY_APP_BASE_URL$|^CRM_GITHUB_STATS_TOKEN$|^GITHUB_STATS_TOKEN$/.test(key)) delete process.env[key];
  }
  data.clear(); reads.length = 0; writes.length = 0; hits.length = 0;
  globalThis.fetch = async () => { throw new Error('unexpected HTTP request'); };
});
afterEach(() => { process.env = originalEnv; globalThis.fetch = originalFetch; });

test('unset destinations hide external menu/footer actions and omit historical legal links', () => {
  const config = getWebsiteShellConfig();
  assert.ok(Object.values(config).every((value) => value === undefined));
  const menu = getMenu(config);
  const footer = getFooter(config);
  assert.equal(menu.appUrl, undefined);
  assert.deepEqual(menu.socialLinks, []);
  assert.deepEqual(footer.socialLinks, []);
  assert.ok(menu.navItems.flatMap((item) => item.children ?? []).every((child) => !child.external));
  const links = footer.navGroups.flatMap((group) => group.links);
  assert.ok(!links.some(({ href }) => ['/privacy-policy', '/terms'].includes(href)));
  assert.ok(links.every((link) => !link.external));
  assert.deepEqual(footer.navGroups.find((group) => group.id === 'footer-connect').ctas, []);
});

test('explicit deployment prefix and provider canonicalization are shared by menu and footer', () => {
  set({
    ...owner, CRM_APP_BASE_URL: 'https://crm.example.test/prefix/',
    CRM_WEBSITE_USER_GUIDE_URL: 'https://docs.example.test/guide/',
    CRM_WEBSITE_DEVELOPERS_URL: 'https://docs.example.test/dev',
    CRM_WEBSITE_GETTING_STARTED_URL: 'https://docs.example.test/start',
    CRM_WEBSITE_LINKEDIN_URL: 'https://linkedin.com/company/example',
    CRM_WEBSITE_X_URL: 'https://twitter.com/example',
    CRM_WEBSITE_TRUST_CENTER_URL: 'https://trust.example.test',
    [cal]: 'https://cal.com/forms/11111111-2222-3333-4444-555555555555',
    CRM_GITHUB_STATS_TOKEN: 'private-test-token',
  });
  const config = getWebsiteShellConfig();
  assert.equal(config.appWelcome, 'https://crm.example.test/prefix/welcome');
  assert.equal(config.discord, 'https://discord.gg/Example-1');
  assert.equal(config.x, 'https://x.com/example');
  assert.equal(config.calLink, 'forms/11111111-2222-3333-4444-555555555555');
  assert.ok(!JSON.stringify(config).includes('private-test-token'));
  const menu = getMenu(config), footer = getFooter(config);
  assert.deepEqual(menu.socialLinks.map((link) => link.href), footer.socialLinks.map((link) => link.href));
  assert.equal(menu.socialLinks.length, 4);
  assert.ok(menu.navItems.flatMap((item) => item.children ?? []).some((child) => child.href === config.docsUserGuide));
  assert.deepEqual(footer.navGroups.find((group) => group.id === 'footer-connect').ctas.map((cta) => cta.kind), ['contact-modal', 'link']);
  const links = footer.navGroups.flatMap((group) => group.links);
  assert.ok(links.some((link) => link.external && link.href === 'https://trust.example.test'));
  assert.ok(!links.some(({ href }) => ['/privacy-policy', '/terms'].includes(href)));
});

test('known upstream domains and provider accounts are rejected even if configured explicitly', () => {
  set({
    CRM_APP_BASE_URL: 'https://app.twenty.com',
    CRM_WEBSITE_USER_GUIDE_URL: 'https://docs.twenty.com',
    CRM_WEBSITE_DEVELOPERS_URL: 'https://github.com/TwentyHQ/twenty',
    CRM_WEBSITE_GETTING_STARTED_URL: 'https://discord.gg/cx5n4Jzs57',
    [gh]: 'https://github.com/twentyhq/twenty',
    [dc]: 'https://discord.com/invite/CX5N4JZS57',
    CRM_WEBSITE_LINKEDIN_URL: 'https://www.linkedin.com/company/twenty/',
    CRM_WEBSITE_X_URL: 'https://twitter.com/TwentyCRM',
    CRM_WEBSITE_TRUST_CENTER_URL: 'https://trust.twenty.com',
    [cal]: 'https://cal.com/forms/f7841033-0a20-4958-8c92-4e34ec128a81',
  });
  assert.ok(Object.values(getWebsiteShellConfig()).every((value) => value === undefined));
});

test('invalid new app configuration never falls back; legacy independent base works only if absent', () => {
  set({ TWENTY_APP_BASE_URL: 'http://localhost:3000/base' });
  assert.equal(getWebsiteShellConfig().appWelcome, 'http://localhost:3000/base/welcome');
  for (const invalid of ['', 'https://app.twenty.com', 'https://user@crm.example.test']) {
    set({ CRM_APP_BASE_URL: invalid });
    assert.equal(getWebsiteShellConfig().appWelcome, undefined);
  }
});

test('provider URLs reject deceptive hosts, credentials, nonstandard ports, queries and malformed paths', () => {
  for (const invalid of [
    'https://github.com.evil.test/example/crm', 'https://github.com@evil.test/example/crm',
    'https://github.com:8443/example/crm', 'http://github.com/example/crm',
    'https://github.com/example/crm?token=oops', 'https://github.com/example/%2fcrm',
    'https://github.com/example/crm/issues', 'https://github.com/example/crm.git',
  ]) {
    set({ [gh]: invalid });
    assert.equal(getWebsiteShellConfig().github, undefined, invalid);
  }
  for (const invalid of ['https://cal.com/example/meeting', 'https://cal.com/forms/not-a-uuid', 'https://cal.com:8443/forms/11111111-2222-3333-4444-555555555555']) {
    set({ [cal]: invalid });
    assert.equal(getWebsiteShellConfig().calLink, undefined, invalid);
  }
});

test('no configured accounts results in no network or cache access, even with legacy token and cache', async () => {
  set({ GITHUB_STATS_TOKEN: 'legacy-token' });
  data.set('community-stats/latest.json', JSON.stringify({ githubStars: 999, discordMembers: 999 }));
  respond({ github: { stargazers_count: 12 }, discord: { approximate_member_count: 15 } });
  assert.deepEqual(await getCommunityStats(), noStats);
  assert.deepEqual(hits, []);
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
});

test('configured accounts use fixed provider endpoints, scoped token and non-following redirects', async () => {
  set({ ...owner, CRM_GITHUB_STATS_TOKEN: 'new-token', GITHUB_STATS_TOKEN: 'legacy-token' });
  respond({ github: { stargazers_count: 12 }, discord: { approximate_member_count: 15 } });
  assert.deepEqual(await getCommunityStats(), { githubStars: 12, discordMembers: 15 });
  assert.deepEqual(hits.map((request) => request.url), ['https://api.github.com/repos/Example/CRM', 'https://discord.com/api/v9/invites/Example-1?with_counts=true']);
  assert.ok(hits.every((request) => request.options.redirect === 'error'));
  assert.equal(hits[0].options.headers.Authorization, 'Bearer new-token');
  assert.equal(hits[1].options.headers, undefined);
  assert.deepEqual(writes, [activeKey]);
});

test('legacy credential is not sent and only configured provider is fetched', async () => {
  set({ [gh]: owner[gh], GITHUB_STATS_TOKEN: 'legacy-token' });
  respond({ github: { stargazers_count: 0 } });
  assert.deepEqual(await getCommunityStats(), { githubStars: 0, discordMembers: null });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].options.headers.Authorization, undefined);
});

test('only matching configured cache is used during failures', async () => {
  set(owner);
  data.set('community-stats/latest.json', JSON.stringify({ githubStars: 9000, discordMembers: 9000 }));
  data.set(activeKey, JSON.stringify({ githubStars: 12, discordMembers: 15 }));
  respond({ github: new Error('redirect rejected'), discord: { approximate_member_count: 16 } });
  assert.deepEqual(await getCommunityStats(), { githubStars: 12, discordMembers: 16 });
  assert.ok(reads.every((key) => key === activeKey));
  assert.deepEqual(writes, [activeKey]);
  set({ [gh]: 'https://github.com/another/crm' });
  respond({ github: new Error('unavailable'), discord: new Error('unavailable') });
  assert.deepEqual(await getCommunityStats(), noStats);
  assert.ok(reads.includes('community-stats/v2/another%2Fcrm/Example-1.json'));
  assert.ok(!reads.includes('community-stats/latest.json'));
});

test('disabled provider never exposes cached data even if scoped entry is malformed', async () => {
  set({ [dc]: owner[dc] });
  data.set('community-stats/v2//Example-1.json', JSON.stringify({ githubStars: 9000, discordMembers: 15 }));
  respond({ discord: new Error('unavailable') });
  assert.deepEqual(await getCommunityStats(), { githubStars: null, discordMembers: 15 });
  assert.equal(hits.length, 1);
});

test('approved local mark is identical, legal copyright remains and client contact embed is gated', () => {
  const read = (path) => readFileSync(join(website, path), 'utf8');
  assert.equal(read('public/crm.svg'), readFileSync(join(root, 'packages/twenty-front/public/crm.svg'), 'utf8'));
  assert.match(read('src/sections/footer/FooterBottom.tsx'), /© \$\{year\} – Twenty/);
  for (const path of ['src/sections/menu/Menu.tsx', 'src/sections/footer/Footer.tsx']) {
    assert.match(read(path), /<CrmLogo/);
    assert.doesNotMatch(read(path), /TwentyLogo|SITE_URLS/);
  }
  assert.match(read('src/contact-cal/ContactCalModalRoot.tsx'), /isOpen && calLink !== undefined/);
  assert.match(read('src/contact-cal/ContactCalModal.tsx'), /<CalFormEmbed calLink=\{calLink\}/);
  assert.match(read('src/contact-cal/TalkToUsButton.tsx'), /if \(!isAvailable\) return null/);
});
