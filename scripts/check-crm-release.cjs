// Offline structural checks. Release approval and observation of live traffic
// remain separate. Run after G00, R13 and R14 against the same clean commit.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const phases = [
  'workspace-isolation',
  'auth-mcp-oauth',
  'api-sdk',
  'ai-help-python',
  'sms',
  'bale',
  'telegram',
  'email-calendar',
  'workflow-http-webhook',
  'marketplace-worker',
  'partner-webhook',
  'enterprise-offline',
  'legal-history',
  'ui-fa-en-pwa',
  'website',
  'network-egress',
];

function checkArtifact(scope, rows, sha, decisions) {
  const summary = rows.at(-1);
  assert.equal(summary.scope, scope);
  assert.equal(summary.sha, sha, 'Mixed commit in ' + scope);
  assert.equal(summary.counts.files, rows.length - 1);
  assert(rows.length > 1);
  const files = new Set();
  const reviewed = new Map();
  let literals = 0;
  for (const { file, category, targets, sha256 } of rows.slice(0, -1)) {
    assert(file && !files.has(file) && /^[0-9a-f]{64}$/.test(sha256));
    files.add(file);
    if (!targets.length) continue;
    literals++;
    if (scope === 'source') {
      const decision = decisions.get(file);
      assert(
        decision &&
          decision.sha256 === sha256 &&
          decision.decision &&
          decision.decision !== 'review-required',
        file,
      );
      reviewed.set(file, decision.decision);
      continue;
    }
    if (category === 'test' || category === 'source-map') continue;
    if (
      scope === 'front' &&
      /^packages\/twenty-front\/build\/assets\/StandaloneRichTextWidget-[\w-]+\.js$/.test(
        file,
      ) &&
      targets.length === 1 &&
      targets[0] === 'twenty.com' &&
      [...decisions.values()].some(
        (r) => r.decision === 'rewrite-to-local-help',
      )
    )
      continue;
    if (
      scope === 'server' &&
      file.startsWith('packages/twenty-server/dist/') &&
      file.endsWith('.js')
    ) {
      const source = file.replace('/dist/', '/src/').replace(/\.js$/, '.ts');
      const expected = decisions.get(source);
      if (
        expected &&
        ['issue-comment', 'retired-agreement-template'].includes(
          expected.decision,
        ) &&
        targets.every((t) => expected.targets.includes(t))
      )
        continue;
    }
    throw Error('Review distribution target in ' + file);
  }
  assert.equal(summary.counts.literal, literals);
  return reviewed;
}

function checkEvidence(report, sha) {
  assert.equal(report.sha, sha);
  assert.equal(report.forbiddenConnections, 0);
  assert.equal(report.unresolved, 0);
  for (const key of phases) {
    const row = report.checks[key];
    assert(
      row?.positive === true &&
        row.negative === true &&
        typeof row.evidence === 'string' &&
        row.evidence.trim(),
      key,
    );
  }
  assert(
    typeof report.ownerApproval === 'string' && report.ownerApproval.trim(),
    'Missing approval reference',
  );
}

if (require.main === module) {
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  const dir = process.argv[2] || '.';
  if (dir === '--template') {
    console.log(
      JSON.stringify(
        {
          sha,
          forbiddenConnections: null,
          unresolved: null,
          ownerApproval: '',
          checks: Object.fromEntries(
            phases.map((k) => [
              k,
              { positive: false, negative: false, evidence: '' },
            ]),
          ),
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
  const lines = (name) =>
    read(name + '.jsonl')
      .trimEnd()
      .split('\n')
      .map((l) => JSON.parse(l));
  const rows = lines('reviewed-source');
  assert.equal(rows.pop().sha, sha);
  const decisions = new Map(rows.map((row) => [row.file, row]));
  assert.equal(decisions.size, rows.length);
  for (const scope of ['source', 'website', 'front', 'server']) {
    const list = lines('inventory-' + scope);
    if (scope === 'source') assert.equal(list.length, decisions.size + 1);
    checkArtifact(scope, list, sha, decisions);
    console.log('Inventory verified', scope, list.length - 1);
  }
  checkEvidence(JSON.parse(read('runtime.json')), sha);
  console.log(
    'Evidence fields present. Verify reports and owner approval independently.',
  );
}
module.exports = { checkArtifact, checkEvidence, phases };
