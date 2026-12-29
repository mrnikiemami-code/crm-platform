// Run at repository root. No network calls or live service credentials.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const web = resolve('packages/twenty-website');
const shared = resolve('packages/twenty-shared/src/utils');
const path = '/.well-known/mcp/server-card.json';
for (const asset of [path, '/llms.txt'])
  assert(!existsSync(web + '/public' + asset));
const { outputFiles } = await build({
  stdin: {
    resolveDir: web + '/src',
    contents: `
    export {GET as catalog} from './app/.well-known/api-catalog/route';
    export {GET as card} from './app/.well-known/mcp/server-card.json/route';
    export {GET as llms} from './app/llms.txt/route';
  `,
  },
  alias: { '@': web + '/src' },
  plugins: [
    {
      name: 'shared-source',
      setup(b) {
        b.onResolve({ filter: /^twenty-shared\/utils$/ }, () => ({
          path: 'shared',
          namespace: 'fixture',
        }));
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          resolveDir: shared,
          contents:
            "export * from './isBlockedOutboundHost';export * from './getMarketplaceDisplayLinks';",
        }));
      },
    },
  ],
  write: false,
  platform: 'node',
  format: 'esm',
  bundle: true,
});
const { catalog, card, llms } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(outputFiles[0].contents).toString('base64')
);
const env = process.env;
delete env.TWENTY_APP_BASE_URL;
delete env.CRM_APP_BASE_URL;
delete env.CRM_API_BASE_URL;
delete env.CRM_WEBSITE_DOCS_BASE_URL;
const req = new Request('https://website.example' + path);
assert.equal((await catalog()).status, 503);
env.CRM_APP_BASE_URL = 'https://ui.example/install/';
for (const api of [
  'https://ui.example/install',
  'https://api.example:8443/v1',
]) {
  if (api.includes('api.')) env.CRM_API_BASE_URL = api;
  env.CRM_WEBSITE_DOCS_BASE_URL = 'https://docs.example/guide';
  const res = await catalog();
  assert.match(res.headers.get('content-type'), /^application\/linkset\+json/);
  const { linkset } = await res.json();
  assert.deepEqual(
    linkset.map((x) => x.anchor),
    ['/rest', '/rest/metadata', '/graphql', '/mcp'].map((x) => api + x),
  );
  assert.equal(linkset[3]['service-desc'][0].href, api + path);
  const jump = await card(req);
  assert.equal(jump.status, 307);
  assert.equal(jump.headers.get('location'), api + path);
  assert.equal((await card(new Request(api + path))).status, 503);
  const body = await (await llms()).text();
  for (const expected of [
    api + '/mcp',
    'https://docs.example/guide/',
    'https://ui.example/install/help',
  ])
    assert(body.includes(expected));
  assert(!/twenty|\{your-workspace/i.test(JSON.stringify(linkset) + body));
}
env.CRM_WEBSITE_DOCS_BASE_URL = 'https://docs.twenty.com';
assert(!/twenty/i.test(await (await llms()).text()));
for (const bad of [
  'https://APP.TWENTY.COM./',
  'https://user:pass@api.example',
  'https://api.example?token=bad',
  '//remote.example',
]) {
  env.CRM_API_BASE_URL = bad;
  for (const result of [await card(req), await catalog(), await llms()])
    assert.equal(result.status, 503);
}
const dockerfile = 'packages/twenty-docker/twenty/Dockerfile';
assert(!existsSync(dockerfile + '.dockerignore'));
assert.equal(
  readFileSync('.dockerignore', 'utf8').trimEnd().split('\n').at(-1),
  'packages/twenty-agent-skills/.codex-plugin',
);
assert(!readFileSync(dockerfile, 'utf8').includes('twenty-agent-skills'));
console.log('Website discovery and CRM Docker context checks PASS');
