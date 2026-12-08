const { execSync } = require('child_process');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';

const q = (sql) =>
  execSync(
    'docker exec -i twenty-db-1 psql -U postgres -d default -v ON_ERROR_STOP=1 -t -A',
    { input: sql, encoding: 'utf8' },
  ).trim();

const sha = (value) =>
  createHash('sha256').update(value || '', 'utf8').digest('hex');

const prices = q(
  `select id || '|' || coalesce("unitPriceExact",'') || '|' || coalesce("itemId"::text,'') || '|' || coalesce("priceListId"::text,'') || '|' || coalesce(name,'') || '|' || coalesce("validFrom"::text,'') || '|' || coalesce("validTo"::text,'')
     from "${SCHEMA}"."_price" where "deletedAt" is null order by id;`,
);

const listsT04 = q(
  `select id || '|' || coalesce(name,'') || '|' || coalesce(position::text,'')
     from "${SCHEMA}"."_priceList" where "deletedAt" is null order by id;`,
);

const listsFull = q(
  `select id || '|' || coalesce(name,'') || '|' || coalesce("currencyCode",'') || '|' || "isDefault"::text || '|' || coalesce("createdAt"::text,'') || '|' || coalesce("updatedAt"::text,'')
     from "${SCHEMA}"."_priceList" where "deletedAt" is null order by id;`,
);

const revisions = q(
  `select id || '|' || coalesce("snapshotHash",'') || '|' || coalesce(status::text,'') || '|' || coalesce("issuedAt"::text,'') || '|' || coalesce("totalExact",'')
     from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null order by id;`,
);

const out = {
  capturedAt: new Date().toISOString(),
  schema: SCHEMA,
  priceCount: prices ? prices.split('\n').filter(Boolean).length : 0,
  priceListCount: listsT04 ? listsT04.split('\n').filter(Boolean).length : 0,
  priceSha: sha(prices || ''),
  priceListShaT04Compatible: sha(listsT04 || ''),
  priceListShaFullCurrencyDefault: sha(listsFull || ''),
  priceListRowsT04Compatible: listsT04 ? listsT04.split('\n').filter(Boolean) : [],
  priceListRowsFull: listsFull ? listsFull.split('\n').filter(Boolean) : [],
  matchesT04PriceSha:
    sha(prices || '') ===
    'ce88e81c62c8c4b34c1ac5204ef8aeae8d0692291b07ece24370576d20a1001e',
  matchesT04PriceListSha:
    sha(listsT04 || '') ===
    'fff19711413afa6fbadfdca455fb342222327473d1a879465256edf8ad4b14c2',
  revisionCount: revisions ? revisions.split('\n').filter(Boolean).length : 0,
  revisionSha: sha(revisions || ''),
  revisionSample: revisions
    ? revisions.split('\n').filter(Boolean).slice(0, 5)
    : [],
  t04FinalClosureReference: {
    priceCount: 381,
    priceListCount: 2,
    priceSha:
      'ce88e81c62c8c4b34c1ac5204ef8aeae8d0692291b07ece24370576d20a1001e',
    priceListSha:
      'fff19711413afa6fbadfdca455fb342222327473d1a879465256edf8ad4b14c2',
  },
  note: 'Baseline only. No SDK apply and no T05 fixture writes in this verification attempt.',
};

const outPath = path.join(__dirname, 'sql-baseline-digests.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
