// Fetches the exact URL the host loads for the accounting-documents front
// component and reports whether the served code carries the modality listeners.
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
  await page.goto('http://glorious-aqua-whale.localhost:3002/welcome', {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(4000);

  const report = await page.evaluate(async () => {
    const response = await fetch('/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        query:
          'query { frontComponents { id name builtComponentChecksum } }',
      }),
    });
    const json = await response.json();
    if (!json.data) return { error: JSON.stringify(json).slice(0, 300) };

    const nodes = json.data.frontComponents ?? [];
    const target = nodes.find((node) => node.name === 'accounting-documents');

    if (!target) return { nodes: nodes.map((node) => node.name) };

    const served = await fetch(
      `/rest/front-components/${target.id}?checksum=${target.builtComponentChecksum}`,
      { credentials: 'include' },
    );
    const body = await served.text();

    return {
      id: target.id,
      checksum: target.builtComponentChecksum,
      status: served.status,
      length: body.length,
      hasDatasetModality: body.includes('dataset.modality'),
      hasDocumentListener: body.includes('document.addEventListener("pointerdown"'),
      hasModalRef: body.includes('className:"ad-modal"'),
      hasJsxModalityAttr: body.includes('"data-modality":"keyboard"'),
      hasRowMenuBoundary: body.includes('twenty-native-row-menu-boundary'),
    };
  });

  console.log(JSON.stringify(report, null, 1).slice(0, 1600));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
