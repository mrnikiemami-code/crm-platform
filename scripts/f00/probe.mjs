// Deliberately limited to anonymous reads on the designated local acceptance relay.
const base = 'http://127.0.0.1:17408';
const probes = {
  health: ['/healthz', (r) => r.status === 200],
  manifest: [
    '/manifest.json',
    async (r) => (await r.json()).display === 'standalone',
  ],
  worker: [
    '/crm-sw.js',
    async (r) =>
      /javascript/.test(r.headers.get('content-type')) &&
      (await r.text()).includes('offlineDocument'),
  ],
  discovery: [
    '/.well-known/oauth-authorization-server',
    async (r) => {
      const doc = await r.json();
      return (
        [doc.issuer, doc.authorization_endpoint, doc.token_endpoint].every(
          (x) => new URL(x).origin === base,
        ) && doc.code_challenge_methods_supported?.includes('S256')
      );
    },
  ],
  anonymousMcp: [
    '/mcp',
    (r) =>
      r.status === 401 &&
      /^Bearer/i.test(r.headers.get('www-authenticate') ?? ''),
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      }),
    },
  ],
};
const observations = {};
for (const [key, [path, check, options]] of Object.entries(probes)) {
  try {
    const r = await fetch(base + path, {
      ...options,
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
    });
    let ok = false;
    try {
      ok =
        Boolean(await check(r)) && (key === 'anonymousMcp' || r.status === 200);
    } catch {
      ok = false;
    }
    if (!r.bodyUsed) await r.body?.cancel();
    observations[key] = { status: r.status, state: ok ? 'OK' : 'FAIL' };
  } catch {
    observations[key] = {
      state: 'UNAVAILABLE',
      reason: 'LOCAL_RELAY_UNREACHABLE',
    };
  }
}
console.log(JSON.stringify(observations));
