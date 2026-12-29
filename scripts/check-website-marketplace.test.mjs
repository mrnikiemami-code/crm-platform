// Node 24, real website utilities + local fixtures, no project dependencies.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const file = (path) => new URL(path, root).href;
const website = 'packages/twenty-website/src/';
const market = website + 'apps-marketplace/';
const shared = 'packages/twenty-shared/src/utils/';
const host = file(shared + 'isBlockedOutboundHost.ts');
const display = file(shared + 'getMarketplaceDisplayLinks.ts');
const stub = (source) => 'data:text/javascript,' + encodeURIComponent(source);
const barrel = stub("export * from " + JSON.stringify(host) + "; export * from " + JSON.stringify(display) + ";");
const constants = stub("export const DOCUMENTATION_DEFAULT_LANGUAGE='en'; export const DOCUMENTATION_SUPPORTED_LANGUAGES=['en','fr'];");
const serverOnly = stub('export {};');
const locales = file(website + 'platform/i18n/website-locale-list.ts');
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return next(serverOnly, context);
    if (specifier === 'twenty-shared/utils') return next(barrel, context);
    if (specifier === 'twenty-shared/constants') return next(constants, context);
    if (specifier === './isBlockedOutboundHost') return next(host, context);
    if (specifier === '@/platform/i18n/website-locale-list') return next(locales, context);
    if (specifier === '@/platform/seo/get-site-url') return next(file(website + 'platform/seo/get-site-url.ts'), context);
    if (context.parentURL?.startsWith(file(website)) && specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      return next(new URL(specifier + '.ts', context.parentURL).href, context);
    }
    return next(specifier, context);
  },
});

const { getMarketplaceDeploymentBaseUrl } = await import(file(market + 'marketplace-deployment-url.ts'));
const { buildAppInstallUrl } = await import(file(market + 'build-app-install-url.ts'));
const { marketplaceGraphqlRequest } = await import(file(market + 'marketplace-api-fetch.ts'));
const { fetchMarketplaceApps } = await import(file(market + 'fetch-marketplace-apps.ts'));
const { fetchMarketplaceAppDetailBySlug } = await import(file(market + 'fetch-marketplace-app-detail.ts'));
const { buildMarketplaceMetadata, getMarketplaceSiteUrl } = await import(file(market + 'build-marketplace-metadata.ts'));
const { isBlockedOutboundHost } = await import(host);

const id = '20202020-1111-2222-3333-444444444444';
const keys = ['CRM_APP_BASE_URL', 'TWENTY_APP_BASE_URL', 'CRM_MARKETPLACE_API_URL', 'TWENTY_MARKETPLACE_API_URL', 'NEXT_PUBLIC_WEBSITE_URL'];
function setEnv(t, values) {
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  t.after(() => {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });
}
async function receiver(t, listener) {
  const server = createServer(listener);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port;
}
const forbidden = [
  'https://api.twenty.com', 'https://app.twenty.com.', 'https://twenty\u3002dev',
  'https://twenty-main.com', 'https://preview.twentyhq.workers.dev',
  'https://github.com/twentyhq/twenty',
  'https://user:secret@crm.example.invalid', 'https://@crm.example.invalid', '//crm.example.invalid',
  'file:///tmp/foo', 'https://crm.example.invalid/a?token=secret',
  'https://crm.example.invalid/#fragment', 'https://crm.example.invalid/a/../b',
  'https://crm.example.invalid/a/%2e%2e/b',
  'https://crm.example.invalid/a%2Fb', 'https://crm.example.invalid/a//b',
];
test('explicit deployment prefixes preserved, vendor, credentials and ambiguous URLs rejected', () => {
  assert.equal(getMarketplaceDeploymentBaseUrl('https://crm.example.invalid/instance/'), 'https://crm.example.invalid/instance');
  for (const url of forbidden) {
    // A single encoded separator inside a segment must not alter routing.
    assert.equal(getMarketplaceDeploymentBaseUrl(url), undefined, url);
  }
  assert.equal(getMarketplaceDeploymentBaseUrl(undefined), undefined);
  assert.equal(isBlockedOutboundHost('preview.twentyhq.workers.dev'), true);
  assert.equal(isBlockedOutboundHost('www.twenty-main.com'), true);
  assert.equal(isBlockedOutboundHost('twenty-main.com.example.invalid'), false);
});

