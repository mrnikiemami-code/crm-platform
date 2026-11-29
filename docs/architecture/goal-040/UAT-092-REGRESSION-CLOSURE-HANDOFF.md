# Goal 040 — UAT-092 regression closure handoff

Task: `CRM-129-G040-UAT-REGRESSION-CLOSURE`
Date: 2026-11-29
Branch push target: `feat/crm-129-quotation`
Worktree branch: `feat/crm129-g040-uat-092-closure`
Baseline: `293cb27e2679559f2f0d7ed0f4142aca4926a71a`

## Candidate identity

| Item | Value |
|---|---|
| Quotation app | **0.1.103** |
| Tip SHA | `736db38723259a612592e0cbe3198fe2b322992a` |
| Image | `twenty-dev/crm129:736db38723259a612592e0cbe3198fe2b322992a` |
| Image digest | `sha256:8887d770b1dafb8a69c77d3373b0bd1d1bcfce17a603d844a14b75d6b2421274` |
| Dev URL | `http://glorious-aqua-whale.localhost:3002` (workspace `4d`) |
| Compose project | existing `twenty` on `:3002` (Intranet `:6080` untouched) |
| Metadata | `dev-crm129` apply + idempotent re-apply |

## Verdict

**STOP_FOR_USER_UAT** — published for owner browser UAT. Automated Playwright is
evidence, not acceptance.

## Why this run took longer than the previous one

Previous rounds closed on source-level claims. This round every claim had to be
proven in a real browser against the Dev deployment **and** against Postgres, so
each layer exposed the next defect. All three reported regressions turned out to
share one root cause: the Front Component remote bridge does not preserve node
identity or worker-bound keyboard input.

1. A row-menu item click never reached the guest worker — the menu opened but
   selecting an action did nothing.
2. Escape in a dialog never reached the guest worker — its keydown listener is
   attached to the worker document, which never sees host keystrokes.
3. `event.target === event.currentTarget` on the dialog root is meaningless
   across the serialized-event bridge, so **every** click in a text field was
   treated as a backdrop click and unmounted the dialog before typing. This was
   hidden behind the menu failure and made unit creation impossible.

Each fix landed in `twenty-front`, which is compiled into the Docker image, so
it cost a full image rebuild + deploy (~4 min) per iteration. Four repairs plus
two verification-driven adjustments produced the 0.1.97 → 0.1.103 sequence.

## What was fixed

1. `NativeRowMenuBoundary` (host): dismiss on outside pointerdown and on Escape,
   re-activate a `menuitem` on the next tick so the guest handler actually runs,
   and forward Escape to the open `[role="dialog"]` close control.
2. `settings-dialog.tsx` / `record-dialog.tsx` (guest): backdrop detection no
   longer relies on node identity; it compares serialized client rects. Fields
   are typable again.
3. Prerequisite tab badges (`tax-policy-settings-panel.tsx`): real unit and
   rounding counts read on mount instead of a hardcoded `0`, refresh after
   create/delete.
4. Rounding: a "قاعده جدید" toolbar action exists when rules are already listed
   (previously the create entry point was only reachable from the empty state).
5. Row menu chrome moved from inline styles to the stylesheet.

## Verification ledger

