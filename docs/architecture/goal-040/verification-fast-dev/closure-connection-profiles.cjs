const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('CONNECTION_COLUMNS', sql(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema='workspace_aemygqnvl0yhlv0fg3qwjt525' and table_name='_accountingConnection';`));
console.log('CONNECTIONS');
console.log(sql(`select name || ' | default=' || "isDefault" || ' | adapter=' || "adapterId" || ' | settings=' || left(coalesce("financialSettings"::text,'-'), 160) from ${W}."_accountingConnection" where "deletedAt" is null order by "isDefault" desc, "createdAt" limit 6;`));
