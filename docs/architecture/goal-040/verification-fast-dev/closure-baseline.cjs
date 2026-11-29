// Baseline inventory for the Goal 040 closure pass. Read-only.
const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], {
    encoding: 'utf8',
  }).trim();

console.log('CATALOG_LIVE', sql(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`));
console.log('CATALOG_TOMBSTONES', sql(`select count(*) from ${W}."_catalogItem" where "deletedAt" is not null;`));
console.log('LINKS_LIVE', sql(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`));
console.log('LINKS_TOMBSTONES', sql(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is not null;`));
console.log('PRICE_LIST', sql(`select id || ' | ' || name || ' | ' || "currencyCode" || ' | default=' || "isDefault" from ${W}."_priceList" where "deletedAt" is null;`));
console.log('PRICE_LIVE', sql(`select count(*) from ${W}."_price" where "deletedAt" is null;`));
console.log('UNITS', sql(`select id || ' | ' || name || ' | active=' || "isActive" from ${W}."_quotationUnit" where "deletedAt" is null order by name limit 6;`));
console.log('LIVE_LINKS_BY_ID');
console.log(sql(`select l."externalItemId" || ' | code=' || l."externalCode" || ' | item=' || coalesce(c.name,'<deleted>') || ' | deleted=' || (c."deletedAt" is not null) || ' | rv=' || l."remoteVersion" from ${W}."_accountingItemLink" l left join ${W}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is null order by l."externalItemId";`));
console.log('TOMBSTONE_LINKS_BY_ID');
console.log(sql(`select l."externalItemId" || ' | item=' || coalesce(c.name,'<deleted>') || ' | deletedAt=' || l."deletedAt" from ${W}."_accountingItemLink" l left join ${W}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is not null order by l."externalItemId";`));