test('no default destination when either service is unconfigured', async t => {
  setEnv(t, {});
  let calls = 0;
  t.mock.method(globalThis, 'fetch', () => { calls++; throw new Error('unexpected fetch'); });
  assert.equal(buildAppInstallUrl(id), undefined);
  await assert.rejects(marketplaceGraphqlRequest('query'), /not configured or prohibited/);
  assert.equal(calls, 0);
});

test('new explicit config takes precedence and older valid env names remain compatible', t => {
  setEnv(t, { TWENTY_APP_BASE_URL: 'https://old-crm.example.invalid/instance/' });
  const legacy = new URL(buildAppInstallUrl(id));
  assert.equal(legacy.origin, 'https://old-crm.example.invalid');
  assert.equal(legacy.pathname, '/instance/');
  assert.equal(legacy.searchParams.get('returnToPath'), '/settings/applications/available/' + id);
  process.env.CRM_APP_BASE_URL = 'https://crm.example.invalid/local/';
  assert.equal(new URL(buildAppInstallUrl(id)).origin, 'https://crm.example.invalid');
  for (const invalid of ['','https://app.twenty.com','https://u:p@crm.example.invalid']) {
    process.env.CRM_APP_BASE_URL = invalid;
    assert.equal(buildAppInstallUrl(id), undefined);
  }
  process.env.CRM_APP_BASE_URL = 'https://crm.example.invalid';
  for (const invalid of ['../admin', id + '?foo=bar', 'https://twenty.com', id + '/extra']) {
    assert.equal(buildAppInstallUrl(invalid), undefined);
  }
});

test('prohibited API configuration never makes a request, even with a valid legacy value', async t => {
  setEnv(t, { TWENTY_MARKETPLACE_API_URL: 'https://legacy-crm.example.invalid' });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', () => { calls++; throw new Error('unexpected fetch'); });
  for (const value of [...forbidden,'']) {
    process.env.CRM_MARKETPLACE_API_URL = value;
    await assert.rejects(marketplaceGraphqlRequest('query'), /not configured or prohibited/);
  }
  assert.equal(calls, 0);
});

test('approved local GraphQL prefix receives public data only and legacy API alias works', async t => {
  const received = [];
  const origin = await receiver(t, async (req,res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push({ path:req.url, method:req.method, headers:req.headers, body:JSON.parse(body) });
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({data:{ok:true}}));
  });
  setEnv(t, { TWENTY_MARKETPLACE_API_URL: origin + '/instance/' });
  assert.deepEqual(await marketplaceGraphqlRequest('query demo',{id}), {ok:true});
  assert.equal(received.length, 1);
  assert.equal(received[0].path, '/instance/metadata');
  assert.equal(received[0].method, 'POST');
  assert.equal(received[0].headers.authorization, undefined);
  assert.deepEqual(received[0].body, {query:'query demo', variables:{id}});
});

test('redirect does not deliver a second request or GraphQL body', async t => {
  let secondCalls = 0;
  const second = await receiver(t, (_req,res) => { secondCalls++; res.end('{}'); });
  const first = await receiver(t, (_req,res) => {
    res.writeHead(307,{Location:second+'/metadata'});
    res.end();
  });
  setEnv(t, { CRM_MARKETPLACE_API_URL:first });
  await assert.rejects(marketplaceGraphqlRequest('query synthetic',{id}));
  assert.equal(secondCalls,0);
});

test('API errors do not expose upstream response text or GraphQL details', async t => {
  let mode='http';
  const origin = await receiver(t, (_req,res) => {
    if (mode==='http') {res.writeHead(500);res.end('synthetic-secret');}
    else {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({errors:[{message:'synthetic-secret'}]}));}
  });
  setEnv(t,{CRM_MARKETPLACE_API_URL:origin});
  await assert.rejects(marketplaceGraphqlRequest('query'), error => /request failed/.test(error.message) && !error.message.includes('synthetic-secret'));
  mode='graphql';
  await assert.rejects(marketplaceGraphqlRequest('query'), error => /GraphQL errors/.test(error.message) && !error.message.includes('synthetic-secret'));
});

