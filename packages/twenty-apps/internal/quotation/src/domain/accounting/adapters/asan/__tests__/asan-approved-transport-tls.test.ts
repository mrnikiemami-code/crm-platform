import { readFileSync } from 'node:fs';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer, request as httpsRequest, type RequestOptions, type Server } from 'node:https';
import { type AddressInfo } from 'node:net';
import { type TLSSocket } from 'node:tls';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApprovedAsanReadTransport, type AsanHttpsRequest } from 'src/domain/accounting/adapters/asan/asan-approved-transport';
import { readBoundedResponseText } from 'src/domain/accounting/adapters/asan/asan-http-adapter';

// Test-only CA whose private key was discarded after signing the two leaf certificates.
const tls = (name: string) => readFileSync(new URL(`./fixtures/tls/${name}`, import.meta.url));
const TEST_CA = tls('test-ca.pem');
const PINNED_IPV4 = '93.184.216.34';
const binding = { connectionId: 'connection-a', baseUrl: 'https://asan.fixture.test/api', ipv4: PINNED_IPV4 };
const STORES = `${binding.baseUrl}/Stores/GetStores`;

type Fixture = {
  server: Server;
  port: number;
  requests: { method: string; url: string; headers: IncomingMessage['headers']; servername: string }[];
  handle: (request: IncomingMessage, response: ServerResponse) => void;
};

const startFixture = async (certificate: string): Promise<Fixture> => {
  const fixture = { requests: [], handle: () => undefined } as unknown as Fixture;
  fixture.server = createServer({ cert: tls(`${certificate}.pem`), key: tls(`${certificate}.key`) }, (request, response) => {
    fixture.requests.push({ method: request.method ?? '', url: request.url ?? '', headers: request.headers,
      servername: String((request.socket as TLSSocket).servername) });
    fixture.handle(request, response);
  });
  await new Promise<void>((resolve) => fixture.server.listen(0, '127.0.0.1', resolve));
  fixture.port = (fixture.server.address() as AddressInfo).port;
  return fixture;
};

const captured: RequestOptions[] = [];
// Routes the pinned socket to a loopback fixture. Production options are passed through
// unchanged apart from the destination and the test trust anchor.
const routeTo = (fixture: Fixture, trust: Buffer | null = TEST_CA): AsanHttpsRequest => (options, callback) => {
  captured.push(options);
  return httpsRequest({ ...options, hostname: '127.0.0.1', port: fixture.port, ...(trust === null ? {} : { ca: trust }) }, callback);
};
const get = { method: 'GET', headers: { Accept: 'application/json', Authorization: 'Bearer fixture-token' } };

let approved: Fixture;
let otherHost: Fixture;

beforeAll(async () => {
  approved = await startFixture('approved');
  otherHost = await startFixture('other-host');
});
afterAll(() => {
  for (const fixture of [approved, otherHost]) {
    fixture.server.closeAllConnections();
    fixture.server.close();
  }
});
beforeEach(() => {
  captured.length = 0;
  for (const fixture of [approved, otherHost]) {
    fixture.requests.length = 0;
    fixture.handle = (_request, response) => response.writeHead(200, { 'Content-Type': 'application/json' }).end('[]');
  }
});

