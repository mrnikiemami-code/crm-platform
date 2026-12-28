// Node 24: node --test scripts/check-registry-urls.test.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { loadRegistryUrlUtilities } from './registry-url-test-loader.mjs';

const {
  buildRegistryCdnUrl,
  buildRegistryMetadataUrl,
  buildRegistrySearchUrl,
  getRegistryTarballDestination,
  parseRegistryHttpUrl,
} = await loadRegistryUrlUtilities();

const registryUrl = 'https://registry.example.invalid/npm/';
const cdnBaseUrl = 'https://cdn.example.invalid/assets/';

const search = (base) => buildRegistrySearchUrl({
  registryUrl: base,
  keyword: 'crm-app',
  size: 250,
  from: 500,
});
const metadata = (base, packageName = '@scope/demo', versionSpec = '1.2.3+build') =>
  buildRegistryMetadataUrl({ registryUrl: base, packageName, versionSpec });
const cdn = (base, filePath = 'public/logo #?.svg') =>
  buildRegistryCdnUrl({
    cdnBaseUrl: base,
    packageName: '@scope/demo',
    version: '1.2.3',
    filePath,
  });
const destination = (tarballUrl, registry = registryUrl, cdnBase = cdnBaseUrl) =>
  getRegistryTarballDestination({
    tarballUrl,
    registryUrl: registry,
    cdnBaseUrl: cdnBase,
  });

test('all builders preserve the configured prefix and scoped package syntax', () => {
  assert.equal(new URL(search(registryUrl)).pathname, '/npm/-/v1/search');
  assert.equal(
    metadata(registryUrl),
    'https://registry.example.invalid/npm/%40scope%2Fdemo/1.2.3%2Bbuild',
  );
  assert.equal(
    cdn(cdnBaseUrl),
    'https://cdn.example.invalid/assets/@scope/demo@1.2.3/public/logo%20%23%3F.svg',
  );
  assert.equal(cdn(cdnBaseUrl, './public/logo.svg'), cdn(cdnBaseUrl, 'public/logo.svg'));
});

test('all registry bases reject credentials, vendor hosts, invalid protocols and base queries', () => {
  for (const builder of [search, metadata, cdn]) {
    for (const invalid of [
      'https://user:synthetic-secret@registry.example.invalid/npm',
      'https://registry.example.invalid/npm?token=synthetic-secret',
      'https://registry.example.invalid/npm#fragment',
      'https://api.twenty.com./npm',
      'https://api。twenty.dev/npm',
      'https://twenty-main.com/npm',
      'https://preview.twentyhq.workers.dev/npm',
      'ftp://registry.example.invalid/npm',
      'not-a-url',
    ]) {
      assert.throws(
        () => builder(invalid),
        (error) => /registry (URL|base URL)/i.test(error.message) &&
          !error.message.includes('synthetic-secret'),
        invalid,
      );
    }
  }
});

test('path injection and traversal are rejected, not redirected', () => {
  for (const path of [
    '../logo.svg',
    'public/../logo.svg',
    '/logo.svg',
    '//example.invalid/logo.svg',
    'https://example.invalid/logo.svg',
    'public\\logo.svg',
    'public/%2e%2e/logo.svg',
    'public/%252e%252e/logo.svg',
    'public//logo.svg',
  ]) {
    assert.throws(() => cdn(cdnBaseUrl, path), /Invalid registry asset path/);
  }
  assert.throws(
    () => metadata(registryUrl, '@scope/../demo'),
    /Invalid registry package coordinates/,
  );
  assert.throws(
    () => metadata(registryUrl, 'demo', '../latest'),
    /Invalid registry package coordinates/,
  );
});

