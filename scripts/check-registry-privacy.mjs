// Run from an isolated dependency directory with the repository root as argv[2].
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Agent, createServer, globalAgent, request } from 'node:http';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';

const root = resolve(process.argv[2] || '.');
const modules = resolve(
  root,
  'packages/twenty-server/src/engine/core-modules/application',
);
const shared = resolve(root, 'packages/twenty-shared/src/utils');

// Compile the actual marketplace, package and secure HTTP client services.
// Nest, storage and repositories are inert. Real Axios and safe agents run.
async function services() {
  const result = await build({
    stdin: {
      resolveDir: modules,
      contents: `
     export * from './application-marketplace/marketplace.service';
     export * from './application-package/application-package-fetcher.service';
     export * from '../secure-http-client/secure-http-client.service';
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
          b.onResolve({ filter: /^(axios|axios-retry|zod|@lifeomic\/axios-fetch|@sniptt\/guards)$/ }, ({ path }) => ({
            path: import.meta.resolve(path),
            external: true,
          }));
          b.onResolve(
            {
              filter:
                /^src\/engine\/core-modules\/(?:application\/application-marketplace\/utils|secure-http-client)\//,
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
         export * from './getMarketplaceDisplayLinks';
         export const Injectable=()=>()=>{}, InjectRepository=()=>()=>{};
         export class Logger { warn(){} debug(){} log(){} error(){} }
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


// A forward proxy restricted to synthetic loopback origins. It cannot reach
// an external host, even if the client sends an unexpected absolute URL.
async function forwardProxy(t, allowedOrigins) {
  const calls = [];
  const unexpected = [];
  const server = createServer((req, res) => {
    let target;
    try {
      target = new URL(req.url);
      if (
        !allowedOrigins.includes(target.origin) ||
        target.username ||
        target.password
      ) {
        throw new Error('Unexpected fixture proxy destination');
      }
    } catch {
      unexpected.push(req.url);
      res.writeHead(502);
      res.end();
      return;
    }
    calls.push(target.origin);
    const headers = { ...req.headers, host: target.host };
    delete headers['proxy-authorization'];
    delete headers['proxy-connection'];
    const forwarded = request(
      target,
      { method: req.method, headers, agent: false },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    forwarded.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(forwarded);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    calls,
    unexpected,
  };
}

function configureProxyEnvironment(t, proxyUrl) {
  const keys = [
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
    'NPM_CONFIG_HTTP_PROXY', 'NPM_CONFIG_HTTPS_PROXY', 'NPM_CONFIG_PROXY',
    'NPM_CONFIG_NO_PROXY',
  ].flatMap((key) => [key, key.toLowerCase()]);
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of keys) delete process.env[key];

  if (proxyUrl) {
    process.env.http_proxy = proxyUrl;
    process.env.https_proxy = proxyUrl;
  }
}

async function checkRegistry(t, safeMode, useProxy) {
  const { MarketplaceService, ApplicationPackageFetcherService, SecureHttpClientService } =
    await services();
  const registry = await receiver(t),
    cdn = await receiver(t),
    third = await receiver(t);
  registry.server.target = cdn.url;
  cdn.server.target = third.url;
  const proxy = useProxy
    ? await forwardProxy(t, [registry.url, cdn.url, third.url])
    : undefined;
  configureProxyEnvironment(t, proxy?.url);

  // Node's native global agent reads proxy settings at process startup, before
  // the loopback proxy has a port. Give only the non-safe client a fresh agent
  // with the fixture's exact environment. Safe mode owns its own agents.
  const nativeAgent =
    !safeMode && globalAgent.options.proxyEnv != null
      ? new Agent({ proxyEnv: proxy ? { HTTP_PROXY: proxy.url } : {} })
      : undefined;
  t.after(() => nativeAgent?.destroy());
  let searchKeyword = 'crm-app';
  let configuredCdn = cdn.url;
  const config = {
    get: (key) =>
      ({
        APP_REGISTRY_URL: registry.url,
        APP_REGISTRY_CDN_URL: configuredCdn,
        APP_REGISTRY_SEARCH_KEYWORD: searchKeyword,
        OUTBOUND_HTTP_SAFE_MODE_ENABLED: safeMode,
        OUTBOUND_HTTP_ALLOWED_INTERNAL_HOSTS: ['127.0.0.1'],
      })[key],
  };
  const secure = new SecureHttpClientService(config);
  const http = {
    getHttpClient(options) {
      assert.equal(options.maxRedirects, 0);
      const client = secure.getHttpClient({
        ...options,
        ...(!useProxy ? { proxy: false } : {}),
        ...(nativeAgent ? { httpAgent: nativeAgent } : {}),
        timeout: 2500,
      });
      client.interceptors.request.use((requestConfig) => {
        assert.ok(
          [registry.url, cdn.url, third.url].includes(
            new URL(requestConfig.url).origin,
          ),
        );
        return requestConfig;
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
    'validate base URLs and keep registry tokens out of same-origin CDN paths',
    async () => {
      const beforeRegistry = registry.calls.length;
      const beforeCdn = cdn.calls.length;
      try {
        configuredCdn = cdn.url.replace('://', '://user:synthetic-secret@');
        assert.equal(await marketplace.fetchManifestFromRegistryCdn('demo', '1.0.0'), null);
        assert.equal(await marketplace.fetchAssetFromRegistryCdn('demo', '1.0.0', 'logo.svg'), null);
        await assert.rejects(
          packages.fetchTarballUrl(
            registry.url.replace('://', '://user:synthetic-secret@'),
            'demo',
            'latest',
            token,
          ),
          /registry URL is not configured/,
        );
        assert.equal(registry.calls.length, beforeRegistry);
        assert.equal(cdn.calls.length, beforeCdn);

        configuredCdn = registry.url + '/cdn';
        const configuredRegistry = registry.url + '/npm';
        await packages.downloadTarball(
          configuredRegistry + '/demo.tgz',
          configuredRegistry,
          token,
        );
        assert.equal(registry.calls.at(-1).auth, 'Bearer ' + token);
        await packages.downloadTarball(
          configuredCdn + '/demo.tgz?sig=synthetic',
          configuredRegistry,
          token,
        );
        assert.equal(registry.calls.at(-1).auth, undefined);
        await assert.rejects(
          packages.downloadTarball(
            registry.url + '/elsewhere/demo.tgz',
            configuredRegistry,
            token,
          ),
          /origin or path is not configured/,
        );
        assert.equal(registry.calls.length, beforeRegistry + 2);
      } finally {
        configuredCdn = cdn.url;
      }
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
          /origin or path is not configured/,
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
  await t.test('every registry and CDN request uses the CRM agent', () => {
    assert.ok(registry.calls.length > 0);
    assert.ok(cdn.calls.length > 0);
    for (const call of [...registry.calls, ...cdn.calls]) {
      assert.equal(call.agent, 'CRM-Marketplace');
    }
  });
  await t.test('vendor proxy environment stops search before transport', async () => {
    const previous = process.env.https_proxy;
    const counts = [registry.calls.length, cdn.calls.length, third.calls.length, proxy?.calls.length];
    process.env.https_proxy = 'https://user:synthetic-secret@api.twenty.com';
    try {
      assert.deepEqual(await marketplace.fetchAppsFromRegistry(), []);
      assert.deepEqual(
        [registry.calls.length, cdn.calls.length, third.calls.length, proxy?.calls.length],
        counts,
      );
    } finally {
      if (previous === undefined) delete process.env.https_proxy;
      else process.env.https_proxy = previous;
    }
  });
  if (proxy) {
    assert.deepEqual(proxy.unexpected, []);
    assert.equal(proxy.calls.length, registry.calls.length + cdn.calls.length + third.calls.length);
    for (const destination of [registry, cdn, third]) {
      assert.equal(
        proxy.calls.filter((origin) => origin === destination.url).length,
        destination.calls.length,
        'Proxy and receiver counts must match for each origin',
      );
    }
  }
}

for (const safeMode of [true, false]) {
  for (const useProxy of [false, true]) {
    test(
      `registry/CDN: safe mode ${safeMode}, loopback proxy ${useProxy}`,
      (t) => checkRegistry(t, safeMode, useProxy),
    );
  }
}
