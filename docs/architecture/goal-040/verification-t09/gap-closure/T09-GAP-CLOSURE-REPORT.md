# T09 residual gap closure (before T10)

## Decision record

- 2026-12-18: the owner explicitly accepted R03. The architect authorized T10 on baseline `8b03762`.
- Owner and architect disposition of the 14 T09 rows that were not PASS (G04, G12, G16, G17, G18, G24, G29, G30,
  G31, G37, G39, G41, G45, G50): close them first, especially G04 and the browser-driven transfer in G50, then
  enter T10. Recorded in the roadmap.

## Outcome

All 14 gates now PASS on integration or browser evidence (`../final-closure/T09-G01-G52-FINAL-MATRIX.md`: 52/52).
Three of them were real product defects rather than missing evidence; they were fixed in quotation `0.1.118`:

| Defect | Gate | Before | After |
|---|---|---|---|
| Outbound create duplicated an existing vendor item | G41 | Pushing an unlinked CRM item whose code already existed at the vendor created a second vendor item, because outbound create never read the vendor catalog. | Create and retry read the vendor first. An existing code → `CONFLICT/REMOTE_ITEM_EXISTS` (route to linking). An unreadable catalog or an empty CRM code → `BLOCKED/REMOTE_READ_REQUIRED`. Never created blind. |
| Unknown vendor outcome was blindly retryable | G45 | `TIMEOUT`, `TRANSPORT_ERROR` and `INVALID_RESPONSE` became `FAILED_RETRYABLE`, so a retry could replay a write the vendor had already committed. A local link failure after a vendor commit also became `FAILED_RETRYABLE`. | Unknown outcome → `MANUAL_EXPORT_REQUIRED`, and the caller gets `RECONCILIATION_REQUIRED`. Local link failure → `MANUAL_EXPORT_REQUIRED`/`LOCAL_LINK_NOT_CONFIRMED`, keeping the vendor id. A retry is blocked; reconciliation links the committed vendor item. |
| Items-tab table collapsed to 0px | G50 | In list mode the table viewport was the only element allowed to shrink. Once the tier-mapping editor grew, the table got 0px height at 1440×900 and 1280×720, and clicks on rows landed on the panel root (`t09g-1280x720-defect-collapsed-table-before-fix.png`). | The table viewport keeps a 240px floor, and the panel scrolls vertically only when that floor no longer fits. The fix lives in the shared list-mode CSS in `accounting-settings-panel.tsx`. |

Supporting change: the simulated vendor (Mock) can now inject one-shot vendor faults, stored in its durable catalog
document (`faults: { createItem | updateItemPrices | createParty | updateParty: COMMIT_THEN_TIMEOUT | TIMEOUT_BEFORE_COMMIT }`).
A fault fires once and is removed, and a document without faults is byte-identical to before. This changes fixture
behaviour only; production validation is unchanged.

## How each gate was executed

`GI` = `packages/twenty-apps/internal/quotation/scripts/verify-t09-gap-closure.cjs` → `t09-gap-closure-latest.json`
(REST against `localhost:3002`, independent SQL readback). `GB` = `verify-t09-gap-closure-browser.cjs` →
`t09-gap-closure-browser-latest.json` (Playwright on `localhost:3001`, at 1440×900 and 1280×720, SQL readback).

| Gate | Fixture and method | Result |
|---|---|---|
| G04 | `GB`: price-list solo page vs accounting settings page, computed borders from the content up to `.widget` | Pricing: 0 bordered ancestors. Accounting: 1px card and 1px content frame. |
| G12 | `GI`: fixture list published today; only that fixture version is shifted to a closed past range | `PRICE_VERSION_LOCKED`, zero writes |
| G16 | `GI`: IRR fixture list mapped, then its currency set to USD (fixture row, SQL; `updatePriceList` does not change currency) | Preview and apply both `PRICE_COMMERCIAL_CURRENCY_MISMATCH`, zero writes |
| G17 | `GI`: vendor fixture items with `0` and with no amount | `0.000000` stored; missing → `PRICE_TIER_AMOUNT_MISSING`, zero writes |
| G18 | `GI`: `900719925474099`, `1234.5`, and a fixture TOMAN Mock connection with `12345` | `900719925474099.000000`; fractional refused with no rounding; `123450.000000` |
| G24 | `GI`: fixture draft with 1,999 fixture rows | Row 2,000 accepted; row 2,001 → `PRICE_VERSION_TOO_LARGE` |
| G29 | `GI`: CRM fixture item live-linked to vendor A; vendor B suggests the same item | `ACCOUNTING_LINK_CONFLICT`, still one live link |
| G30 | `GI`: retired link generation at the stable first-generation id; relink | New live id; tombstone full-row md5 unchanged |
| G31 | `GI`: deleted CRM target, inactive CRM target, inactive vendor item | `CATALOG_IDENTITY_CONFLICT` ×2; `ACCOUNTING_ITEM_PLAN_INVALID`; no links |
| G37 | `GB`: cancel the price-transfer dialog; cancel the host confirmation after the server preview | Zero links, draft unchanged |
| G39 | `GB`: 26 items (page-select plus page 2); the 26th CRM target is retired between preview and confirm | UI: «۱ دسته قبلاً ثبت شده و بازگردانی نشده است»; SQL: 25 links and 25 exact prices, none for item 26 |
| G41 | `GI`: unlinked CRM item whose code already exists at the vendor | `REMOTE_ITEM_EXISTS`, no ledger row, 1 vendor copy; linked via apply-items; next decision `UPDATE_PRICES` |
| G45 | `GI`: one-shot `createItem: COMMIT_THEN_TIMEOUT` | `RECONCILIATION_REQUIRED`; ledger `MANUAL_EXPORT_REQUIRED:TIMEOUT`; retry `MANUAL_EXPORT_REQUIRED`; 1 vendor copy; reconciled by link |
| G50 | `GB`: selected transfer (2 items) and page-bulk (G39) through the UI; "Transfer all" never pressed | Links to the matching CRM items with exact prices |

