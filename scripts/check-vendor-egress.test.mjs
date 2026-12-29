// Node 24. A controlled resolver maps all permitted service fixtures to loopback.
import assert from 'node:assert/strict';
import dns from 'node:dns';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

test('configured services pass without enrollment, upstream names stop before lookup', async (context) => {
  const hooks = registerHooks({
    resolve(name, options, next) {
      if (name === 'twenty-shared/utils') {
        return {
          url: new URL(
            '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts',
            import.meta.url,
          ).href,
          shortCircuit: true,
        };
      }
      return next(name, options);
    },
  });
  await import('../packages/twenty-server/src/block-upstream-hosts.ts');
  hooks.deregister();

  const hits = [];
  const server = createServer((req, res) => {
    hits.push(req.headers.host.split(':')[0]);
    res.end('accepted');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => server.close());
  const lookups = [];
  const send = (hostname) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname,
          port: server.address().port,
          agent: false,
          method: 'POST',
          family: 4,
          lookup(name, options, callback) {
            lookups.push(name);
            callback(null, '127.0.0.1', 4);
          },
        },
        (res) => {
          let data = '';
          res.on('data', (part) => (data += part));
          res.on('end', () => resolve(data));
        },
      );
      req.on('error', reject);
      req.end('synthetic');
    });

  const allowed = [
    'sms.example.invalid',
    'tapi.bale.ai',
    'api.telegram.org',
    'api.customer.invalid',
    'twenty.com.customer.invalid',
  ];
  for (const name of allowed) {
    assert.equal(await send(name), 'accepted');
  }
  for (const name of [
    'twenty.com',
    'Api.Twenty.Com.',
    'twenty.dev',
    'twenty-telemetry.com',
    'cdn.twenty-main.com',
    'twentyhq.workers.dev',
  ]) {
    await assert.rejects(send(name), { code: 'EACCES' });
  }
  assert.deepEqual(lookups, allowed);
  assert.deepEqual(hits, allowed);
  // Never perform a real query, even if the guard is accidentally removed.
  const resolver = new dns.promises.Resolver();
  resolver.setServers(['127.0.0.1:1']);
  await assert.rejects(resolver.resolve4('cdn.twenty.com'), { code: 'EACCES' });
});