| Acceptance | Status | Evidence |
|---|---|---|
| Host/Nest/Quotation build + Dev publish | **PASS** | `verification-uat-097/image-build-0.1.103.log`, `health=200`, apply synced 45 files |
| Menu closes on outside click | **PASS** | `uat097.menu.outside-close` |
| Menu closes on Escape | **PASS** | `uat097.menu.escape-close` |
| Action selection runs the handler + closes | **PASS** | `uat097.menu.action-opens-dialog` (prefilled edit dialog) |
| Cancel/confirm dialogs open and close without writing | **PASS** | `uat097.dialog.cancel-no-write` |
| Tax default promotion persists + restores | **PASS** | `uat097.tax.default-promoted`, `.reload`, `.restored` |
| Unit create persists (leading-zero code) + reload + restore | **PASS** | `uat097.units.created`, `.reload`, `.cleanup` |
| Rounding tab loads with zero alerts | **PASS** | `uat097.rounding.tab` |
| No page errors anywhere | **PASS** | `uat097.no-page-errors` → `pageErrors=[]` |
| Quotation native index, RTL, pagination intact | **PASS** | `uat097.preserved.native-index` → `dir=rtl lang=fa-IR navNodes=13` |
| **Total** | **20/20 PASS** | `uat092-verify.cjs` |
| Searchable unit combobox shows name + operator code | **PASS** | `catalog.search-by-code` → option `"عدد — 001"` |
| No raw inline `<select>` in the catalog | **PASS** | `catalog.no-raw-select` → count `0` |
| New item requires explicit unit **and** kind | **PASS** | `catalog.requires-explicit-kind` (finish disabled), `catalog.finish-enabled` |
| Selected transfer works | **PASS** | `transfer.selected-transfer-available` → `انتقال انتخاب‌شده‌ها (۱)` |
| Transfer confirmation shown | **PASS** | `transfer.confirm-shown`, `"انتقال ۱ کالای انتخاب‌شده انجام شود؟"` |
| Cancelling a transfer writes nothing | **PASS** | `catalog.cancel-writes-nothing` → links `15 -> 15` |
| Transfer creates the CRM item, link, and pins version | **PASS** | `transfer.catalog-item-created` (389→390), `transfer.link-created` (17→18), `transfer.link-pins-remote-version` → `mock-dvr-v1` |
| Unit stored as the master record id (foreign key) | **PASS** | `transfer.unit-stored-as-master-fk` → `bc3ed603-47f8-4765-aeeb-b71619a29ee1` |
| Transferred item survives a full reload | **PASS** | `transfer.survives-reload` |
| **Total** | **9/9 PASS** | `uat092-verify-transfer-persist.cjs` |
| Rounding create persists to the database | **PASS** | `rounding.create-persisted` → count `7 -> 8`, row `UATR-…` |
| Currency tab loads with no refusal alerts | **PASS** | `currency.tab-loads`, `currency.no-refusal-error` |
| **Total** | **3/3 PASS** | `uat092-verify-prereqs.cjs` |
| Live Asan / Intranet `:6080` untouched | **UNTOUCHED** | no compose or adapter changes |

Aggregate: **32/32 automated checks PASS** on `:3002`, plus a unit suite of
**873 passed / 3 skipped** for the quotation app.

## Owner UAT focus

1. Open `http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d`
   (پیش‌نیازهای حسابداری). Create/edit a tax policy, currency, unit, rounding rule;
   reload and confirm it is still there.
2. Three-dot menu: outside click, Escape, and selecting an action.
3. Catalog (`تنظیمات حسابداری` → `کالاها`): assign unit + kind to a new item
   through the searchable combobox, transfer one item and then all, and cancel
   once to confirm nothing is written.
4. Confirm the customer transfer path and the native confirm dialogs still behave.

## Known limits carried forward

- Unit mapping for a brand-new item lives in component state for the current
  session; reloading mid-mapping discards it. This is pre-existing behaviour, not
  a regression from this round.
- Existing items whose CRM counterpart has no unit still show
  «واحد معتبر کالا در CRM تعیین نشده است» and stay unselectable by design.
- Prior Phase 1 offline gaps are unchanged (seal fixture, ORM P05, P04 > 100,
  PDF font, G1/G2).

## Chrome vs Edge on the Dev subdomain

Chrome on Windows fails to resolve `*.localhost:3002` subdomains
(`net::ERR_EMPTY_RESPONSE`) because its built-in loopback DNS bypass does not
handle multi-label `localhost` hosts on a custom port. Edge resolves them to the
loopback address and opens the workspace. Use Edge, or add a hosts-file entry for
`glorious-aqua-whale.localhost`. All automated evidence in this handoff was
collected over the Edge channel.

## Evidence directory

`docs/architecture/goal-040/verification-uat-097/`
