const { execFileSync } = require('node:child_process');
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-c', q], { encoding: 'utf8' }).trim();
console.log('PARTY_LINK_COLUMNS', sql(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema='workspace_aemygqnvl0yhlv0fg3qwjt525' and table_name='_accountingPartyLink';`));
console.log('PARTY_TABLES', sql(`select table_name from information_schema.tables where table_schema='workspace_aemygqnvl0yhlv0fg3qwjt525' and table_name ~* 'company|person|party' order by 1;`));
console.log('PARTY_LINKS_HEAD', sql(`select "externalPartyId" || ' | ' || "externalCode" || ' | ' || "companyId" || ' | ' || coalesce("remoteVersion",'-') from "workspace_aemygqnvl0yhlv0fg3qwjt525"."_accountingPartyLink" where "deletedAt" is null order by "externalPartyId" limit 8;`));
