const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('LINKS_30xx');
console.log(sql(`select l."externalItemId" || ' | ' || l."remoteVersion" || ' | ' || c.name || ' | ' || c.sku || ' | ' || coalesce((select p."unitPriceExact" from ${W}."_price" p where p."itemId" = c.id and p."deletedAt" is null order by p."validFrom" desc limit 1),'-') from ${W}."_accountingItemLink" l join ${W}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is null and l."externalItemId" like '3%' or l."externalItemId" like '2%' order by l."externalItemId";`));
console.log('COUNTS', sql(`select 'catalog=' || (select count(*) from ${W}."_catalogItem" where "deletedAt" is null) || ' links=' || (select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null) || ' prices=' || (select count(*) from ${W}."_price" where "deletedAt" is null);`));
console.log('RECENT_LINKS');
console.log(sql(`select l."externalItemId" || ' | ' || l."createdAt" from ${W}."_accountingItemLink" l where l."deletedAt" is null order by l."createdAt" desc limit 4;`));
