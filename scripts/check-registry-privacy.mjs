// Run from an isolated dependency directory with the repository root as argv[2].
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test } from 'node:test';
import axios from 'axios';
import { build } from 'esbuild';

const root = resolve(process.argv[2] || '.');
const modules = resolve(
  root,
  'packages/twenty-server/src/engine/core-modules/application',
);
const shared = resolve(root, 'packages/twenty-shared/src/utils');

// Compile the actual marketplace and package services. Nest, storage and
// repositories are inert. Only the HTTP methods are exercised.
async function services() {
  const result = await build({
    stdin: {
      resolveDir: modules,
      contents: `
     export * from './application-marketplace/marketplace.service';
     export * from './application-package/application-package-fetcher.service';
   `,
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    plugins: [
      {
        name: 'isolated-registry',
        setup(b) {
          b.onResolve({ filter: /^(axios|zod)$/ }, ({ path }) => ({
            path: import.meta.resolve(path),
            external: true,
          }));
          b.onResolve(
            {
              filter:
                /^src\/engine\/core-modules\/application\/application-marketplace\/utils\//,
            },
            ({ path }) => ({
              path: resolve(root, 'packages/twenty-server', path + '.ts'),
            }),
          );
          b.onResolve(
            { filter: /^(src\/|@nestjs\/|twenty-shared\/|typeorm$|uuid$)/ },
            ({ path }) => ({ path, namespace: 'fixture' }),
          );
          b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
            resolveDir: shared,
            contents: `
         export * from './isBlockedOutboundHost';
         export const Injectable=()=>()=>{}, InjectRepository=()=>()=>{};
         export class Logger { warn(){} debug(){} }
         export const FileEntity={},ApplicationEntity={},ApplicationExceptionCode={};
         export class ApplicationException extends Error {}
         export const FileFolder={},ApplicationRegistrationSourceType={};
         const unused=()=>{throw Error('Unexpected storage or database access')};
         export {unused as IsNull,unused as Not,unused as v4,unused as assertValidNpmPackageName,
           unused as extractTarballSecurely, unused as assertValidNpmVersionSpec,
           unused as readJsonFileOrThrow, unused as resolvePackageContentDir,
           unused as removeFileFolderFromFileEntityPath,unused as streamToBuffer};
         export const isDefined=x=>x!=null;
       `,
          }));
        },
      },
    ],
  });
  return import(
    'data:text/javascript;base64,' +
      Buffer.from(result.outputFiles[0].text).toString('base64')
  );
}

