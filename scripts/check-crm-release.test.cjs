const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  checkArtifact,
  checkEvidence,
  phases,
} = require('./check-crm-release.cjs');
const sha = 'a'.repeat(40);
test('reject mixed commits, unexpected targets and incomplete scans', () => {
  const rows = [
    {
      file: 'packages/twenty-website/.next/static/a.js',
      sha256: 'a'.repeat(64),
      category: 'core',
      targets: [],
    },
    { scope: 'website', sha, counts: { files: 1, literal: 0 } },
  ];
  checkArtifact('website', rows, sha);
  assert.throws(() => checkArtifact('website', rows, 'b'.repeat(40)), /Mixed/);
  assert.throws(() => checkArtifact('website', rows.slice(1), sha));
  rows[0].targets = ['vendor.invalid'];
  rows[1].counts.literal++;
  assert.throws(
    () => checkArtifact('website', rows, sha),
    /Review distribution/,
  );
});
test('require separate positive and negative evidence including independent services', () => {
  const report = {
    sha,
    ownerApproval: 'fixture',
    forbiddenConnections: 0,
    unresolved: 0,
    checks: Object.fromEntries(
      phases.map((k) => [
        k,
        { positive: true, negative: true, evidence: 'fixture' },
      ]),
    ),
  };
  checkEvidence(report, sha);
  for (const k of ['bale', 'telegram', 'sms']) {
    report.checks[k].negative = false;
    assert.throws(() => checkEvidence(report, sha));
    report.checks[k].negative = true;
  }
  assert.throws(() => checkEvidence({ ...report, ownerApproval: '' }, sha));
  assert.throws(() =>
    checkEvidence({ ...report, forbiddenConnections: 1 }, sha),
  );
  assert.throws(() => checkEvidence({ ...report, unresolved: 1 }, sha));
});
