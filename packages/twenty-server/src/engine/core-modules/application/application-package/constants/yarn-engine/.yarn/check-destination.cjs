'use strict';

// This child runs without the server module graph, including on Lambda.
// Enforce the effective destination before Yarn or a local logic function
// opens a socket/proxy tunnel. The parent supplies the shared policy.
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const { syncBuiltinESMExports } = require('node:module');
const { Socket } = require('node:net');

const domains = JSON.parse(process.env.CRM_YARN_BLOCKED_DOMAINS || 'null');
if (
  !Array.isArray(domains) ||
  !domains.length ||
  domains.some((domain) => typeof domain !== 'string' || !domain)
) {
  throw new Error('Missing Yarn outbound policy');
}

const blocked = (value) => {
  if (typeof value !== 'string' && !(value instanceof URL)) return false;
  if (!value) return false;
  let hostname;
  try {
    const url =
      value instanceof URL
        ? value
        : new URL(
            /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : 'http://' + value,
          );
    hostname = url.hostname.toLowerCase().replace(/\.+$/, '');
  } catch {
    // Bare IPv6 and invalid URLs are left to Node's own validator.
    return false;
  }
  return domains.some(
    (domain) => hostname === domain || hostname.endsWith('.' + domain),
  );
};

const isLogicFunction =
  process.env.CRM_OUTBOUND_POLICY_CONTEXT === 'logic-function';
const denied = () =>
  Object.assign(
    new Error(
      isLogicFunction
        ? 'Destination blocked by outbound policy'
        : 'Yarn destination blocked by outbound policy',
    ),
    { code: isLogicFunction ? 'EACCES' : 'ERR_CRM_YARN_DESTINATION' },
  );
const check = (value) => {
  if (blocked(value)) throw denied();
};

for (const transport of [http, https]) {
  for (const method of ['request', 'get']) {
    transport[method] = new Proxy(transport[method], {
      apply(send, receiver, args) {
        const [first, second] = args;
        const hasUrl = typeof first === 'string' || first instanceof URL;
        if (hasUrl) check(first);
        const options = hasUrl ? second : first;
        if (options && typeof options === 'object') {
          check(options.hostname || options.host);
          if (
            options.method?.toUpperCase() === 'CONNECT' ||
            /^https?:\/\//i.test(options.path)
          ) {
            check(options.path);
          }
        }
        return Reflect.apply(send, receiver, args);
      },
    });
  }
}

// Node fetch follows redirects inside Undici, including proxy tunnels.
// Wrap only this request's dispatcher; keep its pool and redirect semantics.
const withGuardedDispatch = (args) => {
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
    dispatch(options, handler) {
      if (blocked(options.origin)) {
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
    apply(fetch, receiver, args) {
      const input = args[0];
      const value = input instanceof Request ? input.url : input;
      return blocked(value)
        ? Promise.reject(denied())
        : Reflect.apply(fetch, receiver, withGuardedDispatch(args));
    },
  });
}

Socket.prototype.connect = new Proxy(Socket.prototype.connect, {
  apply(connect, socket, args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const host =
      typeof first === 'object' && first !== null ? first.host : args[1];
    if (!blocked(host)) return Reflect.apply(connect, socket, args);
    process.nextTick(() => socket.destroy(denied()));
    return socket;
  },
});

for (const [resolver, promises] of [
  [dns, false],
  [dns.Resolver.prototype, false],
  [dns.promises, true],
  [dns.promises.Resolver.prototype, true],
]) {
  for (const name of Object.getOwnPropertyNames(resolver)) {
    if (
      !/^(lookup$|resolve)/.test(name) ||
      typeof resolver[name] !== 'function'
    )
      continue;
    resolver[name] = new Proxy(resolver[name], {
      apply(method, receiver, args) {
        if (!blocked(args[0])) return Reflect.apply(method, receiver, args);
        if (promises) return Promise.reject(denied());
        const callback = args.at(-1);
        if (typeof callback !== 'function') throw denied();
        process.nextTick(() => callback(denied()));
      },
    });
  }
}

syncBuiltinESMExports();
