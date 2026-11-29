// Measures the real Vite HMR round trip: the browser stays connected to the dev
// server, a file's mtime is touched (content untouched), and the probe reports the
// time until the Vite client announces it applied the update.
const fs = require('node:fs');
const { chromium } = require('playwright');

const BASE = 'http://localhost:3001';
const TARGETS = [
  'packages/twenty-front/src/modules/front-components/components/NativeSettingsTableHost.tsx',
  'packages/twenty-front/src/modules/ui/layout/tab-list/components/TabList.tsx',
];

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

  const marks = { applied: [] };
  page.on('console', (message) => {
    const text = message.text();
    if (/hot updated|hmr update|page reload/i.test(text)) {
      marks.applied.push({ at: Date.now(), text: text.slice(0, 120) });
    }
  });

  let wsConnected = false;
  page.on('websocket', (socket) => {
    if (socket.url().includes('3001')) {
      wsConnected = true;
      console.log(`WS ${socket.url().slice(0, 60)}`);
    }
  });

  const coldStart = Date.now();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => document.body !== null, null, { timeout: 60000 });
  console.log(`COLD_DOM_MS=${Date.now() - coldStart} ws=${wsConnected}`);

  for (let attempt = 0; attempt < 60 && !wsConnected; attempt += 1) {
    await page.waitForTimeout(1000);
  }
  console.log(`WS_AFTER_MS=${Date.now() - coldStart} connected=${wsConnected}`);
  console.log(`TITLE=${await page.title()} URL=${page.url()}`);

  await page.waitForTimeout(2000);

  for (const target of TARGETS) {
    if (!fs.existsSync(target)) {
      console.log(`SKIP missing ${target}`);
      continue;
    }
    marks.applied.length = 0;
    const startedAt = Date.now();
    const now = new Date();
    fs.utimesSync(target, now, now);

    let appliedAt = null;
    for (let attempt = 0; attempt < 240; attempt += 1) {
      await page.waitForTimeout(50);
      if (marks.applied.length > 0) {
        appliedAt = Date.now();
        break;
      }
    }
    const label = target.split('/').pop();
    console.log(
      appliedAt === null
        ? `FAIL hmr ${label} :: no client update within 12s`
        : `PASS hmr ${label} :: ${appliedAt - startedAt}ms to client apply (${marks.applied[0].text})`,
    );
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});
