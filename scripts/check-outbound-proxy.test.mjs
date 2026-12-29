// Node 24: node --test scripts/check-outbound-proxy.test.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { registerHooks } from 'node:module';
import { createServer, request } from 'node:http';
import { test } from 'node:test';

const source = (path) => new URL(path, import.meta.url).href;
const utils = '../packages/twenty-server/src/engine/core-modules/secure-http-client/utils/';
const policy = source(utils + 'assert-outbound-proxy-environment.util.ts');
const assertion = source(utils + 'assert-outbound-host.util.ts');
const blockedHost = source('../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts');

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL === policy &&
      specifier === './assert-outbound-host.util'
    ) {
      return { url: assertion, shortCircuit: true };
    }
    if (
      context.parentURL === assertion &&
      specifier === 'twenty-shared/utils'
    ) {
      return { url: blockedHost, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const { assertOutboundProxyEnvironment } = await import(policy);
hooks.deregister();

const keys = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NPM_CONFIG_HTTP_PROXY',
  'NPM_CONFIG_HTTPS_PROXY',
  'NPM_CONFIG_PROXY',
];

test('all proxy environment aliases reject a vendor proxy before dispatch', () => {
  for (const key of keys.flatMap((key) => [key, key.toLowerCase()])) {
    for (const value of [
      'api.twenty.com:8080',
      'https://user:synthetic-secret@API.TWENTY.COM.:443',
      'http://api。twenty.dev:8080',
      'https://withtwenty.com:443',
    ]) {
      assert.throws(
        () => assertOutboundProxyEnvironment({ [key]: value }),
        (error) => error.message === 'Destination blocked by outbound policy',
        key,
      );
    }
  }
});

test('allowed proxy addresses and an empty environment remain usable', () => {
  assert.doesNotThrow(() => assertOutboundProxyEnvironment({}));
  assert.doesNotThrow(() => assertOutboundProxyEnvironment({
    HTTP_PROXY: '127.0.0.1:8080',
    https_proxy: 'https://user:synthetic-secret@proxy.internal:8443',
    ALL_PROXY: 'http://[::1]:8080',
    npm_config_proxy: 'https://twenty.com.example.invalid:443',
  }));
});

test('a shadowed or NO_PROXY-bypassed prohibited proxy fails closed', () => {
  assert.throws(
    () => assertOutboundProxyEnvironment({
      http_proxy: 'http://127.0.0.1:8080',
      HTTP_PROXY: 'https://twenty.com',
      NO_PROXY: '*',
    }),
    /Destination blocked/,
  );
});

test('malformed proxy URLs never expose credentials in errors', () => {
  assert.throws(
    () => assertOutboundProxyEnvironment({
      HTTPS_PROXY: 'http://user:synthetic-secret@',
    }),
    (error) => error.message === 'Invalid outbound proxy configuration',
  );
});

test('local receiver sees no request on a prohibited environment', async (t) => {
  const paths = [];
  const receiver = createServer((req, res) => {
    paths.push(req.url);
    res.end('fixture');
  });
  receiver.listen(0, '127.0.0.1');
  await once(receiver, 'listening');
  t.after(() => new Promise((resolve) => receiver.close(resolve)));
  const local = 'http://127.0.0.1:' + receiver.address().port;

  // The fixture never forwards traffic; it models the pre-dispatch guard
  // without substituting a claim that Axios or the CRM server ran.
  const dispatch = async (env) => {
    assertOutboundProxyEnvironment(env);
    return new Promise((resolve, reject) => {
      const req = request(local, { path: 'http://registry.invalid/-/v1/search' }, (res) => {
        res.resume();
        res.on('end', resolve);
        res.on('error', reject);
      });
      req.on('error', reject);
      req.end();
    });
  };

  await assert.rejects(
    dispatch({ HTTP_PROXY: local, ALL_PROXY: 'https://twenty.com' }),
    /Destination blocked/,
  );
  assert.deepEqual(paths, []);
  await dispatch({ HTTP_PROXY: local });
  assert.deepEqual(paths, ['http://registry.invalid/-/v1/search']);
});