## Data safety and preservation

- Fixtures are synthetic (`T09G …` names, numeric codes in a reserved range). Every one is tracked by id and
  removed by id: items, prices, links, ledger rows, fixture price lists and versions, the fixture TOMAN connection,
  and its durable catalog row. No name- or prefix-only deletes.
- Integration `PRESERVATION` passes. These digests are identical before and after: IRR-DEFAULT versions, the known
  quotation, unrelated published and historical prices, pre-existing link, item and party tombstones, all pre-run
  links and all pre-run items. The RIAL Mock catalog is back to md5 `3c482fc5a6d5f1becdf207938ffcf3e5` (69 items),
  and the tier mappings are restored.
- Browser `PRESERVATION` passes at both viewports. The catalog page works on the workspace default connection
  (`NATIVE_TABLE 085`, Mock, profile `PARTY_UAT`), which had no durable catalog row. The run creates that row from
  the exact built-in dataset (`scripts/dump-mock-default-dataset.ts`) plus the fixtures, and deletes it afterwards,
  so the row is "absent" again. During the run the owner's tier mapping on that connection (SalesPrice#1 →
  T07-WHOLESALE) is narrowed to the fixture list only, so no owner list can be targeted; afterwards it is restored
  and verified.
- The cached vendor snapshot is refreshed after cleanup, so no fixture row remains visible in the UI.
- Outbound flags: `ACCOUNTING_OUTBOUND_ENABLED` and `ACCOUNTING_DOCUMENT_EXPORT_ENABLED` were already `"true"`
  before gap closure (set by T09 P08 and S11, never reverted). They are read before each run and restored to the
  recorded value. This is a known open item for T10 §20 (flags OFF ⇒ zero remote writes).

Incidents during development, all corrected:

- The first two integration attempts crashed after seeding vendor fixtures and before the cleanup block. They left
  30 synthetic vendor items, which were removed by their exact codes; the catalog md5 matched the original
  afterwards. Seeding now happens inside the cleanup block.
- Two fixture TOMAN connections from earlier runs were soft-deleted; they were hard-deleted by id, with no
  remaining history. Cleanup now hard-deletes.
- Re-running the existing T09 HTTP suite (S11) and P-suite (P08) creates one vendor item each through outbound
  create, which those suites never remove. The two items from this session's regression runs (`972979315`,
  `912999921`) were removed by code, with no CRM link referencing them. Earlier T09 leftovers (`997519756`,
  `967680016`, `997715304`) are part of the recorded baseline and were not touched.

## Regression after `0.1.118`

- Quotation app: `tsgo --noEmit` exit 0; Vitest 95 files / 982 tests passed (3 skipped).
- `verify-t09-final-closure-http.cjs` S01–S12 PASS; `verify-t09-price-transfer-acceptance.cjs` P01–P10 PASS;
  `verify-t09-pg-atomicity.cjs` PASS; `verify-t09-localhost-smoke.cjs` PASS.
- SDK apply `0.1.118`: `accounting-outbound-action`, `accounting-import-action`, `accounting-connection-action` and
  `accounting-settings-page` updated; `plan --no-delete`: no changes. No server or `twenty-front` code changed.

## Evidence files

- `t09-gap-closure-latest.json` (`t09-gap-closure-1797573044898.json`)
- `t09-gap-closure-browser-latest.json` (`t09-gap-closure-browser-1797572946331.json`)
- Screenshots `t09g-<viewport>-{g04-pricing,g04-accounting,g37-dialog,g37-confirm,g50-selected-done,g39-partial}-*.png`
- `t09g-1280x720-defect-collapsed-table-before-fix.png`

Screenshots and logs from debugging iterations were pruned; only the final passing runs and the defect evidence are kept.
