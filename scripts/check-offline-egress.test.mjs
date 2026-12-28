// Run in a dedicated Node 24 test process. Use only synthetic data.
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import dns from 'node:dns';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { test } from 'node:test';
import { promisify } from 'node:util';

test('offline runtime blocks network requests before transport', async (context) => {
  let hits = 0;
  const listen = async () => {
    const server = createServer((request, response) => {
      hits++;
      if (request.url === '/redirect') {
        response.writeHead(302, { Location: blocked });
      }
      response.end('local');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => {
      server.closeAllConnections();
      server.close();
    });
    return server.address().port;
  };
  const port = await listen();
  const blocked = 'http://127.0.0.1:' + (await listen());
  const origin = 'http://127.0.0.1:' + port;
  process.env.NODE_PORT = String(port);
  process.env.PG_DATABASE_URL = 'postgres://db:5432/test';
  process.env.REDIS_URL = 'redis://redis:6379';
  process.env.SERVER_URL = 'https://outside.invalid';
  await import('../packages/twenty-server/src/offline-egress.ts');

  const inbound = createServer();
  inbound.listen(0, '0.0.0.0');
  await once(inbound, 'listening');
  inbound.close();

  assert.equal(await (await fetch(origin)).text(), 'local');
  for (const url of [
    blocked,
    origin + '/redirect',
    'https://outside.invalid',
    'http://[2001:db8::1]',
    'http://192.0.2.1',
  ]) {
    await assert.rejects(
      fetch(url, { signal: AbortSignal.timeout(2000) }),
      (error) => error.cause?.code === 'EACCES',
    );
  }
  assert.equal(hits, 2);
  let lookups = 0;
  const socket = connect({
    host: 'outside.invalid',
    port: 443,
    lookup() {
      lookups++;
    },
  });
  const [error] = await once(socket, 'error');
  assert.equal(error.code, 'EACCES');
  assert.equal(lookups, 0);
  for (const lookup of [
    promisify(dns.lookup),
    dns.promises.lookup,
    dns.promises.resolve4,
    (host) => new dns.promises.Resolver().resolveTxt(host),
  ]) {
    await assert.rejects(lookup('outside.invalid'), { code: 'EACCES' });
  }
  const datagram = createSocket('udp4');
  assert.throws(() => datagram.send('test', 53, '127.0.0.1'), {
    code: 'EACCES',
  });
  datagram.close();
});
