-- Read-only digest of everything the navigation repair must not change.
WITH ws AS (SELECT 'afc7afb6-94ef-4142-872b-52a81b3e91dd'::uuid AS id)
SELECT json_build_object(
  'objects', (SELECT count(*) || ':' || md5(string_agg(o.id::text || o."nameSingular" || o."universalIdentifier"::text || o."isActive"::text, ',' ORDER BY o.id)) FROM core."objectMetadata" o, ws WHERE o."workspaceId" = ws.id),
  'fields', (SELECT count(*) || ':' || md5(string_agg(f.id::text || f.name || f."isActive"::text || coalesce(f."relationTargetObjectMetadataId"::text, ''), ',' ORDER BY f.id)) FROM core."fieldMetadata" f, ws WHERE f."workspaceId" = ws.id),
  'views', (SELECT count(*) || ':' || md5(string_agg(v.id::text || v.name || coalesce(v."deletedAt"::text, ''), ',' ORDER BY v.id)) FROM core."view" v, ws WHERE v."workspaceId" = ws.id),
  'viewFields', (SELECT count(*) FROM core."viewField" v, ws WHERE v."workspaceId" = ws.id),
  'pageLayouts', (SELECT count(*) FROM core."pageLayout" p, ws WHERE p."workspaceId" = ws.id),
  'navigation', (SELECT count(*) || ':' || md5(string_agg(n.id::text, ',' ORDER BY n.id)) FROM core."navigationMenuItem" n, ws WHERE n."workspaceId" = ws.id),
  'connections', (SELECT count(*) || ':' || md5(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id)) FROM "workspace_aemygqnvl0yhlv0fg3qwjt525"."_accountingConnection" t),
  'syncOperations', (SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "workspace_aemygqnvl0yhlv0fg3qwjt525"."_accountingSyncOperation" t),
  'itemLinks', (SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "workspace_aemygqnvl0yhlv0fg3qwjt525"."_accountingItemLink" t),
  'partyLinks', (SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "workspace_aemygqnvl0yhlv0fg3qwjt525"."_accountingPartyLink" t),
  'quotations', (SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "workspace_aemygqnvl0yhlv0fg3qwjt525"."_quotation" t),
  'sequence', (SELECT string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey") FROM "workspace_aemygqnvl0yhlv0fg3qwjt525"."_quotationSequence"),
  'appVariables', (SELECT md5(string_agg(v.key || coalesce(v.value, ''), ',' ORDER BY v.id)) FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId" WHERE a."universalIdentifier" = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb'),
  'installedVersion', (SELECT string_agg(a."workspaceId"::text || '=' || a.version, ',' ORDER BY a."workspaceId") FROM core.application a WHERE a."universalIdentifier" = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb')
);
