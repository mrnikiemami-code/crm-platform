// Shows the exact refusal for a sealed document's PDF, since the draft path works.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const BASE = String(remote.apiUrl).replace(/\/$/, '');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `probe-pdf-${Date.now()}.sql`);
  fs.writeFileSync(file, sql);
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

(async () => {
  const rows = runSql(
    `select id || '|' || status || '|' || coalesce("quotationNumber", '-') || '|' || coalesce("personId"::text, coalesce("companyId"::text, '-'))
       from "${SCHEMA}"._quotation
       where "deletedAt" is null and "quotationNumber" is not null
       order by "createdAt" desc limit 3;`,
  );
  console.log('CANDIDATES', rows);

  for (const line of rows.split('\n').filter(Boolean)) {
    const [id, status, number] = line.split('|');
    const response = await fetch(`${BASE}/rest/quotation/actions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${remote.apiKey}`,
      },
      body: JSON.stringify({ action: 'generate-pdf', quotationId: id }),
    });
    const text = await response.text();
    console.log(number, status, response.status, text.slice(0, 240));
  }
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
