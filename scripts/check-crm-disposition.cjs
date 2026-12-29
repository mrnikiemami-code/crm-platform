// Run after crm-release-inventory.cjs source. Never infer network activity
// from a string match, or treat unknown executable literals as accepted.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const ledger = new Map();
const read = file => fs.readFileSync(file, 'utf8').trimEnd().split('\n');
for (const line of read('docs/architecture/goal-040/brand-privacy/R15-DESTINATIONS.tsv').slice(1)) {
  const [file, hash, decision] = line.split('\t');
  assert(file && decision && /^[a-f0-9]{64}$/.test(hash) && !ledger.has(file));
  ledger.set(file, { hash, decision });
}
const rows = read('inventory-source.jsonl').map(line => JSON.parse(line));
const summary = rows.pop();
assert.equal(summary.scope, 'source');
assert.equal(rows.length, summary.counts.files);
assert.equal(new Set(rows.map(r => r.file)).size, rows.length);
if (process.env.GITHUB_SHA) assert.equal(summary.sha, process.env.GITHUB_SHA);
const counts = {};
const output = fs.openSync('reviewed-source.jsonl', 'w');
let literals = 0;
for (const row of rows) {
  const { file, sha256, category, targets } = row;
  let decision = row.indicators ? 'indicator-only' : 'no-target-literal';
  if (targets.length) {
    literals++;
    const entry = ledger.get(file);
    if (entry) {
      decision = entry.hash === sha256 ? entry.decision : 'review-required';
      ledger.delete(file);
    } else if (file.startsWith('packages/twenty-docs/')) {
      decision = 'standalone-docs-excluded';
    } else if (category === 'test') {
      decision = 'test-only';
    } else if (category === 'notice' && /(?:LICENSE|NOTICE|COPYING|\.mdx?$)/.test(file)) {
      decision = 'preserve-notice';
    } else if (/^(docs\/|\.github\/CONTRIBUTING\.md$)/.test(file)) {
      decision = 'engineering-notes';
    } else if (/^scripts\/check-[\w-]+\.mjs$/.test(file) || file === '.github/workflows/crm-g00.yml') {
      decision = 'audit-fixture';
    } else {
      decision = 'review-required';
    }
  }
  if (decision === 'review-required') console.error('Review', JSON.stringify(file));
  counts[decision] = (counts[decision] || 0) + 1;
  fs.writeSync(output, JSON.stringify({ ...row, decision }) + '\n');
}
fs.writeSync(output, JSON.stringify({ sha: summary.sha, counts }) + '\n');
fs.closeSync(output);
console.log(JSON.stringify({ sha: summary.sha, counts }));
assert.equal(literals, summary.counts.literal);
assert.equal(ledger.size, 0, 'Stale entries: ' + [...ledger.keys()].join(', '));
assert(!counts['review-required'], 'New or changed executable destination references');
