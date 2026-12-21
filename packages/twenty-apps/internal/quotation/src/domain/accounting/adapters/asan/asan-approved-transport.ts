import { type ClientRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { checkServerIdentity } from 'node:tls';

import { isExactAsanPositiveLong } from 'src/domain/accounting/adapters/asan/asan-customer-finance';
import { normalizeIranMobile } from 'src/domain/accounting/party-identity';
import { ASAN_ENDPOINTS } from 'src/domain/accounting/adapters/asan/asan-endpoints';
import { type AsanFetch } from 'src/domain/accounting/adapters/asan/asan-http-adapter';

// Workspace-scoped, exact destination binding. No ambient DNS, redirects, or proxy
// discovery. The initial rollout supports an explicitly pinned public IPv4 HTTPS
// gateway only; private-network egress requires a separately reviewed server policy.
// The pin is configured by an authorized operator, not supplied by an action body.
export type AsanReadBinding = {
  connectionId: string;
  baseUrl: string;
  ipv4: string;
};

export const isPublicAsanIpv4 = (address: string): boolean => {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) ||
      (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
};

const cleanBase = (raw: string): URL | null => {
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' && url.username === '' && url.password === '' &&
      url.search === '' && url.hash === '' && isIP(url.hostname) === 0 &&
      !url.hostname.endsWith('.') && !url.pathname.includes('%')
      ? url : null;
  } catch { return null; }
};

const normalizeBase = (raw: string): string | null => {
  const url = cleanBase(raw);
  return url === null ? null : url.href.replace(/\/+$/, '');
};

export const matchesAsanReadBinding = (binding: AsanReadBinding, connectionId: string, baseUrl: string): boolean => {
  const expected = normalizeBase(binding.baseUrl);
  return binding.connectionId !== '' && binding.connectionId === connectionId &&
    expected !== null && expected === normalizeBase(baseUrl) && isPublicAsanIpv4(binding.ipv4);
};

// This is a read-only rollout gate, not an HTTP-method heuristic: the vendor also
// documents a mutating GET. Every permitted route is enumerated explicitly.
const noQueryRoutes = new Set<string>([
  ASAN_ENDPOINTS.allProducts, ASAN_ENDPOINTS.allCustomers,
  ASAN_ENDPOINTS.allProductPrices, ASAN_ENDPOINTS.stores,
]);

const intInRange = (value: string | null, max: bigint): boolean =>
  isExactAsanPositiveLong(value) && BigInt(value) <= max;

const exactQuery = (query: URLSearchParams, names: readonly string[]): boolean => {
  const keys = Array.from(query.keys());
  return keys.length === names.length && new Set(keys).size === names.length &&
    names.every((name) => query.has(name));
};

const validReadQuery = (route: string, q: URLSearchParams): boolean => {
  if (noQueryRoutes.has(route)) return exactQuery(q, []);
  switch (route) {
    case ASAN_ENDPOINTS.lastProducts:
    case ASAN_ENDPOINTS.lastPishFactors:
      return exactQuery(q, ['Count']) && intInRange(q.get('Count'), 100n);
    case ASAN_ENDPOINTS.oneProduct:
    case ASAN_ENDPOINTS.oneProductWithoutSerial:
      return exactQuery(q, ['ProductCode']) && isExactAsanPositiveLong(q.get('ProductCode'));
    case ASAN_ENDPOINTS.oneCustomer:
      return exactQuery(q, ['CustomerCode']) && isExactAsanPositiveLong(q.get('CustomerCode'));
    case ASAN_ENDPOINTS.customerByNationalCode:
      return exactQuery(q, ['NationalCode']) && /^[0-9]{10,11}$/.test(q.get('NationalCode') ?? '');
    case ASAN_ENDPOINTS.customerByMobile:
      return exactQuery(q, ['Mobile']) && normalizeIranMobile(q.get('Mobile')) !== null;
    case ASAN_ENDPOINTS.stockProductByStore:
      return exactQuery(q, ['ProductCode', 'StoreID']) &&
        intInRange(q.get('ProductCode'), 2147483647n) && intInRange(q.get('StoreID'), 2147483647n);
    default:
      return false;
  }
};

