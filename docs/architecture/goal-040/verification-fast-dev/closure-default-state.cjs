const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('DEFAULT_ROW', sql(`select id || ' | ' || name || ' | active=' || "isActive" || ' | deleted=' || coalesce("deletedAt"::text,'no') from ${W}."_accountingConnection" where "isDefault" = true;`));
console.log('CAMPAIGN_ROW', sql(`select id || ' | ' || name || ' | active=' || "isActive" || ' | default=' || "isDefault" || ' | deleted=' || coalesce("deletedAt"::text,'no') || ' | binding=' || coalesce("datasetBindingId",'-') from ${W}."_accountingConnection" where id = '8343ab54-eb2a-4fe2-bef9-403691f1135b';`));
console.log('ACTIVE_COUNT', sql(`select count(*) from ${W}."_accountingConnection" where "deletedAt" is null and "isActive" = true;`));
console.log('RECENTLY_TOUCHED');
console.log(sql(`select id || ' | ' || name || ' | upd=' || "updatedAt" from ${W}."_accountingConnection" order by "updatedAt" desc limit 4;`));
