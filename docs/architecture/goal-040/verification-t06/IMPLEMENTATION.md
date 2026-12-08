# T06 source start — 2026-12-08

T05 ARCHITECT_ACCEPTED at 4e26ca84f3. T06 IN_PROGRESS — POLICY_COMMITTED / NOT_WIRED / TESTS_NOT_RUN.

Current existing implementation inspected: catalog-picker.service.ts reads page of all catalog items then loads list prices; when no selected list, silently chooses legacy default list. quotation-price-list-picker.service.ts exposes IRR lists and legacy default marker. quotation-draft-persistence.service.ts assertPriceProvenance allows no-list lines without base provenance, picks latest-start member, checks current UTC day, lacks T05 list lifecycle/code checks. Existing selectedPriceListId/selectedPriceId/selectedPriceValidFrom fields exist. Do not overwrite historical drafts/issued seals or enable non-IRR quotations.

New pure server policy resolveQuotationCatalogPrice and unit tests define explicit BASE/LIST/UNAVAILABLE, exact text only, null distinct zero, no implicit FX/default/fallback, one valid member only, active coded in-period list and active item. Accepts explicit server-resolved Gregorian pricingDay, not browser clock. Tests authored, not executed. No production wiring yet.

Next: inspect role-aware native query/host service and draft/seal contracts. Use server-filtered valid membership BEFORE pagination, no whole-catalog ID arrays; preserve R01 100-item incremental scrolling and focus. No-list includes eligible active catalog items, distinguish missing price and currency mismatch rather than silent zero. Validate chosen list/price/item/date/currency against authoritative rows with shared currency/price/item lock order and original actor permissions; explicit source type for BASE/LIST/MANUAL/authorized override, preserve legacy seal compatibility. Define document pricing day and transition policy consistently before wiring; keep current IRR limitation. List changes with existing lines must preview old/new prices and unavailable items, require explicit user decision; never silently reprice/drop. No T07 or R02 before integrated T06 acceptance. Same branch/DB/ports/Stimulsoft; no live Asan.

## Native picker source checkpoint

Added `QuotationCatalogPickerService` and focused tests. Native role-aware query starts at catalogItem for no-list or Price joined to CatalogItem for selected list, active/search/inclusive validity predicates before limit, 100 + 1 sentinel, cursor bound to UTC pricing day/search/list. Validates complete bounded live membership history and refuses overlap; invariant-only bypass does not supply returned data unless the chosen ID matches the actor-visible row. Base price missing is explicit, zero is exact. Current IRR restriction preserved. This is source only, not yet registered/used by controller or form. SQL alias/field/RLS behavior and cursor/ambiguity/provider tests need real execution; no runtime PASS or R02. Next: native route + frontend host allow-list, list options, explicit transition and save/seal contracts.

## Native picker wiring checkpoint

Registered actor-scoped picker in Nest, allow-listed only catalog-picker-page on signed-in host bridge, connected existing combobox to that route with explicit null/base mode. Removed module-wide stale cache and implicit legacy default selection; preserved incremental scrolling and 100-row page contract. Until transition preview is built, populated drafts reject list changes (including mapped-list button) without modifying lines. Controller and allow-list tests authored. Native SQL/RLS runtime, list options authority, transition preview, and authoritative save/seal policy remain open. No build/test executed; no acceptance.

## Actor-scoped list options checkpoint
Added signed-in native catalog-picker-lists action with shared list validity check, role-scoped repository, active IRR/coded/in-period options, bounded read (1000 eligible active IRR rows maximum; explicit failure rather than silent truncation). Legacy default marker is presentation only. Draft form now uses this action, displays load error and preserves an unavailable saved list identity instead of silently falling back. Focused service/controller/allow-list tests authored, not executed. Populated-draft transition and authoritative save/seal are still open. T06 NOT_ACCEPTED.

## Transition read contract
Added signed-in exact-ID preview action (1–100 distinct IDs, same pricing policy and role, missing rows omitted, invariant history checked against actor-visible projection). Source tests authored, not run. Form confirmation wiring and authoritative save/seal remain open. T06 not accepted.

## Transition form source checkpoint
Both dropdown and mapped list use a shared explicit preview. Old/new unit prices, missing price blocks, cancellation, stale form rejection, and confirmation re-read are implemented. All catalog prices including previous overrides are replaced only after explicit confirmation; noncatalog lines are preserved. Distinct-item cap 100; no silent truncation. Save disabled while preview pending. Source only: UI runtime, focused tests and authoritative save/seal remain open. T06 not accepted.

## Named-list save authority and preview capacity checkpoint
Named-list save now checks actor-visible active/coded/current list, active item and exact visible price against full membership history under existing currency and sorted import-item locks. Ambiguous, stale, hidden or mismatched provenance is refused before writes. Updated persistence fixtures and six negative cases. Transition preview now supports 200 distinct IDs (draft maximum), normal catalog paging remains 100. Added boundary coverage. All changes are source-only; test execution/typecheck/build not run. Open: explicit BASE/MANUAL/override provenance discriminator, legacy compatibility and issuance/seal authority review. Do not mark T06 complete or issue final Cursor gate yet. No branch, database, port or migration changes.

## First issuance authority checkpoint
Shared strict named-list validator extracted from save and called before first seal, number allocation and version claim; currency lock precedes document reads, item locks precede version claim. Existing ISSUED seals bypass live catalog validation, historical PDF/hash untouched. Added revision tests. Explicit BASE/MANUAL/override discriminator remains open; legacy no-list still ambiguous. No runtime tests executed.

## Explicit source-kind checkpoint
Added nullable SDK metadata field priceSourceKind to quotationLine; UI, edit query, exact plan/save, parser, persistence, shared save/first-issuance validation and new revision snapshot carry BASE/LIST/MANUAL. Legacy list claims are inferable and strictly validated; ambiguous catalog lines require explicit reselection or operator adoption of current manual price before new save/issuance. Manual overrides retain existing quotation.edit authority; no new permission or role invented. Historic issued seals/hash unchanged; SDK additive field requires plan/apply verification (no deletion). Source tests authored, not executed. No local runtime claimed.

## Contract and approval guard checkpoint
The atomic save DTO explicitly carries priceSourceKind. A combined content mutation + first approval is refused; save then approve with fresh version, preventing a post-validation content substitution. Tests authored, runtime not run.

## Architect security audit checkpoint
Manual price override previously skipped actor-visible catalog authority: unit validation alone uses invariant bypass. Shared save/first-seal validator now verifies active actor-readable manual catalog references; all referenced item locks are acquired once, sorted, after the currency lock. First issuance resolves the role for manual catalog lines as well. Noncatalog manual lines and prior issued seals remain unchanged. Added save and first-seal regression cases and fixed a malformed apostrophe in the revision test title. Source reviewed only; SDK apply, typecheck, build, actual provider and runtime evidence remain NOT_RUN. No acceptance or T07 authorization.
