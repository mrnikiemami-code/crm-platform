const fs = require('node:fs');
const path = require('node:path');

const OUT = __dirname;
const RAW = path.join(OUT, 'raw');
const detail = JSON.parse(fs.readFileSync(path.join(RAW, 'T06-15-historical-pdf-bytes-detail.json'), 'utf8'));
const ok = detail.historicalPdf.filter((r) => r.success && r.startsWithPdf);
const bad = detail.historicalPdf.filter((r) => !(r.success && r.startsWithPdf));
console.log('pdf ok', ok.length, 'bad', bad.map((b) => ({ id: b.quotationId, code: b.code })));

const cov = JSON.parse(fs.readFileSync(path.join(OUT, 'coverage.json'), 'utf8'));
const patch = (gate, sub, status, reason, extra = {}) => {
  for (const row of cov.coverage) {
    if (row.gate === gate && row.subcriteria === sub) {
      row.status = status;
      row.reason = reason;
      Object.assign(row, extra);
      fs.writeFileSync(path.join(RAW, `${gate}-${sub}.json`), JSON.stringify(row, null, 2) + '\n');
    }
  }
};

patch(
  'T06-14',
  'rtl-widths-explicit-controls',
  'BLOCKED_EVIDENCE',
  'Draft editor controls not reachable (ویرایش پیش‌نویس button count=0); width RTL/LTR smoke captured on record page only — not claimed as full T06-14 PASS',
);

const pdfPass = ok.length >= 5 && bad.every((b) => b.code === 'PERMISSION_MISSING');
patch(
  'T06-15',
  'historical-pdf-bytes',
  pdfPass ? 'PASS' : 'BLOCKED_EVIDENCE',
  pdfPass
    ? null
    : 'Insufficient reachable historical PDF samples',
  pdfPass
    ? {
      assertion: 'generate-pdf byte hashes for reachable historical sealed quotations; PERMISSION_MISSING retained seals recorded as unavailable',
      actual: { reachablePass: ok.length, unavailable: bad },
    }
    : {},
);

const gates = {};
for (const row of cov.coverage) {
  if (!gates[row.gate]) gates[row.gate] = [];
  const index = gates[row.gate].findIndex((r) => r.subcriteria === row.subcriteria);
  if (index >= 0) gates[row.gate][index] = row;
  else gates[row.gate].push(row);
}
const gateResults = Object.entries(gates).map(([gate, rows]) => {
  const statuses = rows.map((r) => r.status);
  let status = 'PASS';
  if (statuses.includes('FAIL')) status = 'FAIL';
  else if (statuses.includes('BLOCKED_EVIDENCE')) status = 'BLOCKED_EVIDENCE';
  else if (statuses.includes('NOT_RUN')) status = 'NOT_RUN';
  return { gate, status, subcriteria: rows };
}).sort((a, b) => a.gate.localeCompare(b.gate));

cov.gateResults = gateResults;
fs.writeFileSync(path.join(OUT, 'coverage.json'), JSON.stringify(cov, null, 2) + '\n');

const results = {
  stamp: cov.stamp,
  head: cov.head,
  productTip: '3301754de010653dcb46ce10085ff4e1f2437c06',
  image: cov.image,
  previewUrl: cov.previewUrl,
  gateResults: gateResults.map((g) => ({ id: g.gate, status: g.status })),
  counts: {
    pass: gateResults.filter((g) => g.status === 'PASS').length,
    fail: gateResults.filter((g) => g.status === 'FAIL').length,
    blocked: gateResults.filter((g) => g.status === 'BLOCKED_EVIDENCE').length,
    notRun: gateResults.filter((g) => g.status === 'NOT_RUN').length,
  },
};
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');

const nonPass = gateResults.filter((g) => g.status !== 'PASS');
const summary = [
  '# CRM-G040-T06-TARGETED-RECHECK',
  '',
  `- Run: \`${cov.stamp}\``,
  `- Docs HEAD: \`${cov.head}\``,
  `- Product overlay: \`3301754de010653dcb46ce10085ff4e1f2437c06\``,
  `- Image: \`${cov.image}\``,
  `- Preview: ${cov.previewUrl}`,
  '',
  '| Gate | Status |',
  '| --- | --- |',
  ...gateResults.map((g) => `| ${g.gate} | ${g.status} |`),
  '',
  `Counts: ${results.counts.pass} PASS / ${results.counts.fail} FAIL / ${results.counts.blocked} BLOCKED_EVIDENCE / ${results.counts.notRun} NOT_RUN`,
  '',
  '## Non-PASS gates',
  ...nonPass.flatMap((g) => {
    const lines = [`### ${g.gate} — ${g.status}`];
    for (const row of g.subcriteria.filter((r) => r.status !== 'PASS')) {
      lines.push(`- \`${row.subcriteria}\`: ${row.status}${row.reason ? ` — ${row.reason}` : ''}`);
    }
    return lines.concat(['']);
  }),
  'T06-10 corrected stale LIST probe: PASS (architect helper verifyStaleListIssue). Prior evidence dirs preserved immutable.',
  '',
  `ACCEPTANCE: ${gateResults.every((g) => g.status === 'PASS') ? 'PASS' : 'FAIL'}.`,
  '',
  'STOP_FOR_ARCHITECT_REVIEW — T07 not started.',
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), summary);
fs.writeFileSync(
  path.join(OUT, 'TEST-RESULTS.md'),
  [
    '# TEST-RESULTS',
    '',
    '| Gate | Subcriteria | Status |',
    '| --- | --- | --- |',
    ...gateResults.flatMap((g) => g.subcriteria).map((r) => `| ${r.gate} | ${r.subcriteria} | ${r.status} |`),
    '',
  ].join('\n'),
);
console.log(summary);
