# T02 independent architect review — BLOCKED_REPROOF

Reviewed candidate `638c2e4ded7a31bbe2571ee9c4b829713111d186`, evidence commit `6f571dac690`. Keep previous evidence unmodified; the reported 14/14 is not architect accepted.

Confirmed defects:
- T02-03 explicitly allowed omitted issuer; recorded hasIssuer=false. New issuance now requires an issuer legal name and snapshots the existing header fields; historical bytes unchanged. Full workspace-owned issuer configuration remains T11, no parallel authority or invented production identifiers.
- T02-01 was browser fetch, not actual click. T02-02 did not compare the revision/header version or timestamp. Harness now uses actual lifecycle buttons and exact checks.
- T02-09 accepted arbitrary GraphQL errors; now requires REVISION_IMMUTABLE. T02-10 did not require successful SENT or a duplicate refusal. T02-11 previously skipped issuance when draft was denied; now explicitly attempts issuance on a valid pending fixture under limited actor, checks exact refusal and unchanged record/revisions.
- T02-14 accepted a generic number/status OR and no history; lifecycle now has read-only history from existing quotationRevision under original actor native read policy. UI renders actual revision name/date/hash; harness requires exact identity and history.
- Previous T02-07/08 tested draft refusal only; issuance-time tamper/rollback proof remains required. T02-12 hash membership alone does not prove per-row historical byte preservation; T02-13 needs all persisted line amounts and six-place exact parity. Reproof must cover these residuals and safe isolated synthetic fixtures.
- Existing running image lacks source-only pre-insert assertion and these new changes. Do not label candidate TECH_VERIFIED. Coordinate one necessary coherent Dev refresh and SDK front-component apply, no new infrastructure. Do not defer this gate to T18 or start T03.
- SDK restriction accepted only as a compatibility constraint, not a DB integrity guarantee. Existing schema placeholders unchanged; establish full write-surface guard inventory, mutation/rollback and historical preservation before acceptance.
- Unit, typecheck, build, browser and DB not executed by architect via GitHub. Source review only; require targeted tests. No migration, Dev runtime, Intranet or Asan changes. No historical row touched.

Rollback: revert this source commit as a unit only if required; do not revert prior T01/T02 history or delete any issued document. Retain audit and evidence.
