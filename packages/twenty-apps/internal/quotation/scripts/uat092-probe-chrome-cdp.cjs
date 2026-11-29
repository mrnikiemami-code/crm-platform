const { spawn } = require('node:child_process');
const path = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9334;
const args = ['--headless=new', '--remote-debugging-port=' + port, '--no-first-run', '--user-data-dir=' + process.env.TEMP + '\\chrome-probe2-' + Date.now(), '--enable-logging=stderr', '--v=1', '--log-net-log=' + process.env.TEMP + '\\chrome-netlog.json', 'about:blank'];
const child = spawn(path, args);
const { chromium } = require('playwright');
(async () => {
  await new Promise((r) => setTimeout(r, 2500));
  const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  const page = await browser.contexts()[0].newPage();
  const cdp = await browser.contexts()[0].newCDPSession(page);
  await cdp.send('Network.enable');
  const events = [];
  cdp.on('Network.loadingFailed', (e) => events.push(JSON.stringify(e)));
  cdp.on('Network.responseReceived', (e) => events.push('resp ' + e.response.status + ' ' + e.response.url.slice(0, 60)));
  try { await page.goto('http://glorious-aqua-whale.localhost:3002/healthz', { waitUntil: 'domcontentloaded', timeout: 12000 }); console.log('OK'); }
  catch (e) { console.log('NAV_FAIL', String(e).split('\n')[0].slice(0, 120)); }
  await page.waitForTimeout(1500);
  console.log('NET_EVENTS', events.join('\n'));
  await browser.close(); child.kill();
})();
