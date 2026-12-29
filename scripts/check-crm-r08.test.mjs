import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

import { getCrowdinBaseUrl } from '../packages/twenty-utils/crowdin-normalizer/utils/get-crowdin-base-url.util.ts';
import { getOneleetTrustApiUrl } from '../packages/twenty-server/src/engine/core-modules/dpa/constants/oneleet-trust.constant.ts';
import { createCrmWranglerConfig } from '../packages/twenty-website/scripts/deploy-crm-website.mjs';
import { validateNotificationUrl } from './validate-crm-notification.mjs';

const root = resolve(import.meta.dirname, '..');
const webDir = join(root, 'packages/twenty-website');
const deployScript = join(webDir, 'scripts/deploy-crm-website.mjs');
const fixture = {
  CRM_CF_DEV_ACCOUNT_ID: 'a'.repeat(32),
  CRM_CF_DEV_WORKER_NAME: 'crm-fixture-dev',
  CRM_CF_DEV_R2_BUCKET: 'crm-fixture-dev-cache',
  CRM_CF_DEV_PREVIEW_DOMAIN: 'crm-fixture',
  CRM_CF_DEV_HOSTS: 'dev.crm.example.invalid,www.dev.crm.example.invalid',
  CRM_CF_DEV_API_TOKEN: 'synthetic-api-token',
  CRM_CF_DEV_WORKERS_SCRIPTS_API_TOKEN: 'synthetic-scripts-token',
  DEPLOYMENT_ID: 'synthetic-build',
};

test('Crowdin origin independent, rejects missing, old and ambiguous origins', () => {
  assert.equal(getCrowdinBaseUrl('https://api.crowdin.com'), 'https://api.crowdin.com');
  assert.equal(getCrowdinBaseUrl('https://crm-fixture.api.crowdin.com/'), 'https://crm-fixture.api.crowdin.com');
  for (const input of ['', 'https://twenty.api.crowdin.com', 'https://TWENTY.api.crowdin.com/', 'https://twenty.api.crowdin.com.', 'https://twentyhq.api.crowdin.com', 'https://evil.invalid', 'http://api.crowdin.com', 'https://api.crowdin.com@evil.invalid', 'https://api.crowdin.com/x', 'https://api.crowdin.com?x=1']) {
    assert.throws(() => getCrowdinBaseUrl(input), /independent/);
  }
});

test('real normalizer transport uses approved URL, token and no redirect; invalid destination never dispatches', async () => {
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('.') && !specifier.endsWith('.ts') &&
          context.parentURL?.includes('/crowdin-normalizer/')) {
        return next(specifier + '.ts', context);
      }
      return next(specifier, context);
    },
  });
  const { crowdinRequest } = await import('../packages/twenty-utils/crowdin-normalizer/utils/crowdin-request.util.ts');
  hook.deregister();
  const oldFetch = globalThis.fetch;
  const oldOrigin = process.env.CROWDIN_BASE_URL;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };
  try {
    process.env.CROWDIN_BASE_URL = 'https://crm-fixture.api.crowdin.com';
    assert.deepEqual(await crowdinRequest({ token: 'synthetic', projectId: 123 }, '/projects/123'), { data: [] });
    assert.equal(calls[0].url, 'https://crm-fixture.api.crowdin.com/api/v2/projects/123');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer synthetic');
    assert.equal(calls[0].options.redirect, 'error');
    process.env.CROWDIN_BASE_URL = 'https://twenty.api.crowdin.com';
    await assert.rejects(crowdinRequest({ token: 'synthetic', projectId: 123 }, '/projects/123'), /independent/);
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldOrigin === undefined) delete process.env.CROWDIN_BASE_URL;
    else process.env.CROWDIN_BASE_URL = oldOrigin;
  }
});