export const isApprovedAsanRead = (binding: AsanReadBinding, input: string, method: string, body?: string): boolean => {
  const base = cleanBase(binding.baseUrl);
  if (base === null || binding.connectionId.trim() === '' || !['GET', 'POST'].includes(method) || !isPublicAsanIpv4(binding.ipv4) || input.length > 2048) return false;
  try {
    const url = new URL(input);
    const prefix = base.pathname.replace(/\/+$/, '') + '/';
    const route = url.pathname.slice(prefix.length);
    if (method === 'POST') {
      // Guide p.8: one exact read-only POST, SendPishFactorParameter.
      // Do not allow query overrides, extra keys, duplicate JSON keys, unsafe
      // numeric identities, alternate path, or an arbitrary request body.
      if (url.origin !== base.origin || url.username || url.password || url.hash ||
          !url.pathname.startsWith(prefix) || route !== ASAN_ENDPOINTS.lastCustomerPishFactors ||
          url.search !== '' || typeof body !== 'string' || body.length > 128) return false;
      const value = JSON.parse(body);
      return value !== null && typeof value === 'object' && !Array.isArray(value) &&
        Number.isSafeInteger(value.Count) && value.Count >= 1 && value.Count <= 100 &&
        Number.isSafeInteger(value.CustomerCode) && value.CustomerCode > 0 &&
        body === JSON.stringify({ Count: value.Count, CustomerCode: value.CustomerCode });
    }
    if (body !== undefined) return false;
    // A Cardex read is never an unbounded customer-wide/all-customer query.
    // Its three parameters and the exact <=93-day UTC tick range are mandatory.
    const isBoundedCardex = route === ASAN_ENDPOINTS.customerCardex && (() => {
      const q = url.searchParams;
      const keys = Array.from(q.keys());
      const from = q.get('FromDate');
      const to = q.get('ToDate');
      if (keys.length !== 3 || new Set(keys).size !== 3 ||
          !isExactAsanPositiveLong(q.get('CustomerCode')) ||
          !isExactAsanPositiveLong(from) || !isExactAsanPositiveLong(to)) return false;
      const start = BigInt(from), end = BigInt(to);
      return start >= 621355968000000000n && end >= start &&
        end - start < 93n * 864000000000n && end <= 3155378975999999999n;
    })();
    return url.origin === base.origin && url.username === '' && url.password === '' &&
      url.hash === '' && url.pathname.startsWith(prefix) &&
      (validReadQuery(route, url.searchParams) || isBoundedCardex);
  } catch { return false; }
};

const READ_DEADLINE_MS = 15_000;

export type AsanHttpsRequest = (
  options: RequestOptions,
  callback: (response: IncomingMessage) => void,
) => ClientRequest;

// Test seam only: a TLS fixture receives the exact production options. The deadline can
// only shrink, and no option here can change the pin, SNI or certificate validation.
export type AsanReadTransportTestSeam = {
  request?: AsanHttpsRequest;
  deadlineMs?: number;
};

export const createApprovedAsanReadTransport = (
  binding: AsanReadBinding,
  seam: AsanReadTransportTestSeam = {},
): AsanFetch => {
  // Snapshot the attested destination; callers cannot change the pin on an existing transport.
  const approvedBinding = Object.freeze({ ...binding });
  const request = seam.request ?? httpsRequest;
  const deadlineMs = Math.min(seam.deadlineMs ?? READ_DEADLINE_MS, READ_DEADLINE_MS);
  return async (input, init) => {
    if (!isApprovedAsanRead(approvedBinding, input, init.method, init.body)) {
      throw new Error('Accounting request not allowed by read-only destination policy');
    }
    const url = new URL(input);
    // Never forward caller-controlled Host, routing, framing, proxy, or cookie headers.
    const headers: Record<string, string> = { Accept: 'application/json', Host: url.host, 'Accept-Encoding': 'identity' };
    const seenHeaders = new Set<string>();
    for (const [name, value] of Object.entries(init.headers)) {
      const key = name.toLowerCase();
      if (seenHeaders.has(key)) throw new Error('Accounting request not allowed by header policy');
      seenHeaders.add(key);
      if (key === 'accept' && value === 'application/json') continue;
      if (key === 'content-type' && value === 'application/json' && init.body !== undefined) continue;
      if (key === 'authorization' && /^Bearer [^\s\r\n]+$/.test(value) && value.length <= 8192) {
        headers.Authorization = value;
        continue;
      }
      throw new Error('Accounting request not allowed by header policy');
    }
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(init.body, 'utf8'));
    }
    const deadline = AbortSignal.timeout(deadlineMs);
    const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    if (signal.aborted) throw signal.reason;
    // Connect straight to the operator-approved address, while validating the
    // certificate against the original HTTPS hostname. No TLS bypass or re-resolution.
    return new Promise((resolve, reject) => {
      const outgoing = request({
        hostname: approvedBinding.ipv4, family: 4, port: url.port === '' ? 443 : Number(url.port),
        servername: url.hostname, checkServerIdentity: (_name, cert) => checkServerIdentity(url.hostname, cert),
        rejectUnauthorized: true, agent: false, method: init.method, path: url.pathname + url.search,
        headers,
        signal,
      }, (response) => {
        const status = response.statusCode ?? 0;
        const encoding = response.headers['content-encoding'];
        if (encoding !== undefined && encoding !== 'identity') {
          response.destroy();
          reject(new Error('Accounting response encoding not allowed'));
          return;
        }
        // Redirects are never followed, including to another approved-looking HTTPS host.
        if (status < 200 || status >= 300) {
          response.destroy();
          resolve({ ok: false, status, text: async () => '' });
          return;
        }
        // Stream to the adapter's existing bounded reader. It never needs to
        // allocate a complete body before enforcing the ceiling.
        const iterator = response[Symbol.asyncIterator]();
        resolve({
          ok: true, status,
          headers: { get: (name) => {
            const value = response.headers[name.toLowerCase()];
            return typeof value === 'string' ? value : null;
          } },
          body: { getReader: () => ({
            read: async () => {
              const step = await iterator.next();
              return step.done ? { done: true } : { done: false, value: Buffer.from(step.value as Uint8Array) };
            },
            cancel: async () => { response.destroy(); return iterator.return?.(); },
          }) },
          text: async () => { response.destroy(); throw new Error('Use the bounded streaming reader'); },
        });
      });
      outgoing.on('error', reject);
      outgoing.end(init.body);
    });
  };
};
