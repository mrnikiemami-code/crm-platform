// Node 24, no dependencies or external network: node --test scripts/check-registry-catalog.test.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { buildRegistrySearchUrl } from '../packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/build-registry-search-url.util.ts';
import { getRegistryHttpClientOptions } from '../packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/get-registry-http-client-options.util.ts';

const repo = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, repo), 'utf8');
const oldKeyword = 'twenty-app';
const defaultKeyword = 'crm-app';
const catalogPaths = [
  'examples/document-generator/package.json',
  'examples/media-notes/package.json',
  'examples/postcard/package.json',
  'internal/communication/package.json',
  'internal/event-registration/package.json',
  'internal/quotation/package.json',
  'internal/real-estate/package.json',
  'internal/record-access/package.json',
  'internal/sales-followup/package.json',
  'public/call-recorder/package.json',
  'public/companion/package.json',
  'public/discord/package.json',
  'public/exa/package.json',
  'public/fathom/package.json',
  'public/fireflies/package.json',
  'public/granola/package.json',
  'public/last-contact/package.json',
  'public/linear/package.json',
  'public/people-data-labs/package.json',
  'public/slack/package.json',
  'public/teams/package.json',
];
const catalog = catalogPaths.map((path) =>
  JSON.parse(read('packages/twenty-apps/' + path)),
);
const config = read(
  'packages/twenty-server/src/engine/core-modules/twenty-config/config-variables.ts',
);
const marketplace = read(
  'packages/twenty-server/src/engine/core-modules/application/application-marketplace/marketplace.service.ts',
);

test('registry default and all 21 formerly indexed source manifests agree', () => {
  assert.match(config, /APP_REGISTRY_SEARCH_KEYWORD: string = 'crm-app';/);
  assert.match(marketplace, /get\('APP_REGISTRY_SEARCH_KEYWORD'\)/);
  assert.match(marketplace, /buildRegistrySearchUrl\(\{/);
  assert.ok(!marketplace.includes('keywords:' + oldKeyword));
  assert.equal(catalog.length, 21);
  assert.equal(new Set(catalog.map((pkg) => pkg.name)).size, catalog.length);
  for (const pkg of catalog) {
    assert.ok(pkg.keywords.includes(defaultKeyword), pkg.name);
    assert.ok(!pkg.keywords.includes(oldKeyword), pkg.name);
  }
});

test('marketplace and package clients share credential-free CRM defaults', () => {
  const options = getRegistryHttpClientOptions();
  assert.deepEqual(options, {
    headers: { 'User-Agent': 'CRM-Marketplace' },
    maxRedirects: 0,
  });
  options.headers.Authorization = 'synthetic-test';
  assert.deepEqual(getRegistryHttpClientOptions().headers, {
    'User-Agent': 'CRM-Marketplace',
  });

  const packageFetcher = read(
    'packages/twenty-server/src/engine/core-modules/application/application-package/application-package-fetcher.service.ts',
  );
  assert.match(marketplace, /getRegistryHttpClientOptions\(\)/);
  assert.match(packageFetcher, /\.\.\.getRegistryHttpClientOptions\(\)/);
  assert.equal(
    packageFetcher.match(/const httpClient = this\.getRegistryClient\(\)/g)?.length,
    2,
  );
});

test('configured registry subpath and paging are preserved', () => {
  for (const registryUrl of [
    'https://registry.example.invalid/npm',
    'https://registry.example.invalid/npm/',
  ]) {
    const url = new URL(
      buildRegistrySearchUrl({
        registryUrl,
        keyword: defaultKeyword,
        size: 250,
        from: 500,
      }),
    );
    assert.equal(url.pathname, '/npm/-/v1/search');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      text: 'keywords:crm-app',
      size: '250',
      from: '500',
    });
    assert.equal(url.origin, 'https://registry.example.invalid');
  }
});

test('search URLs cannot put credentials or non-HTTP schemes on the wire', () => {
  for (const registryUrl of [
    'https://user:password@registry.example.invalid',
    'ftp://registry.example.invalid',
  ]) {
    assert.throws(
      () => buildRegistrySearchUrl({
        registryUrl,
        keyword: defaultKeyword,
        size: 250,
        from: 0,
      }),
      /Invalid registry search origin/,
    );
  }
});

test('migrated local catalog preserves package identities and pagination', async (t) => {
  // This loopback fixture models the registry reindex: only the keyword
  // changes. An unrelated package must never enter either result.
  const unrelated = { name: 'unrelated', version: '1.0.0', keywords: ['other'] };
  const oldCatalog = catalog.map((pkg) => ({
    ...pkg,
    keywords: pkg.keywords.map((keyword) =>
      keyword === defaultKeyword ? oldKeyword : keyword,
    ),
  }));
  const calls = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const match = url.pathname.match(/^\/(legacy|migrated)\/-\/v1\/search$/);
    if (!match) {
      res.writeHead(404);
      res.end();
      return;
    }
    const keyword = url.searchParams.get('text');
    const from = Number(url.searchParams.get('from'));
    const size = Number(url.searchParams.get('size'));
    calls.push({ index: match[1], keyword, from, size, auth: req.headers.authorization });
    const packages = (match[1] === 'legacy' ? oldCatalog : catalog)
      .concat(unrelated)
      .filter((pkg) => pkg.keywords.some((tag) => keyword === 'keywords:' + tag));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      total: packages.length,
      objects: packages.slice(from, from + size).map((pkg) => ({ package: pkg })),
    }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const readPages = async (makeUrl) => {
    const results = [];
    for (let from = 0; from < 100; from += 5) {
      const response = await fetch(makeUrl(from), { redirect: 'error' });
      assert.equal(response.status, 200);
      const page = await response.json();
      results.push(...page.objects.map(({ package: pkg }) => [pkg.name, pkg.version]));
      if (results.length >= page.total) return results;
    }
    assert.fail('Did not reach the catalog end');
  };

  // The previous marketplace request form on the legacy index.
  const before = await readPages((from) =>
    origin + '/legacy/-/v1/search?text=keywords:' + oldKeyword + '&size=5&from=' + from,
  );
  const after = await readPages((from) =>
    buildRegistrySearchUrl({
      registryUrl: origin + '/migrated',
      keyword: defaultKeyword,
      size: 5,
      from,
    }),
  );
  assert.deepEqual(after, before);
  assert.equal(after.length, 21);
  assert.ok(!after.some(([name]) => name === unrelated.name));
  assert.deepEqual(
    calls.filter((call) => call.index === 'migrated').map((call) => call.from),
    [0, 5, 10, 15, 20],
  );
  assert.ok(calls.every((call) => call.auth === undefined));
  assert.ok(calls
    .filter((call) => call.index === 'migrated')
    .every((call) => call.keyword === 'keywords:crm-app'));
  const explicitLegacy = await readPages((from) =>
    buildRegistrySearchUrl({
      registryUrl: origin + '/legacy',
      keyword: oldKeyword,
      size: 5,
      from,
    }),
  );
  assert.deepEqual(explicitLegacy, before);
});
