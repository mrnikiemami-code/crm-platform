// Reads the Stagewise desktop UI through CDP so its current connection and
// agent state can be inspected without guessing.
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const contexts = browser.contexts();

  console.log('contexts', contexts.length);

  for (const [contextIndex, context] of contexts.entries()) {
    for (const [pageIndex, page] of context.pages().entries()) {
      console.log(`page ${contextIndex}/${pageIndex} :: ${page.url()}`);

      const info = await page.evaluate(() => {
        const text = (document.body?.innerText ?? '')
          .replace(/\s+/g, ' ')
          .slice(0, 1500);

        const buttons = [...document.querySelectorAll('button')]
          .map((node) => (node.innerText || node.getAttribute('aria-label') || '').trim())
          .filter(Boolean)
          .slice(0, 40);

        const inputs = [...document.querySelectorAll('input, textarea')].map(
          (node) => ({
            tag: node.tagName,
            placeholder: node.getAttribute('placeholder'),
            type: node.getAttribute('type'),
          }),
        );

        return { text, buttons, inputs };
      });

      console.log(JSON.stringify(info, null, 1).slice(0, 3000));
    }
  }

  await browser.close();
})().catch((error) => {
  console.error('CDP_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
