const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('PARTY_LINKS_MOCK');
console.log(sql(`select l."externalPartyId" || ' | ' || l."partyType" || ' | ' || coalesce(cn.name, pn."nameFirstName",'<missing>') || ' | ' || coalesce(cn."nationalCode", pn."nationalCode", '-') || ' | upd=' || coalesce(cn."updatedAt"::text, pn."updatedAt"::text,'-') from ${W}."_accountingPartyLink" l left join ${W}."company" cn on l."partyType" = 'COMPANY' and cn.id::text = l."internalPartyId" left join ${W}."person" pn on l."partyType" = 'PERSON' and pn.id::text = l."internalPartyId" where l."deletedAt" is null and l."externalPartyId" in ('101','102','103','104','105','106','107','108','109') order by l."externalPartyId";`));
console.log('NEW_PARTY_LINKS_TOTAL', sql(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" not like 'UAT-%';`));
console.log('MISSING_TARGETS', sql(`select count(*) from ${W}."_accountingPartyLink" l where l."deletedAt" is null and not exists (select 1 from ${W}."company" c where c.id::text = l."internalPartyId") and not exists (select 1 from ${W}."person" p where p.id::text = l."internalPartyId");`));
console.log('DUPLICATE_PARTY_LINKS', sql(`select "externalPartyId" || ' x' || count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null group by "externalPartyId" having count(*) > 1;`));
console.log('COMPANY_102', sql(`select id || ' | ' || name || ' | ' || "nationalCode" || ' | ' || "updatedAt" from ${W}."company" where "nationalCode" = '10201010202';`));
