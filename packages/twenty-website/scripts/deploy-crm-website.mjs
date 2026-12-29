import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { isBlockedOutboundHost } from '../../twenty-shared/src/utils/isBlockedOutboundHost.ts';

const websiteDir = dirname(dirname(fileURLToPath(import.meta.url)));
const localConfig = JSON.parse(readFileSync(join(websiteDir, 'wrangler.jsonc'), 'utf8'));
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const isDomain = (host) => {
  const labels = host.split('.');
  return host.length <= 253 && labels.length >= 2 && labels.every((part) => label.test(part)) && !/^\d+$/.test(labels.at(-1));
};

export function createCrmWranglerConfig(environment, env) {
  if (!['dev', 'prod'].includes(environment)) {
    throw new Error('Choose dev or prod');
  }
  const prefix = `CRM_CF_${environment.toUpperCase()}_`;
  const accountId = env[prefix + 'ACCOUNT_ID'];
  const worker = env[prefix + 'WORKER_NAME'];
  const bucket = env[prefix + 'R2_BUCKET'];
  const preview = env[prefix + 'PREVIEW_DOMAIN'];
  const hosts = (env[prefix + 'HOSTS'] ?? '').split(',').map((host) => host.trim().toLowerCase());

  if (
    !/^[a-f0-9]{32}$/i.test(accountId ?? '') ||
    !label.test(worker ?? '') ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket ?? '') ||
    worker === localConfig.name ||
    bucket === localConfig.r2_buckets[0].bucket_name ||
    !label.test(preview ?? '') ||
    isBlockedOutboundHost(`${preview}.workers.dev`) ||
    hosts.some((host) => !isDomain(host) || isBlockedOutboundHost(host)) ||
    new Set(hosts).size !== hosts.length
  ) {
    throw new Error(`Configure independent CRM Cloudflare ${environment} account, worker, R2, preview subdomain and custom hosts`);
  }

  return {
    ...localConfig,
    account_id: accountId,
    name: worker,
    preview_urls: true,
    routes: hosts.map((pattern) => ({ pattern, custom_domain: true })),
    r2_buckets: [{ binding: 'NEXT_INC_CACHE_R2_BUCKET', bucket_name: bucket }],
    services: [{ binding: 'WORKER_SELF_REFERENCE', service: worker }],
    vars: { CF_WORKER_NAME: worker, CF_PREVIEW_DOMAIN: preview },
  };
}

function main() {
  const [environment, option, ...extra] = process.argv.slice(2);
  if (extra.length || (option && option !== '--dry-run')) {
    throw new Error('Usage: deploy-crm-website.mjs dev|prod [--dry-run]');
  }
  const config = createCrmWranglerConfig(environment, process.env);
  if (option === '--dry-run') {
    console.log(JSON.stringify(config, null, 2));
    return;
  }

  const prefix = `CRM_CF_${environment.toUpperCase()}_`;
  const token = process.env[prefix + 'API_TOKEN'];
  const scriptsToken = process.env[prefix + 'WORKERS_SCRIPTS_API_TOKEN'];
  if (!token || !scriptsToken || !/^[A-Za-z0-9_-]+$/.test(process.env.DEPLOYMENT_ID ?? '')) {
    throw new Error('Configure environment-specific CRM API tokens and a unique DEPLOYMENT_ID');
  }
  // OpenNext's skew protection reads process.env after Wrangler vars.
  // Bind both paths to the same approved config; never inherit another account.
  const env = {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: config.account_id,
    CF_ACCOUNT_ID: config.account_id,
    CLOUDFLARE_API_TOKEN: token,
    CF_API_TOKEN: token,
    CF_WORKERS_SCRIPTS_API_TOKEN: scriptsToken,
    CF_WORKER_NAME: config.name,
    CF_PREVIEW_DOMAIN: config.vars.CF_PREVIEW_DOMAIN,
  };
  for (const key of ['CLOUDFLARE_API_KEY', 'CF_API_KEY', 'CLOUDFLARE_EMAIL', 'CF_EMAIL']) {
    delete env[key];
  }

  const configName = `.crm-wrangler-${environment}-${randomUUID()}.json`;
  const configPath = join(websiteDir, configName);
  writeFileSync(configPath, JSON.stringify(config, null, 2), { flag: 'wx', mode: 0o600 });
  try {
    for (const command of ['build', 'deploy']) {
      const result = spawnSync('opennextjs-cloudflare', [command, '--config', configName], {
        cwd: websiteDir,
        env,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      });
      if (result.error || result.status !== 0) {
        throw new Error(`OpenNext ${command} failed`);
      }
    }
  } finally {
    unlinkSync(configPath);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
