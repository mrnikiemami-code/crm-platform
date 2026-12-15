# Goal 040 — Architect-owned architecture debt

## AD-G040-001 — Stable price-list identity and effective-dated versions

- Recorded: 2026-12-14, owner R02 feedback.
- Priority: P0 architectural / financial integrity.
- Owner: Architect.
- Status: IMPLEMENTED_PENDING_OWNER_UAT — T08-A native workspace + version APIs on `feat/crm129-g040-fast-dev`; owner real-UAT gate open.
- Baseline: `46a446f4d5bf6bd36943656d30192954dbf3393e`.
- Scope: T04–T07 pricing contracts and downstream T09/T10 commercial integration, historical quotation provenance.
- Scheduling decision (owner requires delivery within the original 20 tasks, 2026-12-14): incorporate the complete debt into existing T08 as its first mandatory workstream, T08-A, followed by the original inventory/item-observation scope T08-B. These are internal workstreams, not additional numbered tasks. No T21. T08 remains stopped until explicit owner R02 acceptance and architect authorization. T08 cannot be accepted and T09 cannot begin until every AD-G040-001 closure gate passes. T09 transfer must use stable list IDs and explicitly selected writable draft versions; it must never mutate a published version. R03 owner review includes version publication and stable association proof.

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

### Owner UAT amendment — bulk price maintenance (2026-12-14)

The current one-item-at-a-time membership editor is insufficient. T08-A must deliver one native list-version workspace with paginated searchable multi-item selection, selection retained across pages, a staging grid of selected items and exact individual prices, optional explicit bulk common-price entry, review/validation and one save action. Do not create a row from an unentered amount; zero is explicit. Keep requests bounded and validate each item's permissions, active state and uniqueness in the draft version. A failed batch must report affected rows without silent partial publication. Published versions remain immutable. The price record's generic SDK name has no business meaning and must not be manually requested; keep technical metadata and historical data intact. The user works from the list, not a separate form per price. Add real UI multi-select, different amounts, duplicate/invalid row, page retention, save/readback and publication tests to gate 6. This is within the existing T08-A workstream, not T21.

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
