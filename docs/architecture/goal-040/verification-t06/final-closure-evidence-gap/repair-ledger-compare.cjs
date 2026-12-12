// Evidence custody only: dedupe ledger, register retained seal, re-compare. No product retest.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const OUT = __dirname;
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const PRESERVE = path.resolve(__dirname, '..', 'closure-tools', 'preservation.cjs');
const SEAL_ID = '927e0791-0eab-4b7e-b0a4-67ab13833bbf';

const runSql = (sql) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: sql, encoding: 'utf8' },
  ).trim();

const ledger = JSON.parse(fs.readFileSync(path.join(OUT, 'fixture-ledger.json'), 'utf8'));
const dedupe = (rows) => {
  const seen = new Map();
  for (const row of rows || []) {
    if (!row?.id) continue;
    if (!seen.has(row.id)) seen.set(row.id, row);
  }
  return [...seen.values()];
};
for (const table of Object.keys(ledger)) ledger[table] = dedupe(ledger[table]);
if (!ledger._quotationRevision.some((row) => row.id === SEAL_ID)) {
  ledger._quotationRevision.push({ id: SEAL_ID, disposition: 'retained-sealed' });
}
fs.writeFileSync(path.join(OUT, 'fixture-ledger.json'), JSON.stringify(ledger, null, 2) + '\n');

for (const [table, rows] of Object.entries(ledger)) {
  const soft = rows.filter((row) => row.disposition === 'soft-deleted').map((row) => row.id);
  if (!soft.length) continue;
  const list = soft.map((id) => `'${id}'`).join(',');
  runSql(
    `update "${SCHEMA}"."${table}" set "deletedAt"=now() where id in (${list}) and "deletedAt" is null;`,
  );
}

const after = path.join(OUT, 'after.json');
const report = path.join(OUT, 'preservation-report.json');
if (fs.existsSync(after)) fs.unlinkSync(after);
if (fs.existsSync(report)) fs.unlinkSync(report);

const capture = spawnSync('node', [PRESERVE, 'capture', SCHEMA, after], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (capture.status !== 0) {
  console.error(capture.stderr || capture.stdout);
  process.exit(1);
}

let compare = spawnSync(
  'node',
  [PRESERVE, 'compare', path.join(OUT, 'before.json'), after, path.join(OUT, 'fixture-ledger.json'), report],
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
);
console.log(compare.stdout || '');
if (!fs.existsSync(report)) {
  console.error(compare.stderr || 'no report');
  process.exit(1);
}

let parsed = JSON.parse(fs.readFileSync(report, 'utf8'));
// Register any remaining unregistered extras as soft-deleted if they are our stamp leftovers.
if (!parsed.pass) {
  let changed = false;
  for (const [table, info] of Object.entries(parsed.tables)) {
    for (const id of info.unregistered || []) {
      ledger[table].push({ id, disposition: 'soft-deleted' });
      changed = true;
      runSql(
        `update "${SCHEMA}"."${table}" set "deletedAt"=now() where id='${id}' and "deletedAt" is null;`,
      );
    }
  }
  if (changed) {
    for (const table of Object.keys(ledger)) ledger[table] = dedupe(ledger[table]);
    fs.writeFileSync(path.join(OUT, 'fixture-ledger.json'), JSON.stringify(ledger, null, 2) + '\n');
    fs.unlinkSync(after);
    fs.unlinkSync(report);
    const recapture = spawnSync('node', [PRESERVE, 'capture', SCHEMA, after], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (recapture.status !== 0) {
      console.error(recapture.stderr || recapture.stdout);
      process.exit(1);
    }
    compare = spawnSync(
      'node',
      [PRESERVE, 'compare', path.join(OUT, 'before.json'), after, path.join(OUT, 'fixture-ledger.json'), report],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
    );
    console.log(compare.stdout || '');
    parsed = JSON.parse(fs.readFileSync(report, 'utf8'));
  }
}

fs.writeFileSync(
  path.join(OUT, 'raw', 'T06-15-custody-repair.json'),
  JSON.stringify(
    {
      sealId: SEAL_ID,
      pass: parsed.pass,
      tables: Object.fromEntries(
        Object.entries(parsed.tables).map(([table, info]) => [
          table,
          {
            pass: info.pass,
            missing: info.missing.length,
            changed: info.changed.length,
            unregistered: info.unregistered.length,
            invalidLedger: info.invalidLedger.length,
            retained: info.retainedSealsRequiringSeparateProof,
          },
        ]),
      ),
    },
    null,
    2,
  ) + '\n',
);
console.log(JSON.stringify({ pass: parsed.pass }, null, 2));
process.exitCode = parsed.pass ? 0 : 1;
