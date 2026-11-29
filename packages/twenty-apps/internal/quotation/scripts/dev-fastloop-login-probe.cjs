// Checks that the Vite dev front on :3001 reaches the real Dev workspace and its
// Nest API through the proxy, reusing the existing authenticated session for the
// same hostname (cookies are not port-scoped), then re-measures HMR for modules
// that only exist after login.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const DEV_HOST = 'glorious-aqua-whale.localhost';
const FRONT = `http://${DEV_HOST}:3001`;
const AUTH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: fs.existsSync(AUTH) ? AUTH : undefined,
  });
  const page = await context.newPage();
  const apiCalls = [];
  page.on('response', (response) => {
    if (/\/graphql|\/rest\/quotation/.test(response.url())) {
      apiCalls.push(`${response.status()} ${response.url().replace(FRONT, '').slice(0, 60)}`);
    }
  });

  const started = Date.now();
  const response = await page.goto(FRONT, { waitUntil: 'domcontentloaded', timeout: 180000 });
  console.log(`STATUS=${response.status()} URL=${page.url()} in ${Date.now() - started}ms`);

  await page.waitForTimeout(6000);
  const state = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    dir: document.documentElement.dir,
    hasPasswordField: document.querySelectorAll('input[type=password]').length > 0,
    navText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
  }));
  console.log('STATE', JSON.stringify(state, null, 1));
  console.log('API_CALLS', JSON.stringify(apiCalls.slice(0, 5), null, 1));

  if (!state.hasPasswordField) {
    const continueButton = page.getByRole('button', { name: /ادامه|Continue|موافقم|Accept/i }).first();
    if ((await continueButton.count()) > 0) {
      const box = await continueButton.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      });
      await page.mouse.click(box.x, box.y);
      console.log('CLICKED_CONSENT');
      await page.waitForTimeout(6000);
      console.log('AFTER_CONSENT', page.url());
    }

    const accounting = `http://${DEV_HOST}:3001/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
    await page.goto(accounting, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(9000);
    const page2 = await page.evaluate(() => ({
      url: location.href,
      hasCatalog: (document.body.innerText || '').includes('کالاها'),
      text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
    }));
    console.log('ACCOUNTING', JSON.stringify(page2, null, 1));

    const target =
      'packages/twenty-front/src/modules/front-components/components/NativeSettingsTableHost.tsx';
    if (fs.existsSync(target)) {
      const marks = [];
      page.on('console', (message) => {
        if (/hot updated|hmr update/i.test(message.text())) {
          marks.push({ at: Date.now(), text: message.text().slice(0, 110) });
        }
      });
      await page.waitForTimeout(1500);
      marks.length = 0;
      const t0 = Date.now();
      const now = new Date();
      fs.utimesSync(target, now, now);
      let appliedAt = null;
      for (let attempt = 0; attempt < 240; attempt += 1) {
        await page.waitForTimeout(50);
        if (marks.length > 0) {
          appliedAt = Date.now();
          break;
        }
      }
      console.log(
        appliedAt === null
          ? 'FAIL hmr NativeSettingsTableHost :: no client update within 12s'
          : `PASS hmr NativeSettingsTableHost :: ${appliedAt - t0}ms to client apply (${marks[0].text})`,
      );
    }
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});
