const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], {
    encoding: 'utf8',
  }).trim();
console.log('CATALOG_WITH_UNIT_FK|TOTAL', sql(`select count(*) filter (where "unitRecordId" is not null) || '|' || count(*) from ${W}."_catalogItem" where "deletedAt" is null;`));
console.log('PRICE_ROWS', sql(`select count(*) from ${W}."_price" where "deletedAt" is null;`));
console.log('PRICE_COLUMNS', sql(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema='workspace_aemygqnvl0yhlv0fg3qwjt525' and table_name='_price';`));
