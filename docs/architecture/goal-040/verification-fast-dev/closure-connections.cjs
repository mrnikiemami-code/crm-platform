const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('CONNECTIONS');
console.log(sql(`select id || ' | ' || name || ' | ' || "adapterId" || ' | active=' || "isActive" || ' | default=' || "isDefault" from ${W}."_accountingConnection" where "deletedAt" is null order by "createdAt";`));
