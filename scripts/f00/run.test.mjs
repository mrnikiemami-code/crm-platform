import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnose, runEach, summarize } from './run.mjs';
import { phases } from '../check-crm-release.cjs';

test('every release scenario has an independent check; none can approve a release', () => {
  const rows = summarize({});
  assert.equal(rows.length, 16);
  assert.deepEqual(
    rows.map((x) => x.name),
    phases,
  );
  const results = {};
  for (const row of rows) {
    assert.ok(row.checks.length, row.name);
    for (const check of row.checks) results[check] = { state: 'OK' };
  }
  for (const row of summarize(results)) {
    assert.equal(row.component, 'OK');
    assert.equal(row.acceptance, 'UNVERIFIED');
  }
});

test('persist after each result, even after an exception or unavailable tool', () => {
  const snapshots = [];
  const results = runEach(
    ['bad', 'absent', 'next'],
    (id) => {
      if (id === 'bad') throw Error('fixture secret');
      return { state: id === 'absent' ? 'UNAVAILABLE' : 'OK' };
    },
    (all) => snapshots.push(JSON.stringify(all)),
  );
  assert.equal(results.bad.state, 'FAIL');
  assert.equal(results.next.state, 'OK');
  assert.equal(snapshots.length, 3);
  assert.ok(!snapshots.join('').includes('fixture secret'));
  assert.equal(Object.keys(JSON.parse(snapshots[0])).length, 1);
});

test('one SMS provider cannot hide another failure', () => {
  const sms = (other) =>
    summarize({
      kavenegar: { state: 'OK' },
      razpayamak: { state: other },
    }).find((x) => x.name === 'sms').component;
  assert.equal(sms('FAIL'), 'FAIL');
  assert.equal(sms('UNAVAILABLE'), 'PARTIAL');
});
test('missing tools, stalled process and assertion failures stay distinct', () => {
  assert.equal(
    diagnose({ text: 'ERR_MODULE_NOT_FOUND' }),
    'MISSING_DEPENDENCY',
  );
  assert.equal(diagnose({ problem: 'ETIMEDOUT' }), 'TIMEOUT');
  assert.equal(diagnose({ text: 'AssertionError' }), 'CHECK_FAILED');
});

test('all five anonymous probes stay local and reject redirects', async (t) => {
  const base = 'http://127.0.0.1:17408';
  const docs = {
    '/healthz': 'ok',
    '/manifest.json': JSON.stringify({ display: 'standalone' }),
    '/crm-sw.js': 'offlineDocument',
    '/.well-known/oauth-authorization-server': JSON.stringify({
      issuer: base,
      authorization_endpoint: base + '/authorize',
      token_endpoint: base + '/token',
      code_challenge_methods_supported: ['S256'],
    }),
    '/mcp': 'no',
  };
  let result;
  t.mock.method(console, 'log', (r) => {
    result = JSON.parse(r);
  });
  for (const failure of [false, true]) {
    const calls = [];
    const fetchMock = t.mock.method(globalThis, 'fetch', async (url, opts) => {
      const { origin, pathname } = new URL(url);
      assert.equal(origin, base);
      assert.equal(opts.redirect, 'manual');
      assert.ok(!opts.headers?.authorization);
      calls.push(pathname);
      return new Response(docs[pathname], {
        status: failure ? 302 : pathname === '/mcp' ? 401 : 200,
        headers: {
          'content-type': 'application/javascript',
          'www-authenticate': 'Bearer',
        },
      });
    });
    await import('./probe.mjs?redirect=' + failure);
    fetchMock.mock.restore();
    assert.deepEqual(calls, Object.keys(docs));
    assert.equal(Object.keys(result).length, 5);
    assert.ok(
      Object.values(result).every((x) => x.state === (failure ? 'FAIL' : 'OK')),
    );
  }
});
