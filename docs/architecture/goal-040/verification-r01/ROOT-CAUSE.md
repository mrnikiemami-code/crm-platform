# R01 residuals / final closure

## Auto list after save from accounting tab (PASS)

Product path works: host notifies `twenty:quotation-register-changed` after `save-draft`, register `FrontComponentRenderer` remounts when identified as `accounting-documents` (by FindOne `name` or universal id), and `{n} سند` increments without browser reload (person 62→63, company 12→13).

Earlier FAIL readings were harness/observability:

1. Playwright `response.text()` in listeners raced the page fetch and could drop host success parsing / notify (fixed: status-only capture + DB lookup by title).
2. Register UI does not show draft title; live list API still returned `issuerLabel: null`, so title/issuer string checks could never pass.

## Catalog paging (PASS)

Wheel grows options 100→200; «بارگزاری موارد بیشتر» →300. Drag exercised on the same listbox.

## Issuer guidance (PASS)

Empty issuer keeps required label, hint, amber border, and scrolls into view on the draft form.

## Product fix still image-bound

`quotation-ui.service` list mapped `issuerLabel: null`. Source now maps `issuerLegalName` → `issuerLabel`. Running Fast Dev image `twenty-dev/crm129:e811f30444c` was not rebuilt this turn (NO DOCKER BUILD), so the live column may still show «—» until the next server image refresh. Count-based no-reload proof does not depend on that column.
