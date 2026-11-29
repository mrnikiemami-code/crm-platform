const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('RECENT_TRANSFERRED_PRICES (external id | exact price | currency | price list | unit | item)');
console.log(
  sql(
    `select l."externalItemId" || ' | ' || p."unitPriceExact" || ' | list=' || coalesce(p."priceListId"::text,'none') || ' | item=' || l."itemId" || ' | name=' || coalesce(p.name,'-') from ${W}."_price" p join ${W}."_accountingItemLink" l on l."itemId"::text = p."itemId"::text where p."deletedAt" is null and l."deletedAt" is null order by p."createdAt" desc limit 6;`,
  ),
);
console.log('LIVE_COUNTS');
console.log(
  sql(
    `select 'links=' || (select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null) || ' catalog=' || (select count(*) from ${W}."_catalogItem" where "deletedAt" is null) || ' prices=' || (select count(*) from ${W}."_price" where "deletedAt" is null) || ' partyLinks=' || (select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null) || ' itemTombstones=' || (select count(*) from ${W}."_accountingItemLink" where "deletedAt" is not null) || ' catalogTombstones=' || (select count(*) from ${W}."_catalogItem" where "deletedAt" is not null);`,
  ),
);
console.log('DEFAULT_CONNECTION');
console.log(sql(`select id || ' | ' || name from ${W}."_accountingConnection" where "isDefault" = true and "deletedAt" is null;`));
