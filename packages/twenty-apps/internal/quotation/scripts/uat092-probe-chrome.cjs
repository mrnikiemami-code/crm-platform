const { chromium } = require('playwright');
const URL = 'http://glorious-aqua-whale.localhost:3002/healthz';
const variants = [
  ['doh-off', ['--dns-over-https-mode=off', '--disable-features=DnsOverHttps,DnsOverHttpsUpgrade']],
  ['async-dns-off', ['--disable-features=AsyncDns']],
  ['ipv4-only', ['--disable-ipv6', '--host-resolver-rules=MAP *.localhost 127.0.0.1']],
  ['insecure-localhost', ['--allow-insecure-localhost', '--host-resolver-rules=MAP *.localhost 127.0.0.1']],
  ['no-quic', ['--disable-quic', '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable']],
];
(async () => {
  for (const [name, args] of variants) {
    const browser = await chromium.launch({ headless: true, channel: 'chrome', args });
    const page = await browser.newPage();
    try {
      const r = await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 12000 });
      console.log(name, '=>', r && r.status());
    } catch (e) { console.log(name, '=> FAIL', String(e).split('\n')[0].slice(0, 120)); }
    await browser.close();
  }
})();