describe('approved Asan read transport over real TLS', () => {
  it('connects only to the pinned address, with SNI and certificate validation for the approved hostname', async () => {
    const response = await createApprovedAsanReadTransport(binding, { request: routeTo(approved) })(STORES, get);
    expect(await readBoundedResponseText(response, 1024)).toEqual({ ok: true, value: '[]' });
    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({ hostname: PINNED_IPV4, family: 4, port: 443, servername: 'asan.fixture.test',
      rejectUnauthorized: true, agent: false, method: 'GET', path: '/api/Stores/GetStores' });
    expect(captured[0]).not.toHaveProperty('ca');
    expect(approved.requests).toHaveLength(1);
    expect(approved.requests[0].servername).toBe('asan.fixture.test');
    expect(approved.requests[0].headers.host).toBe('asan.fixture.test');
    expect(approved.requests[0].headers['accept-encoding']).toBe('identity');
    expect(Object.keys(approved.requests[0].headers).sort()).toEqual(['accept', 'accept-encoding', 'authorization', 'connection', 'host']);
  });

  it('refuses a certificate issued for another host and an untrusted certificate', async () => {
    await expect(createApprovedAsanReadTransport(binding, { request: routeTo(otherHost) })(STORES, get))
      .rejects.toMatchObject({ code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
    await expect(createApprovedAsanReadTransport(binding, { request: routeTo(approved, null) })(STORES, get))
      .rejects.toThrow(/certificate/i);
    expect(otherHost.requests).toHaveLength(0);
    expect(approved.requests).toHaveLength(0);
  });

  it('never follows a redirect, so no second request is made', async () => {
    approved.handle = (_request, response) =>
      response.writeHead(302, { Location: 'https://asan.fixture.test/api/Stores/GetStores?again=1' }).end();
    const response = await createApprovedAsanReadTransport(binding, { request: routeTo(approved) })(STORES, get);
    expect(response).toMatchObject({ ok: false, status: 302 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(captured).toHaveLength(1);
    expect(approved.requests).toHaveLength(1);
  });

  it('applies the deadline to the response stream, not only to the headers', async () => {
    approved.handle = (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.write('[');
    };
    const transport = createApprovedAsanReadTransport(binding, { request: routeTo(approved), deadlineMs: 300 });
    const startedAt = Date.now();
    const response = await transport(STORES, get);
    expect(await readBoundedResponseText(response, 1024)).toMatchObject({ ok: false, refusal: { code: 'INVALID_RESPONSE' } });
    expect(Date.now() - startedAt).toBeLessThan(5_000);

    approved.handle = () => undefined;
    await expect(transport(STORES, get)).rejects.toMatchObject({ name: expect.stringMatching(/TimeoutError|AbortError/) });
  });

  it('stops reading at the byte ceiling, whether or not the length is declared', async () => {
    approved.handle = (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      for (let chunk = 0; chunk < 4; chunk += 1) response.write('x'.repeat(1024));
      response.end();
    };
    const transport = createApprovedAsanReadTransport(binding, { request: routeTo(approved) });
    expect(await readBoundedResponseText(await transport(STORES, get), 1500))
      .toMatchObject({ ok: false, refusal: { code: 'REMOTE_DATASET_TOO_LARGE' } });
    approved.handle = (_request, response) =>
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '4096' }).end('x'.repeat(4096));
    expect(await readBoundedResponseText(await transport(STORES, get), 1500))
      .toMatchObject({ ok: false, refusal: { code: 'REMOTE_DATASET_TOO_LARGE', detail: expect.stringContaining('declared') } });
  });

  it('refuses an encoded response', async () => {
    approved.handle = (_request, response) =>
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' }).end('[]');
    await expect(createApprovedAsanReadTransport(binding, { request: routeTo(approved) })(STORES, get))
      .rejects.toThrow('encoding not allowed');
  });

  it('opens no socket for a wrong host, route, body, method or header', async () => {
    const transport = createApprovedAsanReadTransport(binding, { request: routeTo(approved) });
    for (const [url, init] of [
      ['https://other.fixture.test/api/Stores/GetStores', get],
      [`${binding.baseUrl}/PishFactors/RegisterPishFactor`, { ...get, method: 'POST', body: '{}' }],
      [`${binding.baseUrl}/PishFactorsNew/LastCustomerPishFactors`, { ...get, method: 'POST', body: '{"Count":1,"CustomerCode":1,"x":1}' }],
      [STORES, { ...get, method: 'DELETE' }],
      [STORES, { ...get, body: '{}' }],
      [STORES, { ...get, headers: { ...get.headers, 'X-Forwarded-For': '10.0.0.1' } }],
    ] as const) {
      await expect(transport(url, { ...init, headers: { ...init.headers } })).rejects.toThrow('not allowed');
    }
    expect(captured).toHaveLength(0);
    expect(approved.requests).toHaveLength(0);
  });
});
