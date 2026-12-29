// Node 24: node --test scripts/check-claim-transport.test.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { getRegistryHttpClientOptions } from '../packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/get-registry-http-client-options.util.ts';
import { loadRegistryUrlUtilities } from './registry-url-test-loader.mjs';

const { buildRegistryAttestationUrl, buildRegistryMetadataUrl } =
  await loadRegistryUrlUtilities();

const root = new URL('../', import.meta.url);
const service = readFileSync(
  new URL(
    'packages/twenty-server/src/engine/core-modules/application/application-registration/application-registration-claim.service.ts',
    root,
  ),
  'utf8',
);
const moduleSource = readFileSync(
  new URL(
    'packages/twenty-server/src/engine/core-modules/application/application-registration/application-registration.module.ts',
    root,
  ),
  'utf8',
);

const attestationUrl = (registryUrl, packageName = '@publisher/demo', version = '1.2.3+build') =>
  buildRegistryAttestationUrl({ registryUrl, packageName, version });
const latestUrl = (registryUrl, packageName = '@publisher/demo') =>
  buildRegistryMetadataUrl({ registryUrl, packageName, versionSpec: 'latest' });

test('Claim registry endpoints preserve configured prefixes and npm scoped package syntax', () => {
  const base = 'https://registry.example.invalid/npm/';
  assert.equal(
    latestUrl(base),
    'https://registry.example.invalid/npm/%40publisher%2Fdemo/latest',
  );
  assert.equal(
    attestationUrl(base),
    'https://registry.example.invalid/npm/-/npm/v1/attestations/@publisher%2Fdemo@1.2.3%2Bbuild',
  );
});

test('Claim rejects prohibited, credential-bearing and malformed registry bases', () => {
  for (const base of [
    'https://proxy.twenty.com/npm',
    'https://user:synthetic-secret@registry.example.invalid/npm',
    'https://registry.example.invalid/npm?secret=synthetic-secret',
    'file:///tmp/npm',
    'not-a-url',
  ]) {
    for (const build of [latestUrl, attestationUrl]) {
      assert.throws(
        () => build(base),
        (error) => /registry (URL|base URL)/i.test(error.message) &&
          !error.message.includes('synthetic-secret'),
      );
    }
  }
  assert.throws(
    () => attestationUrl('https://registry.example.invalid', '@publisher/../demo'),
    /Invalid registry package coordinates/,
  );
  assert.throws(
    () => attestationUrl('https://registry.example.invalid', '@publisher/demo', '../latest'),
    /Invalid registry package coordinates/,
  );
});

test('Claim source wires all five HTTP requests to the shared CRM client', () => {
  assert.match(moduleSource, /imports: \[[\s\S]*?\bSecureHttpClientModule\b/);
  assert.match(service, /secureHttpClientService\.getHttpClient\(\{[\s\S]*?getRegistryHttpClientOptions\(\)/);
  assert.match(service, /buildRegistryAttestationUrl\(\{/);
  assert.match(service, /buildRegistryMetadataUrl\(\{/);
  assert.equal(service.match(/this\.getClaimHttpClient\(\)\.(?:get|post)\(/g)?.length, 5);
  assert.doesNotMatch(service, /axios\.(?:get|post)\(|Twenty-Marketplace/);
  assert.deepEqual(getRegistryHttpClientOptions(), {
    maxRedirects: 0,
    headers: { 'User-Agent': 'CRM-Marketplace' },
  });
});

test('loopback sees only the correct registry paths and no Authorization or OAuth credentials', async (t) => {
  const calls = [];
  const registry = createServer((req, res) => {
    calls.push({
      url: req.url,
      auth: req.headers.authorization,
      agent: req.headers['user-agent'],
    });
    res.end('fixture');
  });
  registry.listen(0, '127.0.0.1');
  await once(registry, 'listening');
  t.after(() => new Promise((resolve) => {
    registry.closeAllConnections();
    registry.close(resolve);
  }));
  const base = 'http://127.0.0.1:' + registry.address().port + '/npm';
  const options = getRegistryHttpClientOptions();
  for (const url of [latestUrl(base), attestationUrl(base)]) {
    const response = await fetch(url, {
      headers: options.headers,
      redirect: 'error',
    });
    assert.equal(response.status, 200);
    await response.text();
  }
  const before = calls.length;
  assert.throws(
    () => latestUrl(base + '?secret=synthetic-secret'),
    /Registry base URL/,
  );
  assert.equal(calls.length, before);
  assert.deepEqual(calls, [
    {
      url: '/npm/%40publisher%2Fdemo/latest',
      auth: undefined,
      agent: 'CRM-Marketplace',
    },
    {
      url: '/npm/-/npm/v1/attestations/@publisher%2Fdemo@1.2.3%2Bbuild',
      auth: undefined,
      agent: 'CRM-Marketplace',
    },
  ]);
});

test('loopback registry redirect is not followed in the isolated HTTP fixture', async (t) => {
  let forwarded = 0;
  const second = createServer((req, res) => {
    forwarded++;
    res.end();
  });
  second.listen(0, '127.0.0.1');
  await once(second, 'listening');
  const first = createServer((req, res) => {
    res.writeHead(307, {
      Location: 'http://127.0.0.1:' + second.address().port + '/unexpected',
    });
    res.end();
  });
  first.listen(0, '127.0.0.1');
  await once(first, 'listening');
  t.after(async () => {
    for (const server of [first, second]) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  const url = attestationUrl('http://127.0.0.1:' + first.address().port + '/npm');
  const options = getRegistryHttpClientOptions();
  assert.equal(options.maxRedirects, 0);
  await assert.rejects(fetch(url, { headers: options.headers, redirect: 'error' }));
  assert.equal(forwarded, 0);
});
