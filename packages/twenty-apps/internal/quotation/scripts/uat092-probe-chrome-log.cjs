const { spawn } = require('node:child_process');
const path = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9333;
const args = ['--headless=new', '--remote-debugging-port=' + port, '--no-first-run', '--user-data-dir=' + process.env.TEMP + '\\chrome-probe-' + Date.now(), '--enable-logging=stderr', '--v=0', 'about:blank'];
const child = spawn(path, args);
let stderr = '';
child.stderr.on('data', (d) => { stderr += d.toString(); });
const { chromium } = require('playwright');
(async () => {
  await new Promise((r) => setTimeout(r, 2500));
  const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  const context = browser.contexts()[0];
  const page = await context.newPage();
  try { await page.goto('http://glorious-aqua-whale.localhost:3002/healthz', { waitUntil: 'domcontentloaded', timeout: 12000 }); console.log('OK'); }
  catch (e) { console.log('NAV_FAIL', String(e).split('\n')[0].slice(0, 120)); }
  await page.waitForTimeout(1000);
  await browser.close();
  child.kill();
  await new Promise((r) => setTimeout(r, 800));
  const lines = stderr.split('\n').filter((l) => /error|ERROR|socket|ERR_|resolve|127\.0\.0\.1|::1|proxy/i.test(l));
  console.log('LOG_LINES', lines.slice(-25).join('\n'));
})();
