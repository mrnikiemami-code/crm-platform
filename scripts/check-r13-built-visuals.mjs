// Smoke the actual generated artifacts; no real account, service or deployment.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve, extname } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const root = process.cwd();
const requireFront = createRequire(join(root, 'packages/twenty-front/package.json'));
const { chromium } = requireFront('playwright');
const mode = process.argv[2];
assert.ok(['front','website'].includes(mode));
const screenshots = resolve(process.env.R13_SCREENSHOTS || 'r13-screenshots');
await mkdir(screenshots,{recursive:true});
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.jpg':'image/jpeg'};
const stalePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64');
const previousKey = '/images/icons/android/android-launchericon-192-192.png';
let staleProfile = false;
let legacyRequests = 0;
let server, child, browser;
try {
  let origin;
  if (mode === 'front') {
    const dist = resolve('packages/twenty-front/build');
    server = createServer(async (req,res) => {
      const url = new URL(req.url,'http://localhost');
      // A synthetic, visibly different cached PNG represents an old install.
      if (url.pathname === previousKey && !url.search) {
        legacyRequests++;
        if (staleProfile) { res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=3600'}).end(stalePng); return; }
      }
      const path = url.pathname === '/' ? '/index.html' : url.pathname;
      const file = resolve(dist,'.'+path);
      if (!file.startsWith(dist+'/')) {res.writeHead(403).end();return;}
      try {
        const body = await readFile(file);
        res.writeHead(200,{'Content-Type':types[extname(file)] || 'application/octet-stream','Cache-Control':'public, max-age=3600',
          // The front shell inventory requires no JS/API execution and no network egress.
          'Content-Security-Policy': "default-src 'none'; img-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'none'"}).end(body);
      } catch {res.writeHead(404).end();}
    });
    server.listen(0,'127.0.0.1'); await once(server,'listening');
    origin = 'http://127.0.0.1:'+server.address().port;
  } else {
    const dir = resolve('packages/twenty-website');
    const req = createRequire(join(dir,'package.json'));
    const port = 18731;
    origin = 'http://127.0.0.1:'+port;
    child = spawn(process.execPath,[req.resolve('next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(port)],{cwd:dir,stdio:'inherit'});
    let ready = false;
    for (let i=0;i<90;i++) {
      try { if ((await fetch(origin+'/en/why-twenty')).ok) {ready=true;break;} } catch {}
      await new Promise(r=>setTimeout(r,1000));
    }
    assert.ok(ready,'Next production server failed to start');
  }
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for (const colorScheme of ['light','dark']) {
    const context = await browser.newContext({colorScheme,viewport:{width:1280,height:900}});
    // Never contact user services. Front checks application shell/assets, not login.
    if (mode === 'website') await context.route('**/*',route => {
      const address = route.request().url();
      if (!address.startsWith(origin+'/')) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    const failed = [];
    const modelResponses = [];
    if (mode === 'website') {
      page.on('requestfailed', r => { if (r.url().startsWith(origin+'/')) failed.push([r.url(),r.failure()?.errorText]); });
      page.on('response', r => { if (r.url() === origin+'/models/crm-mark.glb') modelResponses.push(r.status()); });
    }
    const response = await page.goto(origin+(mode==='front'?'/':'/why-twenty'),{waitUntil:'domcontentloaded',timeout:90000});
    assert.ok(response?.ok());
    if (mode==='front') {
      assert.equal(await page.title(),'CRM');
      const result = await page.evaluate(async () => {
        const manifest = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
        const links = [...document.querySelectorAll('link[rel=icon],link[rel=apple-touch-icon]')].map(x=>x.getAttribute('href'));
        // Roundtrip a versioned URL in a profile that already used the legacy cache key.
        const images = [];
        for (const src of [...manifest.icons.map(x=>x.src),...links]) {
          const response = await fetch(src); if (!response.ok) throw Error(src+' '+response.status);
          const bmp = await createImageBitmap(await response.blob()).catch(()=>null);
          if (src.endsWith('.svg')) { if (!response.headers.get('content-type')?.includes('svg')) throw Error(src); }
          else { if (!bmp) throw Error(src); images.push([src,bmp.width,bmp.height]); bmp.close(); }
        }
        return {manifest,links,images};
      });
      assert.equal(result.manifest.name,'CRM');
      assert.equal(result.manifest.short_name,'CRM');
      assert.deepEqual(result.links,['/crm.svg','/images/icons/ios/180.png?v=crm1']);
      assert.deepEqual(result.images.map(x=>x.slice(1)),[[192,192],[512,512],[180,180]]);
      assert.ok(result.manifest.icons.slice(0,2).every(x=>x.src.endsWith('?v=crm1')));
      const decode = async (url) => page.evaluate(async url => {
        const r=await fetch(url,{cache:'force-cache'});
        if(!r.ok)throw Error(r.status+' '+url);
        const bmp=await createImageBitmap(await r.blob()); const dims=[bmp.width,bmp.height];bmp.close();return dims;
      },url);
      staleProfile = true;
      assert.deepEqual(await decode(previousKey),[1,1]);
      staleProfile = false;
      const count = legacyRequests;
      // The actual HTTP cache preserves the old key while the manifest's new key
      // still returns the approved image. No route interception bypasses the cache.
      assert.deepEqual(await decode(previousKey),[1,1]);
      assert.equal(legacyRequests,count,'Expected cached response without another HTTP request');
      assert.deepEqual(await decode(result.manifest.icons[0].src),[192,192]);
      console.log('PASS built front manifest, fresh icon decode, and stale HTTP cache isolation:',colorScheme);
    } else {
      const logo = page.locator('img[src="/crm.svg"]').first();
      await logo.waitFor({state:'attached',timeout:30000});
      assert.equal(new URL(page.url()).origin,origin);
      // Direct requests verify all shipped asset bytes independently of page policy.
      const paths=['/crm.svg','/favicon.ico','/images/og/crm-default.png','/images/halftone/crm-environment.jpg','/models/crm-mark.glb'];
      for (const path of paths) {
        const r=await context.request.get(origin+path,{maxRedirects:0});
        assert.equal(r.status(),200,path);
        const body=await r.body();
        const source=path==='/favicon.ico'?'src/app/favicon.ico':'public'+path;
        assert.deepEqual(body,await readFile(join(root,'packages/twenty-website',source)),path);
      }
      await logo.evaluate(async img=>{await img.decode(); if(!img.naturalWidth)throw Error('Logo decode failed')});
      const og=page.locator('meta[property="og:image"]').first();
      assert.equal(await og.getAttribute('content'),'https://crm.example.test/images/og/crm-default.png');
      const heroCanvas=page.locator('main canvas').first();
      await heroCanvas.waitFor({state:'attached',timeout:45000}).catch(error=>{throw Error('Hero WebGL canvas missing: '+JSON.stringify({modelResponses,failed})+' '+error.message)});
      assert.ok(modelResponses.includes(200),'Hero did not fetch the CRM model');
      for (const retired of ['/images/core/logo.svg','/images/og/default.png','/images/halftone/environment.jpg','/models/footer.glb','/models/why-twenty-hero.glb','/images/readme/github-cover-dark.webp']) {
        const r = await context.request.get(origin+retired,{maxRedirects:0}); assert.equal(r.status(),404,retired);
      }
      await page.screenshot({path:join(screenshots,'website-'+colorScheme+'-hero.png'),timeout:30000});
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      const footerCanvas=page.locator('[data-illustration="footer-backdrop"] canvas').first();
      await footerCanvas.waitFor({state:'attached',timeout:45000}).catch(error=>{throw Error('Footer WebGL canvas missing: '+JSON.stringify({modelResponses,failed})+' '+error.message)});
      await page.screenshot({path:join(screenshots,'website-'+colorScheme+'-footer.png'),timeout:30000});
      console.log('PASS built website logo and public asset/retirement HTTP checks:',colorScheme);
    }
    await context.close();
  }
} finally {
  await browser?.close();
  server?.close();
  child?.kill();
}