async function receiver(t) {
  const calls = [];
  const server = createServer((req, res) => {
    calls.push({
      url: req.url,
      auth: req.headers.authorization,
      agent: req.headers['user-agent'],
    });
    if (req.url.includes('redirect')) {
      res.writeHead(307, { Location: server.target + '/unexpected' });
      return res.end();
    }
    if (req.url.includes('/-/v1/search'))
      return res.end(
        JSON.stringify({
          objects: [
            {
              package: {
                name: 'demo',
                version: '1.0.0',
                links: { homepage: 'https://twenty.com' },
              },
            },
          ],
        }),
      );
    if (req.url.endsWith('/latest'))
      return res.end(
        JSON.stringify({
          name: 'demo',
          dist: { tarball: server.target + '/demo.tgz' },
        }),
      );
    if (req.url.endsWith('manifest.json'))
      return res.end('{"application":{"name":"demo"}}');
    res.end('fixture');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { url: 'http://127.0.0.1:' + server.address().port, calls, server };
}

test('registry, CDN and unconfigured origin use separate receivers', async (t) => {
  const { MarketplaceService, ApplicationPackageFetcherService } =
    await services();
  const registry = await receiver(t),
    cdn = await receiver(t),
    third = await receiver(t);
  registry.server.target = cdn.url;
  cdn.server.target = third.url;
  let searchKeyword = 'crm-app';
  const config = {
    get: (key) =>
      ({
        APP_REGISTRY_URL: registry.url,
        APP_REGISTRY_CDN_URL: cdn.url,
        APP_REGISTRY_SEARCH_KEYWORD: searchKeyword,
      })[key],
  };
  const http = {
    getHttpClient(options) {
      assert.equal(options.maxRedirects, 0);
      const client = axios.create({ ...options, proxy: false, timeout: 2500 });
      client.interceptors.request.use((request) => {
        assert.ok(
          [registry.url, cdn.url, third.url].includes(
            new URL(request.url).origin,
          ),
        );
        return request;
      });
      return client;
    },
  };
  const marketplace = new MarketplaceService(config, http);
  const packages = new ApplicationPackageFetcherService(
    config,
    null,
    http,
    null,
    null,
  );
  const token = 'synthetic-token';
  await t.test(
    'search, manifest and asset use the CRM agent without credentials',
    async () => {
      const apps = await marketplace.fetchAppsFromRegistry();
      assert.equal(apps.length, 1);
      assert.equal(apps[0].websiteUrl, undefined);
      assert.equal(
        (await marketplace.fetchManifestFromRegistryCdn('demo', '1'))
          .application.name,
        'demo',
      );
      assert.equal(
        (
          await marketplace.fetchAssetFromRegistryCdn('demo', '1', 'asset.png')
        ).toString(),
        'fixture',
      );
      assert.equal(registry.calls.length, 1);
      const search = new URL(registry.calls[0].url, registry.url);
      assert.deepEqual(Object.fromEntries(search.searchParams), {
        text: 'keywords:crm-app',
        size: '250',
        from: '0',
      });
      assert.equal(cdn.calls.length, 2);
      for (const call of [...registry.calls, ...cdn.calls]) {
        assert.equal(call.agent, 'CRM-Marketplace');
        assert.equal(call.auth, undefined);
      }
    },
  );
  await t.test(
    'legacy keyword requires explicit configuration and sends no token',
    async () => {
      const count = registry.calls.length;
      searchKeyword = 'twenty-app';
      try {
        assert.equal((await marketplace.fetchAppsFromRegistry()).length, 1);
        assert.equal(registry.calls.length, count + 1);
        const call = registry.calls.at(-1);
        const search = new URL(call.url, registry.url);
        assert.equal(search.searchParams.get('text'), 'keywords:twenty-app');
        assert.equal(call.auth, undefined);
        assert.equal(call.agent, 'CRM-Marketplace');
      } finally {
        searchKeyword = 'crm-app';
      }
    },
  );
  await t.test(
    'metadata and registry download receive token, CDN does not',
    async () => {
      const url = await packages.fetchTarballUrl(
        registry.url,
        'demo',
        'latest',
        token,
      );
      assert.equal(url, cdn.url + '/demo.tgz');
      assert.equal(registry.calls.at(-1).auth, 'Bearer ' + token);
      assert.equal(
        (await packages.downloadTarball(url, registry.url, token)).toString(),
        'fixture',
      );
      assert.equal(cdn.calls.at(-1).auth, undefined);
      await packages.downloadTarball(
        registry.url + '/demo.tgz',
        registry.url,
        token,
      );
      assert.equal(registry.calls.at(-1).auth, 'Bearer ' + token);
    },
  );
  await t.test(
    'refuse third origin, embedded credentials and redirects',
    async () => {
      const count = registry.calls.length;
      for (const url of [
        third.url + '/demo.tgz',
        registry.url.replace('://', '://user:pass@') + '/demo.tgz',
      ]) {
        await assert.rejects(
          packages.downloadTarball(url, registry.url, token),
          /origin is not configured/,
        );
      }
      assert.equal(registry.calls.length, count);
      assert.equal(
        await marketplace.fetchAssetFromRegistryCdn('demo', '1', 'redirect'),
        null,
      );
      await assert.rejects(
        packages.downloadTarball(cdn.url + '/redirect', registry.url, token),
        /307/,
      );
      registry.server.target = third.url;
      await assert.rejects(
        packages.downloadTarball(
          registry.url + '/redirect',
          registry.url,
          token,
        ),
        /307/,
      );
      assert.equal(third.calls.length, 0);
      assert.ok(cdn.calls.every((call) => call.auth === undefined));
    },
  );
});
