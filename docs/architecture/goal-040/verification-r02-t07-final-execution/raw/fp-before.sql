SELECT 'catalog' AS kind, md5(string_agg(t.s, '|' ORDER BY t.s)) AS fp FROM (
  SELECT id||':'||COALESCE("basePriceExact",'')||':'||COALESCE("basePriceCurrencyCode",'') AS s
  FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_catalogItem" WHERE "deletedAt" IS NULL
) t;
SELECT 'price' AS kind, md5(string_agg(t.s, '|' ORDER BY t.s)) AS fp FROM (
  SELECT id||':'||COALESCE("unitPriceExact",'')||':'||COALESCE("priceListId"::text,'')||':'||COALESCE("itemId"::text,'')||':'||COALESCE("validFrom"::text,'')||':'||COALESCE("validTo"::text,'') AS s
  FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_price" WHERE "deletedAt" IS NULL
) t;
SELECT 'priceList' AS kind, md5(string_agg(t.s, '|' ORDER BY t.s)) AS fp FROM (
  SELECT id||':'||COALESCE(code,'')||':'||COALESCE("currencyCode",'')||':'||COALESCE("isActive"::text,'')||':'||COALESCE("validFrom"::text,'')||':'||COALESCE("validTo"::text,'') AS s
  FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_priceList" WHERE "deletedAt" IS NULL
) t;
SELECT id, md5(COALESCE("financialSettings"::text,'')) AS mapping_fp,
  "financialSettings"->'priceTierMappingRevision' AS revision_nonce
FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_accountingConnection" WHERE "isActive" = true;
SELECT count(*) AS catalog_n FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_catalogItem" WHERE "deletedAt" IS NULL;
SELECT count(*) AS price_n FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_price" WHERE "deletedAt" IS NULL;
SELECT count(*) AS list_n FROM workspace_aemygqnvl0yhlv0fg3qwjt525."_priceList" WHERE "deletedAt" IS NULL;
