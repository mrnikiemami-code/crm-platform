// Node 24; proxy and receiver are exclusively loopback. No forwarding is allowed.
import assert from 'node:assert/strict';
import http from 'node:http';
import { connect } from 'node:net';
import https from 'node:https';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { promisify } from 'node:util';

const guard = new URL(
  '../packages/twenty-server/src/block-upstream-hosts.ts',
  import.meta.url,
);
const policy = new URL(
  '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts',
  import.meta.url,
);
const hooks = registerHooks({
  resolve(name, options, next) {
    if (name === 'twenty-shared/utils') {
      return { url: policy.href, shortCircuit: true };
    }
    return next(name, options);
  },
});
await import(guard.href);
hooks.deregister();

async function listen(t) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push([req.method, req.url]);
    if (req.url.endsWith('/echo')) {
      let data = '';
      req.on('data', (part) => {
        data += part;
      });
      req.on('end', () => res.end(req.headers['x-probe'] + ':' + data));
      return;
    }
    if (req.url.endsWith('/forbidden')) {
      res.writeHead(302, { Location: 'http://cdn.twenty.com/second' });
    } else if (req.url.endsWith('/permitted')) {
      res.writeHead(302, { Location: 'http://other.example.com/second' });
    }
    res.end('accepted');
  });
  server.on('connect', (req, socket) => {
    hits.push(['CONNECT', req.url]);
    if (['crm.example.com:80', 'other.example.com:80'].includes(req.url)) {
      const upstream = connect(server.address().port, '127.0.0.1', () => {
        socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
        upstream.pipe(socket).pipe(upstream);
      });
      socket.on('error', () => upstream.destroy());
      upstream.on('error', () => socket.destroy());
      return;
    }
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { hits, url: new URL(`http://127.0.0.1:${server.address().port}`) };
}

function send(transport, method, ...args) {
  return new Promise((resolve, reject) => {
    const req = transport[method](...args, (res) => {
      res.setEncoding('utf8');
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve(body));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('connect', (res, socket) => {
      socket.destroy();
      reject(new Error(`Proxy received CONNECT: ${res.statusCode}`));
    });
    if (method === 'request') req.end();
  });
}

test('raw HTTP checks effective proxy targets before the proxy receives a request', async (t) => {
  const { hits, url } = await listen(t);
  const options = { hostname: url.hostname, port: url.port, agent: false };
  assert.equal(await send(http, 'get', url), 'accepted');
  for (const path of [
    'http://api.customer.invalid/normal',
    'http://twenty.com.customer.invalid/normal',
  ]) {
    assert.equal(await send(http, 'get', { ...options, path }), 'accepted');
  }
  const accepted = [...hits];
  for (const [transport, method, args] of [
    [http, 'get', [{ ...options, path: 'http://Api.Twenty.Com./synthetic' }]],
    [http, 'request', [url, { method: 'CONNECT', path: 'cdn.twenty.com:443' }]],
    [
      https,
      'request',
      [{ ...options, method: 'CONNECT', path: 'api.twenty.dev:443' }],
    ],
    [http, 'request', [url, { path: 'http://twentyhq.workers.dev/synthetic' }]],
  ]) {
    await assert.rejects(send(transport, method, ...args), { code: 'EACCES' });
  }
  assert.deepEqual(hits, accepted);
});

const childGuard = new URL(
  '../packages/twenty-server/src/engine/core-modules/application/application-package/constants/yarn-engine/.yarn/check-destination.cjs',
  import.meta.url,
);
for (const context of ['server', 'yarn', 'logic-function']) {
  test(`native fetch checks initial and redirected targets through proxy: ${context}`, async (t) => {
    const { hits, url } = await listen(t);
    const child = `
    import assert from 'node:assert/strict';
    import { registerHooks } from 'node:module';
    const h=registerHooks({resolve(n,c,next){return n==='twenty-shared/utils'?{url:${JSON.stringify(policy.href)},shortCircuit:true}:next(n,c)}});
    await import(${JSON.stringify(context === 'server' ? guard.href : childGuard.href)}); h.deregister();
    const expected = process.env.CRM_OUTBOUND_POLICY_CONTEXT === 'yarn' ? 'ERR_CRM_YARN_DESTINATION' : 'EACCES';
    await assert.rejects(fetch(new Request('http://cdn.twenty.com/synthetic')), {code:expected});
    await assert.rejects(fetch('http://crm.example.com/forbidden'), e => e.cause?.code === expected);
    const res = await fetch('http://crm.example.com/permitted', {headers:{'X-Probe':'ok'}});
    assert.equal(await res.text(), 'accepted');
    assert.equal(res.redirected, true);
    console.log('blocked');
  `;
    const result = await promisify(execFile)(
      process.execPath,
      ['--input-type=module', '-e', child],
      {
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          CRM_OUTBOUND_POLICY_CONTEXT: context,
          CRM_YARN_BLOCKED_DOMAINS: JSON.stringify(['twenty.com']),
          NODE_USE_ENV_PROXY: '1',
          HTTP_PROXY: url.href,
          HTTPS_PROXY: url.href,
          NO_PROXY: '',
        },
        timeout: 10000,
      },
    );
    assert.match(result.stdout, /blocked/);
    assert.deepEqual(
      hits
        .filter(([method]) => method === 'GET')
        .map(([, path]) => new URL(path, 'http://loopback.invalid').pathname),
      ['/forbidden', '/permitted', '/second'],
    );
    assert.equal(
      hits.some(([, path]) => path.includes('twenty.com')),
      false,
    );
  });
}

test('independent requests retain init, abort and custom dispatcher behavior', async (t) => {
  const { url, hits } = await listen(t);
  const init = Object.freeze({
    method: 'POST',
    body: 'crm',
    headers: { 'X-Probe': 'ok' },
  });
  const response = await fetch(new URL('/echo', url), init);
  assert.equal(await response.text(), 'ok:crm');
  await assert.rejects(fetch(url, { signal: AbortSignal.abort() }), {
    name: 'AbortError',
  });
  const calls = [];
  const dispatcher = {
    dispatch(opts) {
      calls.push(String(opts.origin));
      throw new Error('synthetic dispatcher');
    },
  };
  await assert.rejects(
    fetch(url, { dispatcher }),
    (e) => e.cause?.message === 'synthetic dispatcher',
  );
  assert.deepEqual(calls, [url.origin]);
  assert.equal(hits.length, 1);
});
