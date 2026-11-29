// Read-only baseline for parties, plus the write contract of the party apply service.
const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], {
    encoding: 'utf8',
  }).trim();

console.log('PARTY_LINKS_LIVE', sql(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`));
console.log('PARTY_LINKS_TOMBSTONES', sql(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is not null;`));
console.log('PARTY_LINKS');
console.log(sql(`select l."externalPartyId" || ' | code=' || l."externalCode" || ' | company=' || coalesce(p.name,'<missing>') || ' | rv=' || coalesce(l."remoteVersion",'-') from ${W}."_accountingPartyLink" l left join ${W}."_company" p on p.id = l."companyId" where l."deletedAt" is null order by l."externalPartyId";`));
console.log('PARTY_LINK_COLUMNS', sql(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema='workspace_aemygqnvl0yhlv0fg3qwjt525' and table_name='_accountingPartyLink';`));
console.log('COMPANIES', sql(`select count(*) from ${W}."_company" where "deletedAt" is null;`));
