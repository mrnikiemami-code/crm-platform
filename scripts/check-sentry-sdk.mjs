// Run from an isolated test directory containing the SDK dependencies.
// Pass the repository root as argv[2]. Only loopback receivers are used.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const root = resolve(process.argv[2] || '.');
const front = resolve(root, 'packages/twenty-front/src/modules/error-handler');
const utils = resolve(root, 'packages/twenty-shared/src/utils');
const server = resolve(
  root,
  'packages/twenty-server/src/engine/core-modules/sentry/utils',
);

async function listen(t, handle) {
  const listener = createServer(handle);
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  t.after(() => {
    listener.closeAllConnections();
    listener.close();
  });
  return 'http://127.0.0.1:' + listener.address().port;
}

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const data = Buffer.concat(chunks);
  return (
    req.headers['content-encoding'] === 'gzip' ? gunzipSync(data) : data
  ).toString();
}

const shared = {
  name: 'local-source',
  setup(b) {
    b.onResolve({ filter: /^twenty-shared\/utils$/ }, () => ({
      path: 'shared',
      namespace: 'fixture',
    }));
    b.onLoad({ filter: /^shared$/, namespace: 'fixture' }, () => ({
      resolveDir: utils,
      contents:
        "export * from './isLocalReportingEndpoint'; export const isDefined = x => x != null;",
    }));
  },
};