test('Crowdin workflow preflight refuses an absent or malformed project ID', () => {
  const env = { ...process.env, CROWDIN_BASE_URL: 'https://crm-fixture.api.crowdin.com', CRM_CROWDIN_DOCS_MT_ENGINE_ID: '', CRM_CROWDIN_DOCS_AI_PROMPT_ID: '' };
  for (const id of ['', '0', '1;test', '123']) {
    const result = spawnSync(process.execPath, ['scripts/validate-crm-crowdin.mjs'], { cwd: root, env: { ...env, CROWDIN_PROJECT_ID: id }, encoding: 'utf8' });
    assert.equal(result.status === 0, id === '123', result.stderr);
  }
});

test('Trust Center accepts independent tenant and rejects previous account and malformed destinations', () => {
  assert.equal(getOneleetTrustApiUrl('https://api.oneleet.com/api/v1/tenants/crm-fixture/trust'), 'https://api.oneleet.com/api/v1/tenants/crm-fixture/trust');
  for (const url of ['', 'https://api.oneleet.com/api/v1/tenants/twenty/trust', 'https://api.oneleet.com/api/v1/tenants/TWENTYHQ/trust', 'https://api.oneleet.com/api/v1/tenants/%74wenty/trust', 'https://api.oneleet.com.evil.invalid/api/v1/tenants/crm/trust']) assert.throws(() => getOneleetTrustApiUrl(url));
});

test('notification only accepts HTTPS and refuses upstream domains even with subdomains/ports', () => {
  assert.equal(validateNotificationUrl('https://notify.crm.example.invalid/hook?key=synthetic'), 'https://notify.crm.example.invalid/hook?key=synthetic');
  for (const url of ['', 'http://notify.crm.example.invalid/', 'https://engineering.twenty.com/s/hook', 'https://engineering.twenty.com.:443/hook', 'https://twenty.api.crowdin.com/hook', 'https://a:b@notify.crm.example.invalid/hook']) assert.throws(() => validateNotificationUrl(url));
});

test('Wrangler local config has no public routes, generated config preserves R2, self-reference and skew', () => {
  const local = JSON.parse(readFileSync(join(webDir, 'wrangler.jsonc'), 'utf8'));
  assert.equal(local.workers_dev, false);
  assert.equal(local.preview_urls, false);
  assert.equal(local.routes, undefined);
  assert.equal(local.account_id, undefined);
  const config = createCrmWranglerConfig('dev', fixture);
  assert.equal(config.name, fixture.CRM_CF_DEV_WORKER_NAME);
  assert.equal(config.account_id, fixture.CRM_CF_DEV_ACCOUNT_ID);
  assert.equal(config.r2_buckets[0].bucket_name, fixture.CRM_CF_DEV_R2_BUCKET);
  assert.equal(config.services[0].service, config.name);
  assert.equal(config.vars.CF_WORKER_NAME, config.name);
  assert.equal(config.vars.CF_PREVIEW_DOMAIN, fixture.CRM_CF_DEV_PREVIEW_DOMAIN);
  assert.equal(config.preview_urls, true);
  assert.deepEqual(config.routes.map(({ pattern }) => pattern), fixture.CRM_CF_DEV_HOSTS.split(','));
  assert.equal(config.assets.binding, 'ASSETS');
  assert.ok(config.compatibility_flags.includes('global_fetch_strictly_public'));
  assert.ok(!JSON.stringify(config).includes('synthetic-api-token'));
  assert.throws(() => createCrmWranglerConfig('prod', fixture));
});

test('deployment config refuses missing, vendor, duplicate and confused inputs', () => {
  for (const override of [
    { CRM_CF_DEV_ACCOUNT_ID: '' }, { CRM_CF_DEV_HOSTS: 'twenty.com' },
    { CRM_CF_DEV_HOSTS: 'www.twenty-main.com' }, { CRM_CF_DEV_HOSTS: 'twentyhq.workers.dev' },
    { CRM_CF_DEV_PREVIEW_DOMAIN: 'twentyhq' }, { CRM_CF_DEV_HOSTS: 'https://crm.example.invalid' },
    { CRM_CF_DEV_HOSTS: 'dev.crm.example.invalid,dev.crm.example.invalid' },
    { CRM_CF_DEV_WORKER_NAME: 'crm-website-local' }, { CRM_CF_DEV_R2_BUCKET: '' },
  ]) assert.throws(() => createCrmWranglerConfig('dev', { ...fixture, ...override }));
});

