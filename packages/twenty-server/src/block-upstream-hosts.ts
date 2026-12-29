import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { Socket } from 'node:net';

import { isBlockedOutboundHost } from 'twenty-shared/utils';

const blocked = (host: unknown) =>
  typeof host === 'string' && isBlockedOutboundHost(host);

const denied = () =>
  Object.assign(new Error('Destination blocked by outbound policy'), {
    code: 'EACCES',
  });

// Check the HTTP request's effective target, not just the proxy's socket.
// Preserve native invalid-URL handling and relative request paths.
const blockedUrl = (value: unknown): boolean => {
  if (typeof value !== 'string' && !(value instanceof URL)) {
    return false;
  }

  try {
    return blocked(new URL(value).hostname);
  } catch {
    return false;
  }
};

for (const transport of [http, https]) {
  for (const method of ['request', 'get'] as const) {
    transport[method] = new Proxy(transport[method], {
      apply(send, receiver, args: unknown[]) {
        const [first, second] = args;
        const hasUrl = typeof first === 'string' || first instanceof URL;
        const options = hasUrl ? second : first;

        if (hasUrl && blockedUrl(first)) {
          throw denied();
        }

        if (typeof options === 'object' && options !== null) {
          const {
            hostname,
            host,
            method: requestMethod,
            path,
          } = options as {
            hostname?: string;
            host?: string;
            method?: string;
            path?: string;
          };

          if (
            blocked(hostname || host) ||
            (requestMethod?.toUpperCase() === 'CONNECT' && blocked(path)) ||
            blockedUrl(path)
          ) {
            throw denied();
          }
        }

        return Reflect.apply(send, receiver, args);
      },
    });
  }
}

// Node fetch follows redirects inside Undici, including proxy tunnels.
// Wrap only this request's dispatcher; keep its pool and redirect semantics.
const withGuardedDispatch = (args: unknown[]) => {
  const init = args[1];

  if (init != null && typeof init !== 'object') {
    return args;
  }

  const dispatcher =
    (init && Reflect.get(init, 'dispatcher')) ??
    Reflect.get(globalThis, Symbol.for('undici.globalDispatcher.2')) ??
    Reflect.get(globalThis, Symbol.for('undici.globalDispatcher.1'));

  if (typeof dispatcher?.dispatch !== 'function') {
    return args;
  }

  const guarded = {
    dispatch(options: { origin?: string | URL }, handler: unknown) {
      if (blockedUrl(options.origin)) {
        throw denied();
      }

      return dispatcher.dispatch(options, handler);
    },
  };

  return [
    args[0],
    Object.create(init ?? null, { dispatcher: { value: guarded } }),
  ];
};

if (typeof globalThis.fetch === 'function') {
  globalThis.fetch = new Proxy(globalThis.fetch, {
    apply(fetch, receiver, args: unknown[]) {
      const input = args[0];
      const url = input instanceof Request ? input.url : input;

      return blockedUrl(url)
        ? Promise.reject(denied())
        : Reflect.apply(fetch, receiver, withGuardedDispatch(args));
    },
  });
}

// Some SDKs bypass the HTTP client and provide their own DNS callback.
// Forward every other overload unchanged, including Unix sockets.
Socket.prototype.connect = new Proxy(Socket.prototype.connect, {
  apply(connect, socket: Socket, args: unknown[]) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const host =
      typeof first === 'object' && first !== null
        ? (first as { host?: string }).host
        : args[1];

    if (!blocked(host)) {
      return Reflect.apply(connect, socket, args);
    }

    process.nextTick(() => socket.destroy(denied()));

    return socket;
  },
});

for (const [resolver, promises] of [
  [dns, false],
  [dns.Resolver.prototype, false],
  [dns.promises, true],
  [dns.promises.Resolver.prototype, true],
] as const) {
  for (const name of Object.getOwnPropertyNames(resolver)) {
    if (!/^(lookup$|resolve)/.test(name)) {
      continue;
    }

    const original = Reflect.get(resolver, name);

    if (typeof original !== 'function') {
      continue;
    }

    Reflect.set(
      resolver,
      name,
      new Proxy(original, {
        apply(method, receiver, args: unknown[]) {
          if (!blocked(args[0])) {
            return Reflect.apply(method, receiver, args);
          }

          if (promises) {
            return Promise.reject(denied());
          }

          const callback = args[args.length - 1];

          if (typeof callback !== 'function') {
            throw denied();
          }

          process.nextTick(() => callback(denied()));
        },
      }),
    );
  }
}

syncBuiltinESMExports();
