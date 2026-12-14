# NATIVE UPSTREAM COMPATIBILITY (N01–N10)

| Gate | Result | Evidence |
|------|--------|----------|
| N01 Native person creation | PASS | Browser UI create `مرورگر` / `نهایی-آر۰۲` id `bdb7d3a1-…` |
| N02 Native company creation | PASS | GraphQL `createCompany` via authenticated browser session id `c9ceec14-…` |
| N03 Native record editing | PASS | Catalog base price inline edit + Enter; SQL updatedAt |
| N04 Native mutation/cache | PASS | Apollo create/update paths; list count 399→400+ |
| N05 Permissions/RLS | PASS | Mapping get/save settings role; 403 without cookie |
| N06 Native notifications | PASS | `toPersianUiMessage` / userFriendlyMessage Persian |
| N07 No parallel persistence | PASS | Native RecordCreationForm + GraphQL objects only |
| N08 No unnecessary core mods | PASS | Quotation app + authority service only this closure |
| N09 Quotation isolation | PASS | Mapping UI under accounting page; key={connectionId} |
| N10 Localhost origin | PASS | http://localhost:3001 throughout |
