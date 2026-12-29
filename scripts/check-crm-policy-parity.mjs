import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { BLOCKED_OUTBOUND_DOMAINS, isBlockedOutboundHost } from '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts';
import { crowdinConfig } from '../packages/twenty-utils/crowdin-config.ts';

const setup = 'packages/twenty-agent-skills/scripts/setup-mcp.sh';
const registry = readFileSync(setup, 'utf8').match(/^const blocked = (\[.*\]);$/m);
assert.deepEqual(JSON.parse(registry[1]), BLOCKED_OUTBOUND_DOMAINS);
for (const org of ['twenty', 'twentyhq', 'independent', 'twenty-partner']) {
  const env = { CROWDIN_PROJECT_ID: '42', CROWDIN_ORGANIZATION: org.toUpperCase() };
  const prohibited = ['twenty','twentyhq'].includes(org);
  if (prohibited) assert.throws(() => crowdinConfig(env));
  else assert.equal(crowdinConfig(env).CROWDIN_BASE_URL, 'https://' + org + '.api.crowdin.com/api/v2');
  for (const suffix of ['.api.crowdin.com', '.crowdin.com']) {
    const host = org + suffix;
    assert.equal(isBlockedOutboundHost(host), prohibited);
    const result = spawnSync('bash', [setup, '--print-url', host], { encoding: 'utf8' });
    assert.equal(result.status, prohibited ? 1 : 0);
    if (!prohibited) assert.equal(result.stdout.trim(), 'https://' + host + '/mcp');
  }
}
console.log('CRM host policy matches MCP and independent translation settings');
