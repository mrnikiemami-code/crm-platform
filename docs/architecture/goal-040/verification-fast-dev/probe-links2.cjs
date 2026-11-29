const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) => execFileSync('docker', ['exec','-i','twenty-db-1','psql','-U','postgres','-d','default','-At','-F',' | ','-c', q], { encoding: 'utf8' }).trim();
console.log(sql(`select l."externalItemId", l."createdAt"::text, l."deletedAt"::text, l."remoteVersion" from ${W}."_accountingItemLink" l where l."deletedAt" is not null order by l."createdAt";`));
console.log('UNMAPPED_MOCK_ITEMS_ABOVE_1019', sql(`select count(*) from ${W}."_accountingItemLink" where "externalItemId" ~ '^(10[2-9][0-9]|1[1-9][0-9]{2})$';`));
