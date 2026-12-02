// Sends one bounded design brief into the running Stagewise session. Stagewise
// owns the visual pass; this script only delivers the brief and reports what the
// agent rendered back, so the coordinator never edits the design itself.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const briefPath = process.argv[2];
const brief = fs.readFileSync(path.resolve(briefPath), 'utf8');

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  const ui = context.pages().find((page) => page.url().includes('stagewise'));

  if (!ui) {
    throw new Error('stagewise window not found');
  }

  await ui.bringToFront();

  const composer = ui.locator('[contenteditable="true"]').first();
  await composer.click();
  await composer.evaluate((node) => {
    node.focus();
  });
  await ui.keyboard.insertText(brief);

  const typed = await composer.evaluate((node) => (node.innerText || '').trim().length);

  const send = ui.getByRole('button', { name: 'Send message' });

  await send.click({ timeout: 15000 });

  const after = await composer.evaluate((node) => (node.innerText || '').trim().length);

  console.log(JSON.stringify({ typedChars: typed, composerAfterSend: after }));

  await browser.close();
})().catch((error) => {
  console.error('SEND_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
