# T08-A — Owner-approved bulk price-list UI

Owner decision, 2026-12-15: implement the design preview exactly as approved ("خوب این رو دقیق می خوام همینطوری طراحی بشه").

Canonical visual and interaction reference: `packages/twenty-front/public/price-list-design-preview.html` at commit `976043fb00250ad8abef9535dd1c9f8d43ba7ce1`, blob `a3f27ae482930fa2a973137c59ee11a0a09d8476`. Cursor reported HTTP 200 and smoke-tested picker, add, select-all, bulk pricing, validation and remove dialog cancel. This is owner DESIGN approval only, not R02 runtime acceptance or production readiness.

## Binding UI contract

- Open the actual price list directly into its pricing workspace; no separate per-price creation form or manual Price name. Keep the approved header (list name, code, currency, draft status), three counters, toolbar, table with checkbox / item name and code / unit price, and footer with one save action, including RTL, sizing, spacing, order, labels and responsive behavior.
- Preserve searchable paginated picker (20/page), page-level select all, persistent selection across pages/search, selected count, disabled already-present items, one add action and cancel. Keep amounts empty for newly staged rows; no default zero.
- Editable per-item price, exact nonnegative monetary values according to currency precision, localized formatting, explicit zero distinct from empty. Bulk common price applies to empty rows by default; overwriting existing prices requires explicit opt-in. Remove selected rows only from the draft, with confirmation, not from the catalog.
- Keep validation actionable and row-specific; save once. Replace preview-only messages with truthful persisted success/failure, retaining the draft and enabling retry on error. Preserve existing shared localization, components, accessibility and workspace permission boundaries. No redesign or extra fields/steps. Functional adaptations (loading, errors, read-only published state, version context, real currency) may be necessary, but must not change the approved workflow; flag any material visible deviation for owner review.
- The standalone HTML is a design fixture only. Production must use native React components, existing authenticated navigation, real authorized paginated catalog and stable list/version APIs, exact monetary storage, bounded requests and transactional writes. Do not embed the standalone page, implement a second price engine, persist mock data or introduce a client-only authoritative store.

## Sequence / gates

1. Close R02 runtime gate in R02-OWNER-PRICE-FEEDBACK.md and obtain explicit owner acceptance; do not treat this design approval as R02 acceptance. Preserve evidence. Do not clean up existing fixture rows without separate authorization.
2. After R02 acceptance and architect authorization, implement T08-A versioning and native bulk UI as one coherent workstream under AD-G040-001 in ARCHITECTURE-DEBT.md. Keep permanent PriceList identity and existing references; draft versions editable, published immutable, no overlapping effective intervals, historical seals preserved; migration conflicts must be explicit. Do not write through old per-price validity semantics as a temporary shortcut.
3. Run actual browser and persistence acceptance: approved layout in RTL desktop/mobile, multi-item search/page retention, independent amounts and zero vs empty, duplicate/invalid/unauthorized handling, bulk overwrite opt-in, cancel, atomic save/readback, reload, published read-only, version publication and stable associations. Compare screenshots against the canonical preview.
4. Fast build/refresh on existing `http://localhost:3001`; no new branch/worktree/ports/DB, no Docker rebuild. Push fast-forward and report SHA, actual URL, tests and blockers. Stop for owner UAT. T08-B/T09 remain governed by the original roadmap and gates.

No implementation or runtime acceptance is claimed by this decision record.