test('catalog and detail preserve identity, vetting, permitted assets and installation target', async t => {
  const app = {id,name:'Demo',description:'Developer copy',author:'Independent',category:'Test',
    sourcePackage:'@independent/demo',logoUrl:'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.png',isVetted:false};
  let detailId=id;
  const origin = await receiver(t, async (req,res) => {
    let body=''; for await (const chunk of req) body += chunk;
    const request=JSON.parse(body);
    const data=request.query.includes('PublicMarketplaceAppDetail')
      ? {publicMarketplaceAppDetail:{...app,universalIdentifier:detailId,websiteUrl:'https://twenty-main.com/docs',
          logoUrl:'https://images.example.invalid/logo.png',galleryImages:['https://twenty.com/logo.png','https://images.example.invalid/ok.png']}}
      : {publicMarketplaceApps:[app]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data}));
  });
  setEnv(t,{CRM_MARKETPLACE_API_URL:origin,CRM_APP_BASE_URL:'https://crm.example.invalid'});
  const apps=await fetchMarketplaceApps();
  assert.equal(apps[0].universalIdentifier,id);
  assert.equal(apps[0].isVetted,false);
  assert.equal(apps[0].sourcePackage,'@independent/demo');
  assert.equal(apps[0].logoUrl,undefined);
  assert.equal(new URL(apps[0].installUrl).origin,'https://crm.example.invalid');
  const detail=await fetchMarketplaceAppDetailBySlug('demo');
  assert.equal(detail.installUrl,apps[0].installUrl);
  assert.equal(detail.websiteUrl,undefined);
  assert.equal(detail.logoUrl,'https://images.example.invalid/logo.png');
  assert.deepEqual(detail.screenshots,['https://images.example.invalid/ok.png']);
  assert.equal(detail.author,'Independent');
  assert.equal(detail.isVetted,false);
  detailId='22222222-2222-2222-2222-222222222222';
  const fallback=await fetchMarketplaceAppDetailBySlug('demo');
  assert.equal(fallback.universalIdentifier,id);
  assert.equal(fallback.installUrl,apps[0].installUrl);
  assert.deepEqual(fallback.screenshots,[]);
});

test('metadata omits vendor defaults and builds canonical links only for approved site origin', t => {
  setEnv(t,{NEXT_PUBLIC_WEBSITE_URL:'https://twenty.com'});
  const input={title:'Marketplace',path:'/apps',locale:'fr'};
  assert.equal(getMarketplaceSiteUrl(),undefined);
  const missing=buildMarketplaceMetadata(input);
  assert.equal(missing.robots.index,false);
  assert.equal(missing.alternates,undefined);
  assert.doesNotMatch(JSON.stringify(missing),/twenty/i);
  process.env.NEXT_PUBLIC_WEBSITE_URL='https://market.example.invalid/';
  const ready=buildMarketplaceMetadata(input);
  assert.equal(ready.robots.index,true);
  assert.equal(ready.alternates.canonical,'https://market.example.invalid/fr/apps');
  assert.equal(ready.alternates.languages.en,'https://market.example.invalid/apps');
  assert.equal(buildMarketplaceMetadata({...input,indexed:false}).robots.index,false);
});

test('client cards have no runtime endpoint selection; badge reflects actual vetting', () => {
  const read = path => readFileSync(new URL(path,root),'utf8');
  const card=read(market+'AppCard.tsx');
  const detail=read(market+'AppDetail.tsx');
  assert.match(card,/app\.installUrl !== undefined/);
  assert.doesNotMatch(card,/process\.env|buildAppInstallUrl|twenty\.com/);
  assert.match(detail,/app\.isVetted &&/);
  assert.doesNotMatch(detail,/Vetted by Twenty|Install on Twenty|buildAppInstallUrl/);
  for (const route of ['page.tsx','[slug]/page.tsx']) {
    const source=read(website+'app/[locale]/(site)/apps/'+route);
    assert.doesNotMatch(source,/getCommunityStats|buildRouteMetadata/);
    assert.match(source,/buildMarketplaceMetadata/);
  }
});
