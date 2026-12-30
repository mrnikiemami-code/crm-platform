// The browser persists this document with the worker. Never store session
// HTML, record data, redirects or API responses in Cache Storage.
const offlineDocument = `<!doctype html>
<html lang="fa-IR" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <title>CRM | آفلاین | Offline</title>
    <style>
      :root { color-scheme: light dark; font: 100%/1.8 system-ui, sans-serif }
      body { display:grid; place-items:center; min-height:100vh; margin:0 }
      main { text-align:center; max-width:28rem; padding:1.5rem }
      h1 { font-size:1.5rem }
      a { display:inline-block; background:#2256bb; color:white; padding:.6rem 1.3rem; border-radius:.6rem; text-decoration:none }
    </style>
  </head>
  <body>
    <main>
      <strong>CRM</strong>
      <h1>ارتباط با سرور برقرار نیست</h1>
      <p>پس از اتصال، دوباره تلاش کنید.</p>
      <p lang="en" dir="ltr">CRM is offline. Reconnect and try again.</p>
      <a href="">تلاش دوباره <span lang="en" dir="ltr">/ Retry</span></a>
    </main>
  </body>
</html>`;

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (
    request.method !== 'GET' ||
    request.mode !== 'navigate' ||
    request.destination !== 'document'
  ) {
    return;
  }

  const url = new URL(request.url);
  // Only app screens. Leave OAuth, API, downloads and other origins alone.
  if (
    url.origin !== self.location.origin ||
    !/^\/(?:$|(?:welcome|home|object|objects|page|settings|help|chat|workflow-core)(?:\/|$))/.test(
      url.pathname,
    )
  ) {
    return;
  }

  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(offlineDocument, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy':
              "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          },
        }),
    ),
  );
});
