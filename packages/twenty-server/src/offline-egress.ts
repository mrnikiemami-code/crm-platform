import { Socket as DatagramSocket } from 'node:dgram';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import { isIP, isIPv4, Socket } from 'node:net';

// Load before SDKs capture network functions. The deployment network remains
// the enforcement boundary for native code, subprocesses and custom resolvers.
const denied = () =>
  Object.assign(new Error('External connection disabled'), {
    code: 'EACCES',
  });

const loopback = new Set(['localhost', '127.0.0.1', '::1']);
const localPorts = new Set([Number(process.env.NODE_PORT || 3000), 5432, 6379]);

const isInternalAddress = (host: string) =>
  isIPv4(host) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);

const isAllowed = (hostname: string, port?: number) => {
  const host = hostname.toLowerCase();

  if (loopback.has(host) && (port === undefined || localPorts.has(port))) {
    return true;
  }

  for (const [value, defaultPort, service] of [
    [process.env.PG_DATABASE_URL, 5432, 'db'],
    [process.env.REDIS_URL, 6379, 'redis'],
    [process.env.SERVER_URL, Number(process.env.NODE_PORT || 3000), 'server'],
  ] as const) {
    if (!value || !URL.canParse(value)) {
      continue;
    }

    const url = new URL(value);

    if (
      host !== url.hostname.replace(/^\[|\]$/g, '') ||
      (port !== undefined && port !== Number(url.port || defaultPort))
    ) {
      continue;
    }

    return (
      loopback.has(host) ||
      isInternalAddress(host) ||
      host === service ||
      /^[a-z0-9-]+\.[a-z0-9-]+\.svc\.cluster\.local$/.test(host)
    );
  }

  return false;
};

// Node passes either public connect overloads or a normalized [options, cb].
Socket.prototype.connect = new Proxy(Socket.prototype.connect, {
  apply(connect, socket: Socket, args: unknown[]) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const options =
      typeof first === 'object' && first !== null
        ? (first as { host?: string; port?: number; path?: string })
        : {
            host: typeof args[1] === 'string' ? args[1] : 'localhost',
            port: Number(first),
          };

    if (
      !options.path &&
      typeof (options.host ?? 'localhost') === 'string' &&
      isAllowed(options.host ?? 'localhost', Number(options.port))
    ) {
      return Reflect.apply(connect, socket, args);
    }

    // Let clients attach their error handler before delivery.
    process.nextTick(() => socket.destroy(denied()));

    return socket;
  },
});

// listen() also calls lookup for numeric bind addresses; no DNS is sent.
const canLookup = (host: unknown) =>
  typeof host === 'string' && (isIP(host) !== 0 || isAllowed(host));

dns.lookup = new Proxy(dns.lookup, {
  apply(lookup, receiver, args: unknown[]) {
    if (canLookup(args[0])) {
      return Reflect.apply(lookup, receiver, args);
    }

    const callback = args.at(-1);

    if (typeof callback !== 'function') {
      throw denied();
    }

    process.nextTick(() => callback(denied()));
  },
});

dns.promises.lookup = new Proxy(dns.promises.lookup, {
  apply(lookup, receiver, args: unknown[]) {
    if (!canLookup(args[0])) {
      return Promise.reject(denied());
    }

    return Reflect.apply(lookup, receiver, args);
  },
});

// CRM dependencies use getaddrinfo, not direct DNS records or UDP.
for (const [resolver, promises] of [
  [dns, false],
  [dns.Resolver.prototype, false],
  [dns.promises, true],
  [dns.promises.Resolver.prototype, true],
] as const) {
  for (const name of Object.getOwnPropertyNames(resolver)) {
    if (!/^(resolve|reverse$|lookupService$)/.test(name)) {
      continue;
    }

    Object.defineProperty(resolver, name, {
      value: (...args: unknown[]) => {
        if (promises) {
          return Promise.reject(denied());
        }

        const callback = args.at(-1);

        if (typeof callback !== 'function') {
          throw denied();
        }

        process.nextTick(() => callback(denied()));
      },
    });
  }
}

for (const method of ['connect', 'send', 'sendto']) {
  Object.defineProperty(DatagramSocket.prototype, method, {
    value: () => {
      throw denied();
    },
  });
}

syncBuiltinESMExports();
