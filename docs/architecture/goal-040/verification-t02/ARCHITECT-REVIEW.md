# T02 independent architect review — BLOCKED_REPROOF

Reviewed candidate `638c2e4ded7a31bbe2571ee9c4b829713111d186`, evidence commit `6f571dac690`. Keep previous evidence unmodified; the reported 14/14 is not architect accepted.

Confirmed defects:
- T02-03 explicitly allowed omitted issuer; recorded hasIssuer=false. New issuance now requires an issuer legal name and snapshots the existing header fields; historical bytes unchanged. Full workspace-owned issuer configuration remains T11, no parallel authority or invented production identifiers.
- T02-01 was browser fetch, not actual click. T02-02 did not compare the revision/header version or timestamp. Harness now uses actual lifecycle buttons and exact checks.
- T02-09 accepted arbitrary GraphQL errors; now requires REVISION_IMMUTABLE. T02-10 did not require successful SENT or a duplicate refusal. T02-11 previously skipped issuance when draft was denied; now explicitly attempts issuance on a valid pending fixture under limited actor, checks exact refusal and unchanged record/revisions.
- T02-14 accepted a generic number/status OR and no history; lifecycle now has read-only history from existing quotationRevision under original actor native read policy. UI renders actual revision name/date/hash; harness requires exact identity and history.
- T02-07/08 now inject controlled faults into freshly created synthetic pending documents and require issuance refusal plus unchanged header and revision rows; T02-12 compares per-ID full-row digests including soft-deleted history; T02-13 compares each exact persisted line/header amount against its canonical micros value. T02-05/06 restore explicitly identified synthetic fixtures in finally blocks. Require CRM129_T02_TEST_PRICE_ID; no arbitrary latest price mutation. Actual reproof remains mandatory.
- Existing running image lacks source-only pre-insert assertion and these new changes. Do not label candidate TECH_VERIFIED. Coordinate one necessary coherent Dev refresh and SDK front-component apply, no new infrastructure. Do not defer this gate to T18 or start T03.
- SDK restriction accepted only as a compatibility constraint, not a DB integrity guarantee. Existing schema placeholders unchanged. Added missing quotationRevision.mergeMany and quotation.mergeMany pre-query guards; financial documents must not be merged or have history reparented via generic record merge. Generic parent create, REST/import/bulk coverage and direct ORM bypass inventory remain to be verified. Require actual mutation/rollback and historical preservation proof before acceptance.
- Unit, typecheck, build, browser and DB not executed by architect via GitHub. Source review only; require targeted tests. No migration, Dev runtime, Intranet or Asan changes. No historical row touched.

Rollback: revert this source commit as a unit only if required; do not revert prior T01/T02 history or delete any issued document. Retain audit and evidence.

Second review source changes: explicit Actions-tab navigation, stricter persisted financial/rollback/history checks, same Server/Worker image ID and expected image tag gate (CRM129_T02_EXPECTED_IMAGE). Image tag is not independent proof of build provenance: retain exact build-to-source record. No runtime execution. Use an explicitly confirmed synthetic price, person and company, and record failures without rewriting old evidence.
