// Run from the repository root with the dependencies listed in HANDOFF-R01.
import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import express from 'express';
import cors from 'cors';

const bundle = async (contents, platform, alias) =>
  (
    await build({
      stdin: { contents, resolveDir: process.cwd() },
      external: ['@nestjs/common'],
      bundle: true,
      write: false,
      platform,
      alias,
      format: platform === 'node' ? 'cjs' : 'iife',
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    })
  ).outputFiles[0].text;
const serverCode = await bundle(
  "module.exports=require('src/engine/core-modules/user-session/utils/apply-credentialed-cors.util')",
  'node',
  { src: resolve('packages/twenty-server/src') },
);
import { createRequire } from 'node:module';
const mod = {};
new Function('module', 'require', serverCode)(
  mod,
  createRequire(import.meta.url),
);
const client = await bundle(
  `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {getClientConfig} from '~/modules/client-config/utils/getClientConfig';
import {RestPlaygroundSchemaFetchEffect} from '~/modules/settings/mcp-and-apis/components/RestPlaygroundSchemaFetchEffect';
import {fetchCsvPreview} from '~/modules/activities/files/utils/fetchCsvPreview';
import {fetchCrmResource} from '~/config/fetchCrmResource';
window.run=async(api,sink)=>{
const schema=()=>new Promise((resolve,reject)=>createRoot(document.body).render(React.createElement(RestPlaygroundSchemaFetchEffect,{schema:'core',apiKey:'synthetic',onSchemaLoaded:value=>value&&resolve(value),onError:()=>reject(Error('schema'))})));
const expectBlocked=async fn=>{try{await fn()}catch{return}throw Error('unexpected success')};
const config=await getClientConfig();const blob=URL.createObjectURL(new Blob(['a,b\\n1,2']));
const auth={headers:{authorization:'Bearer synthetic'},redirect:'follow',credentials:'include'};
for(const target of [sink,api+'/redirect','https://app.twenty.com',blob,...(api===location.origin?[]:['/wrong'])])await expectBlocked(()=>fetchCrmResource(target,auth));
await expectBlocked(()=>fetchCsvPreview(sink));
return [config.ok,(await schema()).ok,...await Promise.all([blob,api+'/csv','/csv'].map(async url=>(await fetchCsvPreview(url)).rows[0][1])),await (await fetchCrmResource(api+'/ordinary')).text()];
};`,
  'browser',
  {
    '~': resolve('packages/twenty-front/src'),
    'twenty-shared/utils': resolve(
      'packages/twenty-shared/src/utils/isBlockedOutboundHost.ts',
    ),
  },
);
const servers = [],
  log = [];
async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}
const browser = await chromium.launch({
  args: [
    '--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ],
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const sink = await listen(
    express().use((req, res) => {
      log.push({ sink: true });
      res.send('unexpected');
    }),
  );
  const ui = express(),
    apiApp = express();
  const front = await listen(ui),
    back = await listen(apiApp);
  for (const [origin, app] of [
    [front, ui],
    [back, apiApp],
  ]) {
    app.use((req, res, next) => {
      log.push({
        origin,
        path: req.url,
        method: req.method,
        auth: req.headers.authorization,
        cookie: req.headers.cookie,
      });
      next();
    });
    mod.exports.applyCredentialedCors(
      { use: (fn) => app.use(fn), enableCors: (opts) => app.use(cors(opts)) },
      {
        get: (key) =>
          ({
            SERVER_URL: back,
            FRONTEND_URL: front,
            NODE_ENV: 'production',
            AUTH_COOKIE_ALLOWED_ORIGINS: front,
          })[key],
      },
    );
    app.get('/', (req, res) => res.send('<body></body>'));
    app.get(['/client-config', '/rest/open-api/core'], (req, res) =>
      res.json({ ok: true }),
    );
    app.get('/csv', (req, res) => res.send('a,b\n1,2'));
    app.get('/ordinary', (req, res) => res.send('yes'));
    app.get('/redirect', (req, res) => res.redirect(sink));
  }
  for (const api of [front, back]) {
    log.length = 0;
    const page = await browser.newPage();
    const unexpected = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if ([front, back].includes(url.origin)) return;
      unexpected.push(url.origin);
    });
    await page.goto(front);
    await page.evaluate((api) => {
      document.cookie = 'test=1';
      window._env_ = { REACT_APP_SERVER_BASE_URL: api };
    }, api);
    await page.addScriptTag({ content: client });
    assert.deepEqual(
      await page.evaluate((args) => window.run(...args), [api, sink]),
      [true, true, '2', '2', '2', 'yes'],
    );
    assert.deepEqual(unexpected, []);
    assert(
      !log.some(
        (r) =>
          r.sink ||
          r.path.includes('synthetic') ||
          (r.origin === back && r.cookie),
      ),
    );
    assert.deepEqual(
      log
        .filter((r) => r.auth)
        .map((r) => [r.origin, r.path, r.auth])
        .sort(),
      ['/redirect', '/rest/open-api/core'].map((path) => [
        api,
        path,
        'Bearer synthetic',
      ]),
    );
    assert(log.some((r) => r.origin === api && r.path === '/client-config'));
    if (api === back)
      assert(
        log.some(
          (r) => r.method === 'OPTIONS' && r.path === '/rest/open-api/core',
        ),
      );
    console.log(api === front ? 'same-origin PASS' : 'split-origin PASS');
    await page.close();
  }
} finally {
  await browser.close();
  for (const server of servers) server.close();
}
