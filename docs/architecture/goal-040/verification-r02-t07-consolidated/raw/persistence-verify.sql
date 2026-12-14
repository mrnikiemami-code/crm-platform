SELECT id, name, code, "currencyCode", "isActive"
FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_priceList"
WHERE name LIKE '%آر۰۲%' OR code = '12544'
ORDER BY "createdAt" DESC LIMIT 5;

SELECT id, name, sku, "basePriceExact", "basePriceCurrencyCode"
FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_catalogItem"
WHERE sku = 'R02CAT-1797260100' OR name LIKE '%آر۰۲%'
ORDER BY "createdAt" DESC LIMIT 5;

SELECT md5(string_agg(t.s, '|' ORDER BY t.s)) AS commercial_fingerprint FROM (
  SELECT id||':'||COALESCE("basePriceExact",'')||':'||COALESCE("basePriceCurrencyCode",'') AS s
  FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_catalogItem" WHERE "deletedAt" IS NULL
) t;

SELECT count(*) AS price_count FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_price" WHERE "deletedAt" IS NULL;
SELECT count(*) AS list_count FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_priceList" WHERE "deletedAt" IS NULL;
