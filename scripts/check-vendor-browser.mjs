// Node 24, playwright-core and Chromium. Every browser request is intercepted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright-core';

const read = (path) =>
  readFileSync(new URL('../packages/' + path, import.meta.url), 'utf8');
const policy = read('twenty-shared/src/utils/isBlockedOutboundHost.ts');
const guard = read('twenty-front/src/block-upstream-destinations.ts');
const script = stripTypeScriptTypes(
  policy +
    '\n' +
    guard.replace(
      "import { isBlockedOutboundHost } from 'twenty-shared/utils';",
      '',
    ),
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const hits = [];
  await page.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname;
    if (host === 'crm.invalid') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="module">' + script + '</script><body>local</body>',
      });
    }
    hits.push(host);
    return route.fulfill({
      body: 'accepted',
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.goto('https://crm.invalid/');
  const result = await page.evaluate(async () => {
    const linkAllowed = (href) => {
      const link = document.createElement('a');
      link.href = href;
      document.body.append(link);
      const event = new MouseEvent('auxclick', {
        bubbles: true,
        cancelable: true,
        button: 0,
      });
      return link.dispatchEvent(event);
    };
    const url = 'https://api.twenty.com/';
    const statuses = [];
    for (const host of [
      'sms.example.invalid',
      'tapi.bale.ai',
      'api.telegram.org',
    ]) {
      statuses.push(await (await fetch('https://' + host + '/')).text());
    }
    const error = await fetch(new Request(url)).catch((e) => e.name);
    let xhr;
    try {
      new XMLHttpRequest().open('GET', url);
    } catch (e) {
      xhr = e.name;
    }
    return {
      statuses,
      error,
      xhr,
      beacon: navigator.sendBeacon(url, 'test'),
      blocked: linkAllowed(url),
      allowed: linkAllowed('https://payments.example.invalid/'),
    };
  });
  assert.deepEqual(result, {
    statuses: ['accepted', 'accepted', 'accepted'],
    error: 'SecurityError',
    xhr: 'SecurityError',
    beacon: false,
    blocked: false,
    allowed: true,
  });
  assert.deepEqual(hits, [
    'sms.example.invalid',
    'tapi.bale.ai',
    'api.telegram.org',
  ]);
  const images = await page.evaluate(async () => {
    const load = (url, attribute) => new Promise((resolve) => {
      const img = new Image();
      img.onload = img.onerror = () => resolve(img.src);
      if (attribute) img.setAttribute('SRC', url);
      else img.src = url;
      document.body.append(img);
    });
    return [
      await load('https://twentyhq.github.io/assets/avatar.png', false),
      await load('//TWENTYHQ.github.io./assets/avatar.png', true),
      await load('https://independent.github.io/logo.png', true),
    ];
  });
  assert.ok(images.slice(0, 2).every((url) => url.startsWith('data:image/')));
  assert.equal(images[2], 'https://independent.github.io/logo.png');
  assert.deepEqual(hits.slice(3), ['independent.github.io']);
  console.log('PASS: browser service fixtures and upstream blocks');
} finally {
  await browser.close();
}
