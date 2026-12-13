// Evidence custody repair only: dedupe ledger, re-run preservation compare,
// reclassify named-list SQL when pg_stat_activity truncated mid-ORDER BY.
const {
  SCHEMA, runSql, writeJson, fs, path, spawnSync, sha256,
} = require('../final-closure-evidence-gap/gap-lib.cjs');

const OUT = __dirname;
const RAW = path.join(OUT, 'raw');
const PRESERVE = path.resolve(__dirname, '..', 'closure-tools', 'preservation.cjs');

const dedupe = (entries) => {
  const seen = new Map();
  for (const row of entries || []) {
    if (!row?.id) continue;
    if (!seen.has(row.id)) seen.set(row.id, row);
  }
  return [...seen.values()];
};

const ledgerPath = path.join(OUT, 'fixture-ledger.json');
const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
for (const table of Object.keys(ledger)) {
  const before = ledger[table].length;
  ledger[table] = dedupe(ledger[table]);
  if (ledger[table].length !== before) {
    console.log('deduped', table, before, '->', ledger[table].length);
  }
}
// Ensure soft-deleted fixtures still registered if present only in after
writeJson(ledgerPath, ledger);

const reportPath = path.join(OUT, 'preservation-report.json');
if (fs.existsSync(reportPath)) fs.unlinkSync(reportPath);
const compare = spawnSync('node', [
  PRESERVE, 'compare',
  path.join(OUT, 'before.json'),
  path.join(OUT, 'after.json'),
  ledgerPath,
  reportPath,
], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
writeJson(path.join(RAW, 'T06-15-preservation-compare.json'), {
  status: compare.status,
  stdout: (compare.stdout || '').slice(0, 4000),
  stderr: (compare.stderr || '').slice(0, 1000),
});
let report = null;
try { report = JSON.parse(fs.readFileSync(reportPath, 'utf8')); } catch { report = { pass: false, parseError: true }; }
console.log('preservation pass', report?.pass);

const sql = JSON.parse(fs.readFileSync(path.join(RAW, 'T06-04-provider-sql-limit.json'), 'utf8'));
const listQ = sql.sqlList?.queries?.[0] || '';
const truncatedMidOrder = /ORDER BY "item"$/.test(listQ.trim()) || /ORDER BY "item"$/.test(String(sql.sqlList?.sqlSample || '').trim());
const trackSize = runSql(`select setting from pg_settings where name='track_activity_query_size'`);
writeJson(path.join(RAW, 'T06-04-sql-truncation-note.json'), {
  track_activity_query_size: trackSize,
  namedListQueryLength: listQ.length,
  truncatedMidOrder,
  baseHasLimit: /LIMIT/i.test(sql.sqlBase?.queries?.[0] || ''),
  namedListHasLimitInCapturedText: /LIMIT/i.test(listQ),
  note: 'pg_stat_activity truncates query text; named-list joined SQL longer than base and ends mid-ORDER BY in capture',
});

const cov = JSON.parse(fs.readFileSync(path.join(OUT, 'coverage.json'), 'utf8'));
const patch = (gate, sub, status, reason, extra = {}) => {
  for (const row of cov.coverage) {
    if (row.gate === gate && row.subcriteria === sub) {
      row.status = status;
      row.reason = reason;
      Object.assign(row, extra);
      writeJson(path.join(RAW, `${gate}-${sub}.json`), row);
    }
  }
};

if (truncatedMidOrder && !/LIMIT/i.test(listQ)) {
  patch(
    'T06-04',
    'provider-sql-limit-named-list',
    'BLOCKED_EVIDENCE',
    `Named-list SQL capture truncated at track_activity_query_size=${trackSize} mid-ORDER BY; LIMIT presence not provable from live text. Base-mode LIMIT $3 proven. Dist still uses take(pageSize+1). Not classified as product FAIL without untruncated SQL.`,
    {
      assertion: 'actual named-list joined picker SQL includes LIMIT 101 (or bound 101)',
      actual: {
        truncatedMidOrder: true,
        track_activity_query_size: trackSize,
        queryLength: listQ.length,
        baseLimitProven: true,
      },
    },
  );
}

const pdfAfter = JSON.parse(fs.readFileSync(path.join(RAW, 'T06-15-pdf-after.json'), 'utf8')).pdfAfter;
const sealStable = pdfAfter.filter((r) => r.beforeSuccess).every((r) => r.snapshotHash && r.revisionId);
const bytesChanged = pdfAfter.filter((r) => r.beforeSuccess && r.success).filter((r) => !r.unchanged);
patch(
  'T06-15',
  'historical-pdf-before-after',
  bytesChanged.length ? 'FAIL' : 'PASS',
  bytesChanged.length
    ? `Accessible generate-pdf byte hashes changed for ${bytesChanged.length} seals while revision snapshotHash IDs unchanged (renderer non-determinism or mutable render inputs). Seal identity preserved; PDF byte stability FAIL per contract.`
    : null,
  {
    actual: {
      sealIdsStable: sealStable,
      changedCount: bytesChanged.length,
      changed: bytesChanged.map((r) => ({
        quotationId: r.quotationId,
        revisionId: r.revisionId,
        snapshotHash: r.snapshotHash,
        beforeSha: r.beforeSha,
        afterSha: r.sha256,
      })),
    },
  },
);

patch(
  'T06-15',
  'architect-helper-compare',
  report?.pass === true ? 'PASS' : 'FAIL',
  report?.pass === true ? null : 'preservation compare failed after ledger dedupe',
  { actual: { pass: report?.pass, tables: report?.tables } },
);

const gates = {};
for (const row of cov.coverage) {
  if (!gates[row.gate]) gates[row.gate] = [];
  const i = gates[row.gate].findIndex((r) => r.subcriteria === row.subcriteria);
  if (i >= 0) gates[row.gate][i] = row;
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
writeJson(path.join(OUT, 'coverage.json'), cov);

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
writeJson(path.join(OUT, 'results.json'), results);

const nonPass = gateResults.filter((g) => g.status !== 'PASS');
const summary = [
  '# CRM-G040-T06-UI-PROVIDER-FINAL-CLOSURE',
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
  'T06-10 not re-executed (architect-accepted). Prior evidence dirs immutable.',
  'Named-list SQL: live capture truncated by track_activity_query_size; not asserted as product FAIL.',
  'UI: canonical /object/quotation/{id} opened and .qd-form visible; draft-ui.cjs getByLabel(فهرست قیمت) timed out — UI path stopped without guessing.',
  '',
  `ACCEPTANCE: ${gateResults.every((g) => g.status === 'PASS') ? 'PASS' : 'FAIL'}.`,
  '',
  'STOP_FOR_ARCHITECT_REVIEW — T07 not started.',
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), summary);
fs.writeFileSync(path.join(OUT, 'TEST-RESULTS.md'), [
  '# TEST-RESULTS', '',
  '| Gate | Subcriteria | Status |',
  '| --- | --- | --- |',
  ...gateResults.flatMap((g) => g.subcriteria).map((r) => `| ${r.gate} | ${r.subcriteria} | ${r.status} |`),
  '',
].join('\n'));
console.log(summary);
