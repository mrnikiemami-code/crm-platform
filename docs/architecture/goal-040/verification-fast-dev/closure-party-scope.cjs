const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('DUPLICATES_PER_CONNECTION', sql(`select count(*) from (select "connectionId", "externalPartyId" from ${W}."_accountingPartyLink" where "deletedAt" is null group by 1,2 having count(*) > 1) d;`));
console.log('LINKS_BY_CONNECTION');
console.log(sql(`select l."connectionId" || ' | ' || coalesce(c.name,'?') || ' | n=' || count(*) from ${W}."_accountingPartyLink" l left join ${W}."_accountingConnection" c on c.id = l."connectionId" where l."deletedAt" is null group by 1,2 order by 3 desc limit 6;`));
console.log('MOCK_PARTY_LINKS_NOW');
console.log(sql(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" not like 'UAT-%';`));
console.log('SAMPLE_MOCK_LINKS');
console.log(sql(`select l."externalPartyId" || ' | ' || l."partyType" || ' | ' || coalesce(cn.name, pn."nameFirstName",'<missing>') || ' | ' || l."internalPartyId" from ${W}."_accountingPartyLink" l left join ${W}."company" cn on cn.id::text = l."internalPartyId" left join ${W}."person" pn on pn.id::text = l."internalPartyId" where l."deletedAt" is null and l."externalPartyId" not like 'UAT-%' order by l."externalPartyId" limit 8;`));
console.log('COMPANIES_NOW', sql(`select count(*) from ${W}."company" where "deletedAt" is null;`));
console.log('PERSONS_NOW', sql(`select count(*) from ${W}."person" where "deletedAt" is null;`));
