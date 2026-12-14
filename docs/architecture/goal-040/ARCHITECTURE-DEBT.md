# Goal 040 — Architect-owned architecture debt

## AD-G040-001 — Stable price-list identity and effective-dated versions

- Recorded: 2026-12-14, owner R02 feedback.
- Priority: P0 architectural / financial integrity.
- Owner: Architect.
- Status: OPEN — OWNER DESIGN DECISION RECORDED / IMPLEMENTATION NOT_STARTED.
- Baseline: `46a446f4d5bf6bd36943656d30192954dbf3393e`.
- Scope: T04–T07 pricing contracts and downstream T09/T10 commercial integration, historical quotation provenance.
- Scheduling recommendation (architect, not a new owner-approved task): finish the current bounded R02/T07 execution without silently changing its baseline; resolve this debt before dependent T09 price transfer and production pricing acceptance. Review impact before authorizing T08. Do not mark the debt closed by the current R02 closure or start T08 implicitly.

### Owner decision

Validity belongs to a price-list version, never to individual price records. A price list already assigned to a customer or accounting mapping must retain its permanent identity when new prices are published. New versions change prices, not the identity or existing associations. This supersedes the previous dual list/member validity design for the future approved implementation.

### Target contract

- Stable PriceList: permanent ID, unique code, name, currency, enabled/disabled state.
- PriceListVersion: parent list ID, version identity, effective start/end, publication lifecycle. No overlapping published intervals for one list. A valid version is selected by the authoritative business date.
- Price: version ID, catalog item/service ID, exact decimal amount. Unique per version/item; no independent effective dates and no separate currency override. Retain independent base-price semantics; no implicit list selection or fallback.
- Existing customer, group, accounting tier/group mapping references keep the stable list ID. Publishing a version must never delete or reassign them.
- New draft can copy previous version; edit only intended prices; published price content and historical references remain immutable. Schedule a version atomically, with safe interval transitions and explicit gap handling; do not silently choose an expired or ambiguous version.
- Historical issued quotations and PDFs retain their sealed amount, existing provenance and, for newly issued documents, the concrete version ID. Draft repricing follows explicit existing policy; do not automatically rewrite previously agreed amounts.
- Preserve exact money, current operational IRR constraints, actor permissions/RLS, locking and native Twenty/SDK architecture. No parallel pricing engine.

### Required architect work before implementation

Inventory schema, native metadata/views, membership editor, picker, save/issue guards, mapping and import paths, SDK and existing rows. Define a non-destructive migration that preserves stable IDs, existing relations and historical seals. Existing member-specific intervals may be incompatible with the new model: classify and report conflicts, preserve originals, and require explicit resolution rather than flatten or silently reinterpret historical data. Specify version publication concurrency and validity boundary semantics, bulk copy scalability, permission model, version retention and rollback. Keep all old evidence intact. Remove price-level validity from new UI and authoritative resolution only after migration and compatibility proof.

### Closure gates

1. Same list ID and all existing associations before/after new-version publication.
2. Copy/edit draft and publish atomically; exactly one applicable published version at any instant, including boundary dates; explicit no-version refusal.
3. Unique price per version/item; duplicate concurrent writes and overlapping publication refused.
4. New prices picked at effective time without reassignment; previous prices and historical quotations/PDF unchanged.
5. Safe migration of legacy rows/interval conflicts with before/after counts, content hashes, relation checks and rollback.
6. Native UI create/copy/edit/publish, Persian date/currency/amount UX, real browser and database-backed tests.
7. All affected picker, T06 seal, T07 mapping, future T09 transfer and permission/security regressions verified.

No code, migration, metadata apply, runtime or acceptance has occurred in this debt-registration change. The owner explicitly requested tracking this important architecture issue; execution sequencing and unresolved migration decisions remain architect-owned.