test('download token is limited to the configured registry path', () => {
  assert.deepEqual(
    destination('https://registry.example.invalid/npm/@scope/demo/-/demo.tgz'),
    {
      url: 'https://registry.example.invalid/npm/@scope/demo/-/demo.tgz',
      sendRegistryToken: true,
    },
  );
  assert.deepEqual(
    destination('https://cdn.example.invalid/assets/demo.tgz?sig=a%2Bb&expires=123'),
    {
      url: 'https://cdn.example.invalid/assets/demo.tgz?sig=a%2Bb&expires=123',
      sendRegistryToken: false,
    },
  );
  for (const path of [
    'https://registry.example.invalid/npm-other/demo.tgz',
    'https://registry.example.invalid/elsewhere/demo.tgz',
    'https://registry.example.invalid/npm/%2e%2e/demo.tgz',
    'https://registry.example.invalid/npm/%2e%2e%2fsecret.tgz',
    'https://registry.example.invalid/npm/%252e%252e%252fsecret.tgz',
    'https://registry.example.invalid/npm//demo.tgz',
    'https://cdn.example.invalid/elsewhere/demo.tgz',
    'https://another.example.invalid/npm/demo.tgz',
    'https://user:synthetic-secret@registry.example.invalid/npm/demo.tgz',
  ]) {
    assert.throws(
      () => destination(path),
      (error) => /registry URL|download origin or path/.test(error.message) &&
        !error.message.includes('synthetic-secret'),
      path,
    );
  }
});

test('same-origin CDN, overlapping bases and encoded separators never receive registry tokens', () => {
  const host = 'https://shared.example.invalid';
  const registry = host + '/npm';
  const cdnBase = host + '/cdn';
  assert.equal(destination(host + '/npm/demo.tgz', registry, cdnBase).sendRegistryToken, true);
  assert.equal(destination(host + '/cdn/demo.tgz', registry, cdnBase).sendRegistryToken, false);
  assert.equal(destination(host + '/cdn/demo.tgz', host, cdnBase).sendRegistryToken, false);
  assert.equal(destination(host + '/npm/demo.tgz', host, host).sendRegistryToken, false);
  assert.equal(
    destination(host + '/cdn%2Fdemo.tgz', host, cdnBase).sendRegistryToken,
    false,
  );
});

test('absolute display URLs are allowed only for valid non-vendor HTTP(S) destinations', () => {
  assert.equal(
    parseRegistryHttpUrl('https://images.example.invalid/logo.png?sig=1').href,
    'https://images.example.invalid/logo.png?sig=1',
  );
  for (const url of [
    'https://cdn.twenty.com/logo.png',
    'https://user:secret@images.example.invalid/logo.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
  ]) {
    assert.throws(() => parseRegistryHttpUrl(url), /Invalid or prohibited registry URL/);
  }
});

test('loopback receives metadata, CDN and authorized downloads, but no rejected URL', async (t) => {
  const calls = [];
  const server = createServer((req, res) => {
    calls.push({ url: req.url, auth: req.headers.authorization });
    res.end('fixture');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const registry = origin + '/npm';
  const cdnBase = origin + '/cdn';
  const token = 'Bearer synthetic-token';

  const fetchLocal = async (url, auth) => {
    const response = await fetch(url, {
      redirect: 'error',
      ...(auth ? { headers: { authorization: auth } } : {}),
    });
    assert.equal(response.status, 200);
    await response.text();
  };

  const download = async (url) => {
    const result = destination(url, registry, cdnBase);
    await fetchLocal(result.url, result.sendRegistryToken ? token : undefined);
  };

  await fetchLocal(metadata(registry, 'demo', 'latest'), token);
  await fetchLocal(cdn(cdnBase, 'public/logo.svg'));
  await download(origin + '/npm/demo.tgz');
  await download(origin + '/cdn/demo.tgz?sig=synthetic');
  for (const rejected of [
    origin + '/elsewhere/demo.tgz',
    origin + '/cdn/%2e%2e%2fprivate.tgz',
  ]) {
    await assert.rejects(download(rejected), /registry URL|download origin or path/);
  }
  assert.deepEqual(calls, [
    { url: '/npm/demo/latest', auth: token },
    { url: '/cdn/@scope/demo@1.2.3/public/logo.svg', auth: undefined },
    { url: '/npm/demo.tgz', auth: token },
    { url: '/cdn/demo.tgz?sig=synthetic', auth: undefined },
  ]);
});
