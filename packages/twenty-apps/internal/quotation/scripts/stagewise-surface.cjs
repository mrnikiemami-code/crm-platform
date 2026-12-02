// Drives the Stagewise desktop app through CDP: opens the Dev app in a
// Stagewise tab and captures the composer surface so a prompt can be sent.
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  const pages = context.pages();
  console.log('pages', pages.map((p) => p.url()));

  const ui = pages.find((p) => p.url().includes('stagewise')) ?? pages[0];
  await ui.bringToFront();

  const surface = await ui.evaluate(() => {
    const describe = (node) => ({
      tag: node.tagName,
      id: node.id,
      cls: (node.className || '').toString().slice(0, 120),
      placeholder: node.getAttribute?.('placeholder') ?? null,
      label: node.getAttribute?.('aria-label') ?? null,
      role: node.getAttribute?.('role') ?? null,
      text: (node.innerText || '').trim().slice(0, 40),
      contentEditable: node.getAttribute?.('contenteditable') ?? null,
    });

    return {
      textareas: [...document.querySelectorAll('textarea')].map(describe),
      editables: [...document.querySelectorAll('[contenteditable="true"]')].map(describe),
      sendButtons: [...document.querySelectorAll('button')]
        .filter((node) => /send|submit|arrow|run/i.test(`${node.getAttribute('aria-label') ?? ''} ${node.className ?? ''} ${node.dataset?.testid ?? ''}`))
        .map(describe),
      testIds: [...document.querySelectorAll('[data-testid]')]
        .map((node) => node.getAttribute('data-testid'))
        .slice(0, 40),
    };
  });

  console.log(JSON.stringify(surface, null, 1).slice(0, 4000));
  await browser.close();
})().catch((error) => {
  console.error('CDP_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