test('deployment dry run emits config only and requires no token; invalid deployment does not spawn', () => {
  const dry = spawnSync(process.execPath, [deployScript, 'dev', '--dry-run'], { cwd: webDir, env: { ...fixture, CRM_CF_DEV_API_TOKEN: '', CRM_CF_DEV_WORKERS_SCRIPTS_API_TOKEN: '' }, encoding: 'utf8' });
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(JSON.parse(dry.stdout).name, fixture.CRM_CF_DEV_WORKER_NAME);
  const denied = spawnSync(process.execPath, [deployScript, 'dev'], { cwd: webDir, env: { ...fixture, CRM_CF_DEV_API_TOKEN: '' }, encoding: 'utf8' });
  assert.notEqual(denied.status, 0);
  assert.match(denied.stderr, /environment-specific CRM API tokens/);
});

test('deploy launcher hands identical validated config and environment to both CLI phases (fake executable, no network)', { skip: process.platform === 'win32' }, () => {
  const temp = mkdtempSync(join(tmpdir(), 'crm-r08-'));
  const output = join(temp, 'calls.jsonl');
  try {
    writeFileSync(join(temp, 'opennextjs-cloudflare'), `#!${process.execPath}
const fs = require('node:fs');
const [command, flag, configFile] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile,'utf8'));
fs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify({command,flag,configFile,config,account:process.env.CF_ACCOUNT_ID,worker:process.env.CF_WORKER_NAME,preview:process.env.CF_PREVIEW_DOMAIN,token:process.env.CLOUDFLARE_API_TOKEN,legacy:process.env.CLOUDFLARE_API_KEY})+'\\n');
`, { mode: 0o700 });
    const result = spawnSync(process.execPath, [deployScript, 'dev'], {
      cwd: webDir, encoding: 'utf8',
      env: { ...process.env, ...fixture, PATH: temp + ':' + process.env.PATH, FIXTURE_LOG: output, CF_ACCOUNT_ID: 'old', CF_WORKER_NAME: 'old', CF_PREVIEW_DOMAIN: 'twentyhq', CLOUDFLARE_API_KEY: 'old', CLOUDFLARE_API_TOKEN: 'old' },
    });
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(output, 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(calls.map(({ command }) => command), ['build', 'deploy']);
    for (const call of calls) {
      assert.equal(call.flag, '--config');
      assert.equal(call.configFile, calls[0].configFile);
      assert.deepEqual(call.config, calls[0].config);
      assert.equal(call.account, fixture.CRM_CF_DEV_ACCOUNT_ID);
      assert.equal(call.worker, fixture.CRM_CF_DEV_WORKER_NAME);
      assert.equal(call.preview, fixture.CRM_CF_DEV_PREVIEW_DOMAIN);
      assert.equal(call.token, fixture.CRM_CF_DEV_API_TOKEN);
      assert.equal(call.legacy, undefined);
    }
    assert.ok(!readdirSync(webDir).includes(calls[0].configFile));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('favicon source uses configured origin with bundled and initials fallback, no vendor optimizer entry', () => {
  const component = readFileSync(join(webDir, 'src/app-preview/primitives/FaviconLogo.tsx'), 'utf8');
  const config = readFileSync(join(webDir, 'next.config.mjs'), 'utf8');
  assert.match(component, /NEXT_PUBLIC_CRM_ICON_BASE_URL/);
  assert.match(component, /getPublicWebsiteHttpsDestination/);
  assert.match(component, /sharedAssetUrls\.companyLogoForDomain/);
  assert.match(component, /FaviconFallbackFrame/);
  assert.ok(!component.includes('twenty-icons.com'));
  assert.ok(!config.includes('twenty-icons.com'));
});
