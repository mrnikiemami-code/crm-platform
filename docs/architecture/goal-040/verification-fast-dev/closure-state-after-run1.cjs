const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('COUNTS', sql(`select 'catalog=' || (select count(*) from ${W}."_catalogItem" where "deletedAt" is null) || ' links=' || (select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null) || ' prices=' || (select count(*) from ${W}."_price" where "deletedAt" is null) || ' partyLinks=' || (select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null) || ' companies=' || (select count(*) from ${W}."company" where "deletedAt" is null) || ' persons=' || (select count(*) from ${W}."person" where "deletedAt" is null);`));
console.log('NEW_ITEM_LINKS');
console.log(sql(`select l."externalItemId" || ' | ' || l."remoteVersion" || ' | item=' || c.name || ' | unit=' || coalesce(c."unitRecordId"::text,'-') || ' | price=' || coalesce((select p."unitPriceExact" from ${W}."_price" p where p."itemId" = c.id and p."deletedAt" is null order by p."validFrom" desc limit 1),'-') from ${W}."_accountingItemLink" l join ${W}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is null and l."externalItemId" in ('1020','1021','1022','1023','1024','1018','1019','2001','2002','2003','3001','3002','5001') order by l."externalItemId";`));
console.log('PARTY_LINKS_MOCK');
console.log(sql(`select l."externalPartyId" || ' | ' || l."partyType" || ' | ' || coalesce(cn.name, pn."nameFirstName",'<deleted>') || ' | ' || coalesce(cn."nationalCode", pn."nationalCode", '-') || ' | upd=' || coalesce(cn."updatedAt"::text, pn."updatedAt"::text,'-') from ${W}."_accountingPartyLink" l left join ${W}."company" cn on l."partyType" = 'COMPANY' and cn.id = l."internalPartyId" left join ${W}."person" pn on l."partyType" = 'PERSON' and pn.id = l."internalPartyId" where l."deletedAt" is null and l."externalPartyId" in ('101','102','103','104','105','106','107','108','109') order by l."externalPartyId";`));
console.log('DUPLICATE_PARTY_LINKS');
console.log(sql(`select "externalPartyId" || ' x' || count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null group by "externalPartyId" having count(*) > 1;`));
console.log('ITEM_PREVIEW_STATE');
console.log(sql(`select count(*) || ' live item links' from ${W}."_accountingItemLink" where "deletedAt" is null;`));
