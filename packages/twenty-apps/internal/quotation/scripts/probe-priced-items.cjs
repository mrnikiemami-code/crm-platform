// Picks a catalog item with a usable price in the default price list and prints the
// ids the draft fixture needs.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const sql = `
select p."itemId", p."unitPriceExact", pl.name as list_name
from "${SCHEMA}"."_price" p
join "${SCHEMA}"."_priceList" pl on pl.id = p."priceListId"
where p."deletedAt" is null
  and p."unitPriceExact" is not null
  and (p."validFrom" is null or p."validFrom" <= now())
  and (p."validTo" is null or p."validTo" >= now())
order by p."updatedAt" desc
limit 5;`;
const file = path.join(os.tmpdir(), 'crm129-prices.sql');
fs.writeFileSync(file, sql);
console.log(
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
    { input: fs.readFileSync(file), encoding: 'utf8' },
  ).trim(),
);
fs.rmSync(file, { force: true });
