// Fetches the front-component bundle the host actually serves and reports whether
// it carries the pointer-modality code, so a stale upload is told apart from a
// component that never runs.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const STATE = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  const scriptUrls = [];
  page.on('response', (response) => {
    const url = response.url();
    if (/front-component|\.mjs/.test(url)) scriptUrls.push(url);
  });

  await page.goto('http://glorious-aqua-whale.localhost:3002/welcome', {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(4000);
  const personId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { people(first: 1) { edges { node { id } } } }' }),
    });
    return (await response.json()).data.people.edges[0].node.id;
  });
  await page.goto(`http://glorious-aqua-whale.localhost:3002/object/person/${personId}`, {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(9000);

  const accounting = scriptUrls.filter((url) => url.includes('accounting-documents'));
  const report = { scriptCount: scriptUrls.length, accounting };

  for (const url of accounting.slice(0, 2)) {
    const text = await page.evaluate(async (target) => {
      const response = await fetch(target, { credentials: 'include' });
      const body = await response.text();
      return {
        status: response.status,
        length: body.length,
        hasDatasetModality: body.includes('dataset.modality'),
        hasPointerListener: body.includes('addEventListener("pointerdown"'),
        hasReactAttr: body.includes('"data-modality":"keyboard"'),
        head: body.slice(0, 80),
      };
    }, url);
    report[url.slice(-60)] = text;
  }

  // What the live page retrieved for the frame's script, for comparison.
  const sources = await page.evaluate(() =>
    [...document.querySelectorAll('script[src]')]
      .map((node) => node.src)
      .filter((src) => src.includes('front-component')),
  );
  report.inlineScripts = sources.slice(0, 4);

  console.log(JSON.stringify(report, null, 1).slice(0, 2500));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
