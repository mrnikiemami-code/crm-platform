const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('PARTY_LINKS');
console.log(sql(`select l."externalPartyId" || ' | code=' || l."externalCode" || ' | type=' || l."partyType" || ' | internal=' || l."internalPartyId" || ' | rv=' || coalesce(l."remoteVersion",'-') from ${W}."_accountingPartyLink" l where l."deletedAt" is null order by l."externalPartyId";`));
console.log('COMPANIES_AND_PEOPLE', sql(`select 'company=' || (select count(*) from ${W}."company" where "deletedAt" is null) || ' person=' || (select count(*) from ${W}."person" where "deletedAt" is null);`));
