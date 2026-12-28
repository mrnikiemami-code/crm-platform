// Node 24 with Playwright. Uses only two loopback origins and real CRM source.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright-core';

const source = (path) =>
  readFileSync(new URL('../packages/' + path, import.meta.url), 'utf8');
const html = source('twenty-front/index.html');
const policy = html.match(/Content-Security-Policy"\s+content="([^"]+)/)[1];
assert(source('twenty-server/src/main.ts').includes(policy));
assert(
  source('twenty-front/src/index.tsx').includes(
    "import './offline-navigation'",
  ),
);
const navigation = stripTypeScriptTypes(
  source('twenty-front/src/offline-navigation.ts'),
);

const servers = [];
const listen = async (handler) => {
  const server = createServer(handler);
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
};

let browser;
try {
  let hits = 0;
  const blocked = await listen((request, response) => {
    hits++;
    response.end('blocked');
  });
  const local = await listen((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(
      '<meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '"><script type="module">' +
        navigation +
        '</script><body>local</body>',
    );
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  const page = await browser.newPage();
  await page.goto(local);
  const result = await page.evaluate(async (url) => {
    const violations = [];
    document.addEventListener('securitypolicyviolation', (event) =>
      violations.push(event.effectiveDirective),
    );
    for (const tag of ['script', 'img', 'iframe']) {
      const element = document.createElement(tag);
      element.src = url;
      document.body.append(element);
    }
    const form = document.createElement('form');
    form.action = url;
    const frame = document.createElement('iframe');
    frame.name = 'formTarget';
    document.body.append(frame);
    form.target = frame.name;
    document.body.append(form);
    form.submit();
    await fetch(url).catch(() => {});
    navigator.sendBeacon(url, 'test');
    new WebSocket(url.replace('http:', 'ws:'));
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    document.body.append(link);
    const canceled = !link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    );
    const popupBlocked = window.open(url) === null;
    link.href = '#internal';
    link.target = '_self';
    link.click();
    const status = (await fetch('/health')).status;
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { status, violations, canceled, popupBlocked, hash: location.hash };
  }, blocked);
  assert.equal(result.status, 200);
  assert.equal(result.hash, '#internal');
  assert(result.canceled && result.popupBlocked);
  assert.equal(hits, 0);
  assert.equal(
    result.violations.filter((name) => name === 'connect-src').length,
    3,
  );
  for (const directive of [
    'script-src-elem',
    'form-action',
    'frame-src',
    'img-src',
  ]) {
    assert(result.violations.includes(directive));
  }
  console.log(
    'PASS: seven CSP blocks, external link and popup denied, internal navigation and fetch allowed',
  );
} finally {
  await browser?.close();
  for (const server of servers) server.close();
}
