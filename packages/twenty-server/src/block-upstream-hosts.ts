import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import { Socket } from 'node:net';

import { isBlockedOutboundHost } from 'twenty-shared/utils';

const blocked = (host: unknown) =>
  typeof host === 'string' && isBlockedOutboundHost(host);

const denied = () =>
  Object.assign(new Error('Destination blocked by outbound policy'), {
    code: 'EACCES',
  });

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

          const callback = args.at(-1);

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
