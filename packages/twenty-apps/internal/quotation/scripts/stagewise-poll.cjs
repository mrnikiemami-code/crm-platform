// Reads the tail of the active Stagewise conversation so the coordinator can
// follow the designer's real tool calls instead of assuming them.
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  const ui = context.pages().find((page) => page.url().includes('stagewise'));

  const state = await ui.evaluate(() => {
    const scroller = document.querySelector('[data-testid="virtuoso-scroller"]');
    const text = (scroller?.innerText ?? document.body.innerText ?? '').replace(/\s+/g, ' ');

    return {
      tail: text.slice(-2600),
      isStreaming: [...document.querySelectorAll('button')].some(
        (node) => /stop/i.test(node.getAttribute('aria-label') ?? ''),
      ),
      changedFileButtons: [...document.querySelectorAll('button')]
        .map((node) => (node.innerText || '').trim())
        .filter((label) => /\.(tsx?|mjs|cjs|json)\b/.test(label))
        .slice(-25),
    };
  });

  console.log(JSON.stringify(state, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('POLL_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
