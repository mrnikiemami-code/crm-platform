// Node 24; proxy and receiver are exclusively loopback. No forwarding is allowed.
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { promisify } from 'node:util';

const guard = new URL('../packages/twenty-server/src/block-upstream-hosts.ts', import.meta.url);
const policy = new URL('../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts', import.meta.url);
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
    res.end('accepted');
  });
  server.on('connect', (req, socket) => {
    hits.push(['CONNECT', req.url]);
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
  for (const path of ['http://api.customer.invalid/normal', 'http://twenty.com.customer.invalid/normal']) {
    assert.equal(await send(http, 'get', { ...options, path }), 'accepted');
  }
  const accepted = [...hits];
  for (const [transport, method, args] of [
    [http, 'get', [{ ...options, path: 'http://Api.Twenty.Com./synthetic' }]],
    [http, 'request', [url, { method: 'CONNECT', path: 'cdn.twenty.com:443' }]],
    [https, 'request', [{ ...options, method: 'CONNECT', path: 'api.twenty.dev:443' }]],
    [http, 'request', [url, { path: 'http://twentyhq.workers.dev/synthetic' }]],
  ]) {
    await assert.rejects(send(transport, method, ...args), { code: 'EACCES' });
  }
  assert.deepEqual(hits, accepted);
});

test('native fetch rejects an initial vendor target even with Node environment proxy', async (t) => {
  const { hits, url } = await listen(t);
  const child = `
    import assert from 'node:assert/strict';
    import { registerHooks } from 'node:module';
    const h=registerHooks({resolve(n,c,next){return n==='twenty-shared/utils'?{url:${JSON.stringify(policy.href)},shortCircuit:true}:next(n,c)}});
    await import(${JSON.stringify(guard.href)}); h.deregister();
    await assert.rejects(fetch(new Request('http://cdn.twenty.com/synthetic')), {code:'EACCES'});
    console.log('blocked');
  `;
  const result = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', child], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_USE_ENV_PROXY: '1', HTTP_PROXY: url.href, HTTPS_PROXY: url.href, NO_PROXY: '' },
    timeout: 10000,
  });
  assert.match(result.stdout, /blocked/);
  assert.deepEqual(hits, []);
});
