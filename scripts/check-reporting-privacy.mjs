// Run from the repository root with Node 24. No dependencies or external traffic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { once } from 'node:events';
import { test } from 'node:test';

const shared = '../packages/twenty-shared/src/utils/';
const source = (path) => new URL(path, import.meta.url).href;
const endpoint = source(shared + 'isLocalReportingEndpoint.ts');
const host = source(shared + 'isBlockedOutboundHost.ts');
const display = source(shared + 'getMarketplaceDisplayLinks.ts');
const browser = source('../packages/twenty-front/src/modules/error-handler/utils/getLocalReportingOptions.ts');

const registry = source('../packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/get-registry-website-url.util.ts');
const serverFields = source('../packages/twenty-server/src/engine/core-modules/sentry/utils/apply-workspace-sentry-fields.util.ts');
// Record SDK writes without loading Sentry or sending any event.
const recorder = 'data:text/javascript,' + encodeURIComponent(`
  let options;
  export const calls = [];
  export const configure = value => { options = value; calls.length = 0; };
  export const getClient = () => options && ({ getOptions: () => options });
  export const setUser = value => calls.push(['user', value]);
  export const setTag = (key, value) => calls.push([key, value]);
  export const setContext = (key, value) => calls.push([key, value]);
`);

// Load the actual TypeScript utilities without loading the workspace barrel.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'twenty-shared/utils' && context.parentURL === registry) {
      return { url: display, shortCircuit: true };
    }
    if (specifier === '@sentry/node' && context.parentURL === serverFields) {
      return { url: recorder, shortCircuit: true };
    }
    if (specifier === 'twenty-shared/utils' &&
      [browser, serverFields].includes(context.parentURL)) {
      return { url: endpoint, shortCircuit: true };
    }
    if (specifier === './isBlockedOutboundHost' && [endpoint, display].includes(context.parentURL)) {
      return { url: host, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (![browser, endpoint, host, display, serverFields, registry].includes(url)) return next(url, context);
    return {
      format: 'module',
      source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')),
      shortCircuit: true,
    };
  },
});
const { getLocalReportingOptions } = await import(browser);
const { isBlockedOutboundHost } = await import(host);
const { applyWorkspaceSentryFields } = await import(serverFields);
const { configure, calls } = await import(recorder);
const { getRegistryWebsiteUrl } = await import(registry);
hooks.deregister();

const origin = 'https://crm.example:8443';
const options = getLocalReportingOptions('https://public@crm.example:8443/1', origin);

test('local reporting excludes cookies and default personal data', () => {
  assert.equal(options.sendDefaultPii, false);
  assert.equal(options.transportOptions.fetchOptions.credentials, 'omit');
  assert.equal(options.transportOptions.fetchOptions.mode, 'same-origin');
});

for (const dsn of [undefined, '', 'invalid', 'https://crm.example/1',
  'http://crm.example:8443/1', 'https://crm.example:8443@other.example/1']) {
  test('rejects missing or mismatched endpoint: ' + dsn, () => {
    assert.equal(getLocalReportingOptions(dsn, origin), null);
  });
}

test('trace headers match only the exact installation origin', () => {
  const [target] = options.tracePropagationTargets;
  assert.ok(target.test(origin + '/graphql'));
  for (const url of ['https://crmxexample:8443/', origin + '0/', origin + '@other.example/',
    'https://other.example/?next=' + origin + '/', 'http://localhost:3001/']) {
    assert.equal(target.test(url), false);
  }
});

for (const domain of ['twenty.com', 'twenty.dev', 'withtwenty.com',
  'twenty-telemetry.com', 'twenty-companies.com', 'twenty-icons.com',
  'twenty-help-search.com', 'twentyhq.github.io', 'twenty-main.com', 'twentyhq.workers.dev']) {
  test('blocked reporting origin: ' + domain, () => {
    const base = 'https://api.' + domain;
    assert.equal(getLocalReportingOptions(base + '/1', base), null);
    assert.equal(isBlockedOutboundHost('API。' + domain.toUpperCase() + '.:443'), true);
    assert.equal(isBlockedOutboundHost(domain + '.example.org'), false);
  });
}

const listen = async (t, handler) => {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port;
};

test('a local POST succeeds but a 307 never forwards the body', async (t) => {
  let forwarded = 0;
  const second = await listen(t, (_, res) => {
    forwarded++;
    res.end();
  });
  const paths = [];
  const first = await listen(t, (req, res) => {
    paths.push(req.url);
    req.resume();
    if (req.url === '/redirect') res.writeHead(307, { Location: second });
    res.end();
  });
  const local = getLocalReportingOptions(first + '/1', first);
  const init = {
    ...local.transportOptions.fetchOptions,
    method: 'POST',
    body: 'synthetic-event',
  };
  const response = await fetch(first + '/event', init);
  assert.equal(response.status, 200);
  await response.text();
  await assert.rejects(fetch(first + '/redirect', init), TypeError);
  assert.deepEqual(paths, ['/event', '/redirect']);
  assert.equal(forwarded, 0);
});

test('server scopes accept identifiers only for an active local client', (t) => {
  const previous = process.env.SERVER_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.SERVER_URL;
    else process.env.SERVER_URL = previous;
  });
  process.env.SERVER_URL = origin;
  const dsn = origin + '/1';
  const fields = { workspaceId: 'workspace', userWorkspaceId: 'member' };
  for (const client of [undefined, {}, { dsn: '' }, { dsn, enabled: false },
    { dsn: 'https://other.example/1' }, { dsn, tunnel: 'https://other.example/report' }]) {
    configure(client);
    applyWorkspaceSentryFields(fields);
    assert.deepEqual(calls, []);
  }
  configure({ dsn });
  applyWorkspaceSentryFields(fields);
  assert.deepEqual(calls, [
    ['user', { id: 'member' }],
    ['crm.workspace.id', 'workspace'],
    ['crm.user_workspace.id', 'member'],
    ['crm', { workspace_id: 'workspace', user_workspace_id: 'member' }],
  ]);
});

test('registry links reject blocked hosts and unsafe URL forms', () => {
  const safe = 'https://packages.example/app';
  for (const link of ['https://api.twenty.com./app', 'https://twenty.dev',
    'javascript:void(0)', 'https://user:pass@example.org/', '/relative', 'invalid']) {
    assert.equal(getRegistryWebsiteUrl(link, safe), safe);
    assert.equal(getRegistryWebsiteUrl(undefined, link), undefined);
  }
  assert.equal(getRegistryWebsiteUrl(safe, 'https://example.org/'), safe);
  assert.equal(getRegistryWebsiteUrl(), undefined);
});