test('Node SDK delivers the local CRM context', async (t) => {
  const received = [];
  const origin = await listen(t, async (req, res) => {
    received.push(await body(req));
    res.end('{}');
  });
  const previous = process.env.SERVER_URL;
  process.env.SERVER_URL = origin;
  t.after(() => {
    if (previous === undefined) delete process.env.SERVER_URL;
    else process.env.SERVER_URL = previous;
  });
  const { outputFiles } = await build({
    entryPoints: [resolve(server, 'apply-workspace-sentry-fields.util.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    plugins: [shared],
    external: ['@sentry/node'],
  });
  process.env.NO_PROXY = '127.0.0.1,localhost';
  const sdk = await import('@sentry/node');
  const code = outputFiles[0].text.replaceAll(
    '"@sentry/node"',
    JSON.stringify(import.meta.resolve('@sentry/node')),
  );
  const { applyWorkspaceSentryFields } = await import(
    'data:text/javascript,' + encodeURIComponent(code)
  );
  sdk.init({
    dsn: origin.replace('://', '://public@') + '/1',
    defaultIntegrations: false,
    sendDefaultPii: false,
    transportOptions: { proxy: '' },
  });
  t.after(async () => {
    await sdk.close(1500);
  });
  applyWorkspaceSentryFields({
    workspaceId: 'test-space',
    userWorkspaceId: 'test-member',
  });
  sdk.captureMessage('node-probe');
  assert.ok(await sdk.flush(3000));
  assert.equal(received.length, 1);
  const event = JSON.parse(received[0].split('\n')[2]);
  assert.equal(event.message, 'node-probe');
  assert.equal(event.tags['crm.workspace.id'], 'test-space');
  assert.equal(event.user.id, 'test-member');
  console.log('Node SDK', sdk.SDK_VERSION);
});

const states = {
  currentUserState: 'user',
  currentWorkspaceState: 'workspace',
  currentWorkspaceMemberState: 'member',
  sentryConfigState: 'config',
};

async function bundleComponent() {
  const result = await build({
    bundle: true,
    write: false,
    jsx: 'automatic',
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    nodePaths: [resolve('node_modules')],
    stdin: {
      resolveDir: process.cwd(),
      loader: 'jsx',
      contents: `
        import { createRoot } from 'react-dom/client';
        import { flushSync } from 'react-dom';
        import * as sdk from '@sentry/react';
        import { SentryInitEffect } from '${front}/components/SentryInitEffect.tsx';
        const root = createRoot(document.body);
        window.render = (dsn, id) => {
          window.state = { config: { dsn, tracesSampleRate: 0 },
            user: id ? {id, email: 'synthetic@example.invalid'} : null,
            workspace: {id:'test-space'}, member: {id: id + '-member'} };
          flushSync(() => root.render(<SentryInitEffect/>));
        };
        window.sdk = sdk;
      `,
    },
    plugins: [
      shared,
      {
        name: 'fixture-state',
        setup(b) {
          b.onResolve({ filter: /^@\// }, ({ path }) => {
            if (path.endsWith('/getLocalReportingOptions')) {
              return {
                path: resolve(front, 'utils/getLocalReportingOptions.ts'),
              };
            }
            return { path: path.split('/').pop(), namespace: 'state' };
          });
          b.onLoad({ filter: /.*/, namespace: 'state' }, ({ path }) => ({
            contents: states[path]
              ? 'export const ' + path + ' = "' + states[path] + '";'
              : 'export const useAtomStateValue = key => window.state[key];' +
                'export const DEFAULT_SENTRY_TRACES_SAMPLE_RATE = 0;' +
                'export const SENTRY_REPLAY_IGNORE_MUTATIONS_ATTRIBUTE = "data-ignore";',
          }));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}

test('React SDK respects local destination, user changes, redirect and disable', async (t) => {
  const bundle = await bundleComponent();
  const received = [];
  let forwarded = 0;
  let redirect = false;
  const other = await listen(t, (_, res) => {
    forwarded++;
    res.end();
  });
  const origin = await listen(t, async (req, res) => {
    if (req.method === 'POST') {
      received.push({
        body: await body(req),
        cookie: req.headers.cookie,
        path: req.url,
      });
      if (redirect) res.writeHead(307, { Location: other + '/sink' });
      res.end('{}');
    } else {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><body></body>');
    }
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const unexpected = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if ([origin, other].includes(url.origin)) return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  await page.goto(origin);
  await page.addScriptTag({ content: bundle });
  console.log('React SDK', await page.evaluate(() => window.sdk.SDK_VERSION));
  const dsn = origin.replace('://', '://public@') + '/1';
  const render = (url, id) =>
    page.evaluate(
      async ([url, id]) => {
        window.render(url, id);
        await new Promise((resolve) => setTimeout(resolve, 100));
      },
      [url, id],
    );
  const capture = (name) =>
    page.evaluate(async (name) => {
      window.sdk.captureMessage(name);
      await window.sdk.flush(3000);
    }, name);
  await page.evaluate(() => {
    document.cookie = 'probe=synthetic';
  });
  await render(null, null);
  await render(other.replace('://', '://public@') + '/1', 'first');
  assert.equal(await page.evaluate(() => !!window.sdk.getClient()), false);
  await render(dsn, 'first');
  await capture('first-event');
  const event = received.find((x) =>
    x.body.includes('"message":"first-event"'),
  );
  assert.ok(event);
  assert.equal(event.cookie, undefined);
  assert.ok(event.body.includes('"id":"first"'));
  assert.ok(!event.body.includes('synthetic@example.invalid'));
  await render(dsn, 'second');
  await capture('second-event');
  assert.ok(
    received.some(
      (x) =>
        x.body.includes('"message":"second-event"') &&
        x.body.includes('"id":"second"'),
    ),
  );
  await render(dsn, null);
  assert.ok(
    !(await page.evaluate(() => window.sdk.getCurrentScope().getUser().id)),
  );
  redirect = true;
  await capture('redirect-event');
  assert.ok(
    received.some((x) => x.body.includes('"message":"redirect-event"')),
  );
  assert.equal(forwarded, 0);
  redirect = false;
  await render(null, null);
  const count = received.length;
  await capture('disabled-event');
  assert.equal(
    received.length,
    count,
    'reporting continued after removal of DSN',
  );
  await render(dsn.slice(0, -1) + '2', 'third');
  await capture('re-enabled-event');
  assert.ok(
    received.some(
      (x) =>
        x.path.startsWith('/api/2/') &&
        x.body.includes('"message":"re-enabled-event"'),
    ),
  );
  await render(dsn, 'fourth');
  await capture('switched-event');
  assert.ok(
    received.some(
      (x) =>
        x.path.startsWith('/api/1/') &&
        x.body.includes('"message":"switched-event"') &&
        x.body.includes('"id":"fourth"'),
    ),
  );
  await render(other.replace('://', '://public@') + '/2', 'fourth');
  const stopped = received.length;
  await capture('remote-rejected');
  assert.equal(received.length, stopped);
  assert.deepEqual(unexpected, []);
  assert.equal(forwarded, 0);
});
