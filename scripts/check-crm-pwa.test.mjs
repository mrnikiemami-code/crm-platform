// node --test scripts/check-crm-pwa.test.mjs
// Use CRM_CHROMIUM_PATH for a system browser instead of Playwright's download.
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const front = new URL('../packages/twenty-front/', import.meta.url);
const require = createRequire(new URL('package.json', front));
const { buildSync } = require('esbuild');
const { chromium } = require('playwright-core');
const read = (path) => readFileSync(new URL(path, front), 'utf8');

test(
  'CRM offline launch, deep link, retry and API isolation',
  { timeout: 30000 },
  async (t) => {
    assert.match(
      read('src/index.tsx'),
      /import ['"]\.\/register-crm-worker['"]/,
    );
    const registration = buildSync({
      entryPoints: [
        fileURLToPath(new URL('src/register-crm-worker.ts', front)),
      ],
      bundle: true,
      write: false,
      define: { 'import.meta.env.PROD': 'true' },
    }).outputFiles[0].text;
    const worker = read('public/crm-sw.js');
    const server = createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (req.url === '/crm-sw.js') {
        res.setHeader('Content-Type', 'application/javascript');
        return res.end(worker);
      }
      if (req.url === '/welcome?denied') res.statusCode = 403;
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<main>online fixture</main><script>' + registration + '</script>',
      );
    });
    const listen = (port) =>
      new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
    const stop = () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    await listen(0);
    t.after(() => server.listening && stop());
    const port = server.address().port;
    const origin = 'http://127.0.0.1:' + port;
    const profile = mkdtempSync(join(tmpdir(), 'crm-pwa-'));
    t.after(() => rmSync(profile, { recursive: true, force: true }));
    const launch = () =>
      chromium.launchPersistentContext(profile, {
        executablePath: process.env.CRM_CHROMIUM_PATH,
      });
    let context = await launch();
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(origin + '/welcome');
    await page.waitForFunction(() =>
      navigator.serviceWorker.controller?.scriptURL.endsWith('/crm-sw.js'),
    );
    assert.equal((await page.goto(origin + '/welcome?denied')).status(), 403);
    await page.goto(origin + '/welcome');
    await stop();
    assert.equal((await page.reload()).fromServiceWorker(), true);
    assert.match(await page.innerText('main'), /تلاش دوباره/);
    await context.close();
    context = await launch();
    await context.setOffline(true);
    const reopened = await context.newPage();
    reopened.setDefaultTimeout(5000);
    for (const path of ['/', '/object/quotation/test', '/welcome?lang=en']) {
      const response = await reopened.goto(origin + path);
      assert.equal(response.fromServiceWorker(), true);
      assert.equal(response.headers()['cache-control'], 'no-store');
      assert.match(await reopened.innerText('main'), /CRM is offline/);
    }
    assert.deepEqual(await reopened.evaluate(() => caches.keys()), []);
    await context.setOffline(false);
    const api = await context.newPage();
    await assert.rejects(
      api.goto(origin + '/graphql', { timeout: 5000 }),
      /ERR_CONNECTION_REFUSED/,
    );
    await api.close();
    await listen(port);
    await reopened.getByRole('link', { name: /Retry/ }).click();
    await reopened.getByText('online fixture').waitFor();
    assert.equal(reopened.url(), origin + '/welcome?lang=en');
  },
);
