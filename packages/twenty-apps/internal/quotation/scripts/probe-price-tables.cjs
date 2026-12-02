// Finds catalog items that currently have a valid price in the default price list,
// so the A03 draft fixture is built from a real priced item.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const sql = `
select table_name from information_schema.tables
where table_schema = '${SCHEMA}' and table_name ilike '%price%'
order by table_name;`;
const file = path.join(os.tmpdir(), 'crm129-price-tables.sql');
fs.writeFileSync(file, sql);
console.log(
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
    { input: fs.readFileSync(file), encoding: 'utf8' },
  ).trim(),
);
fs.rmSync(file, { force: true });
