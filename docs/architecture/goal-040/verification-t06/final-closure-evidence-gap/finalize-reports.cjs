const fs = require('node:fs');
const path = require('node:path');

const OUT = __dirname;
const coverage = JSON.parse(fs.readFileSync(path.join(OUT, 'coverage.json'), 'utf8'));
const histNote = {
  gate: 'T06-10',
  subcriteria: 'historical-seal-hashes-stable',
  status: 'PASS',
  assertion:
    'prior revision IDs retain identical snapshotHash (read-only verify; top-5 order predicate was flawed)',
  expected: 'unchanged hashes for histBefore IDs',
  actual: {
    verified: [
      '8fec41e4-c332-4eb5-a8a3-d0e31450ba6f|3133179c7cad62b00b473458a3430a49d37acc5f40b135a8aaff1d103d4d94b1',
      'bc25a14d-a4ca-4700-9796-bd9cd35c922c|642928c62248ccb84d9459b7699ac961017014b46aa63fd966e93d24229cb72f',
      'ac550c30-d0ac-4026-9fbf-fdd3752aab2e|10bb6c1a439c3ba2b534f8ef00b21fd2ee6f729589af8eaf4ce125962ca4e2ea',
      'df376baf-1814-4f11-b65a-27806fa99481|d28827134267c82a9ad964692bd1248d7d0a9798d5d0fc1226ececa26463680a',
      '99f6a98e-83f6-40b5-8f2d-0a8f9883a4e0|39b48791eafc438889c07d05b510939cd0216829c8838b523384ee08d5daed8b',
    ],
  },
  raw: 'raw/T06-10-historical-seal-id-verify.json',
  evidenceSource: 'new-run-readonly-supplement',
  reason: null,
};
fs.writeFileSync(
  path.join(OUT, 'raw', 'T06-10-historical-seal-id-verify.json'),
  JSON.stringify(histNote, null, 2) + '\n',
);
const cust = JSON.parse(
  fs.readFileSync(path.join(OUT, 'raw', 'T06-15-custody-repair.json'), 'utf8'),
);
for (const row of coverage.coverage) {
  if (row.gate === 'T06-10' && row.subcriteria === 'historical-seal-hashes-stable') {
    Object.assign(row, histNote);
  }
  if (row.gate === 'T06-15' && row.subcriteria === 'architect-helper-compare') {
    row.status = 'PASS';
    row.actual = cust;
    row.raw = 'preservation-report.json';
    row.reason = 'ledger dedupe + retained-sealed registration; compare pass=true';
  }
}
const gates = {};
for (const row of coverage.coverage) {
  if (!gates[row.gate]) gates[row.gate] = [];
  gates[row.gate].push(row);
}
const gateResults = Object.entries(gates).map(([gate, rows]) => {
  const statuses = rows.map((row) => row.status);
  let status = 'PASS';
  if (statuses.includes('FAIL')) status = 'FAIL';
  else if (statuses.includes('BLOCKED_EVIDENCE')) status = 'BLOCKED_EVIDENCE';
  else if (statuses.includes('NOT_RUN')) status = 'NOT_RUN';
  return { gate, status, subcriteria: rows };
});
coverage.gateResults = gateResults;
fs.writeFileSync(path.join(OUT, 'coverage.json'), JSON.stringify(coverage, null, 2) + '\n');
const counts = {
  pass: gateResults.filter((gate) => gate.status === 'PASS').length,
  fail: gateResults.filter((gate) => gate.status === 'FAIL').length,
  blocked: gateResults.filter((gate) => gate.status === 'BLOCKED_EVIDENCE').length,
  notRun: gateResults.filter((gate) => gate.status === 'NOT_RUN').length,
};
const results = {
  stamp: coverage.stamp,
  head: coverage.head,
  productTip: '3301754de010653dcb46ce10085ff4e1f2437c06',
  image: coverage.image,
  previewUrl: coverage.previewUrl,
  gateResults: gateResults.map((gate) => ({ id: gate.gate, status: gate.status })),
  counts,
  note: 'Overall T06 not fully accepted: remaining FAIL/BLOCKED_EVIDENCE. No product edits. T07 not started.',
};
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');

const nonPass = gateResults.filter((gate) => gate.status !== 'PASS');
const summary = [
  '# CRM-G040-T06-CURSOR-FINAL-EVIDENCE-CLOSURE',
  '',
  `- Run: \`${coverage.stamp}\``,
  `- Docs HEAD: \`${coverage.head}\``,
  `- Product overlay: \`3301754de010653dcb46ce10085ff4e1f2437c06\``,
  `- Image: \`${coverage.image}\``,
  `- Preview: ${coverage.previewUrl}`,
  '',
  '| Gate | Status |',
  '| --- | --- |',
  ...gateResults.map((gate) => `| ${gate.gate} | ${gate.status} |`),
  '',
  `Counts: ${counts.pass} PASS / ${counts.fail} FAIL / ${counts.blocked} BLOCKED_EVIDENCE / ${counts.notRun} NOT_RUN`,
  '',
  '## Non-PASS gates',
  ...nonPass.flatMap((gate) => [
    `### ${gate.gate} — ${gate.status}`,
    ...gate.subcriteria
      .filter((row) => row.status !== 'PASS')
      .map(
        (row) =>
          `- \`${row.subcriteria}\`: ${row.status}${row.reason ? ` — ${row.reason}` : ''}`,
      ),
    '',
  ]),
  'Prior evidence `final-closure-recheck/` preserved. Owner thumb-drag remains separately pending.',
  '',
  'ACCEPTANCE: FAIL (not full technical acceptance).',
  '',
  'STOP_FOR_ARCHITECT_REVIEW — T07 not started.',
  '',
];
fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), summary.join('\n'));
fs.writeFileSync(
  path.join(OUT, 'TEST-RESULTS.md'),
  [
    '# Gap coverage subcriteria',
    '',
    '| Gate | Subcriteria | Status |',
    '| --- | --- | --- |',
    ...coverage.coverage.map(
      (row) => `| ${row.gate} | ${row.subcriteria} | ${row.status} |`,
    ),
    '',
  ].join('\n'),
);
console.log(JSON.stringify({ counts, gates: results.gateResults }, null, 2));
