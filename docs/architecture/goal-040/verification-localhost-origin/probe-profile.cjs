const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const STATE_PATH = process.env.CRM_STATE ?? path.join(os.tmpdir(), 'crm129-origin-auth-msedge.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  await page.goto(`${BASE}/create/profile`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  console.log('URL', page.url());
  const inputs = await page.locator('input, textarea, select').evaluateAll((nodes) =>
    nodes.map((node) => ({ tag: node.tagName, type: node.getAttribute('type'), name: node.getAttribute('name'), id: node.id, ph: node.getAttribute('placeholder'), label: node.getAttribute('aria-label') })),
  );
  console.log('INPUTS', JSON.stringify(inputs, null, 1));
  const buttons = await page.locator('button').evaluateAll((nodes) =>
    nodes.map((node) => ({ text: (node.innerText || '').trim().slice(0, 40), type: node.getAttribute('type'), aria: node.getAttribute('aria-label'), testid: node.getAttribute('data-testid') })),
  );
  console.log('BUTTONS', JSON.stringify(buttons, null, 1));
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });
