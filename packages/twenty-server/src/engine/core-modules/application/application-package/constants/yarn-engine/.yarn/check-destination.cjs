'use strict';

// This child runs without the server module graph, including on Lambda.
// Enforce the effective destination before Yarn's agent opens a proxy tunnel.
const http = require('node:http');
const https = require('node:https');
const { syncBuiltinESMExports } = require('node:module');

const domains = JSON.parse(process.env.CRM_YARN_BLOCKED_DOMAINS || 'null');
if (
  !Array.isArray(domains) ||
  !domains.length ||
  domains.some((domain) => typeof domain !== 'string' || !domain)
) {
  throw new Error('Missing Yarn outbound policy');
}

const check = (value) => {
  if (!value) return;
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
    return;
  }
  if (
    domains.some(
      (domain) => hostname === domain || hostname.endsWith('.' + domain),
    )
  ) {
    throw Object.assign(
      new Error('Yarn destination blocked by outbound policy'),
      {
        code: 'ERR_CRM_YARN_DESTINATION',
      },
    );
  }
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
            options.method === 'CONNECT' ||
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

syncBuiltinESMExports();
