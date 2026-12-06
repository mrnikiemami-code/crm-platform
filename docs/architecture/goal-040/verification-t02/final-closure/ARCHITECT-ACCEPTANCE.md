# T02 — Architect technical acceptance (internal scope)

Decision: **ARCHITECT_ACCEPTED / CLOSED for internal issuance scope**. Not production or security acceptance; no owner acceptance recorded. Evidence reviewed at `ef9a05794671b2af6966bb06539d6cbb985e7a84`, runtime source `d919b2d4469dda132ffcf92025f476399ef70b03`, image id `sha256:1ada40d0f01f006d86ba37bc017d6a2be03ca75fb4d70d31cc5737665b421e37`.

## Independently reviewed committed evidence
- Harness output 14/14, exact number/time/version, issuer present, matching independent SHA-256, rollback at issue for missing unit/issuer and altered totals, all 29 prior full-row digests unchanged, single seal on resend/duplicate refusal, persisted amount parity, UI exact history text/hash.
- Server/Worker matching image id and build tag; build/deploy and SDK update logs corroborate the runtime identity. SDK plan 0 add / 1 change / 0 destroy.
- Same-status transition refusal is a scoped source correction with focused test. No modification to prior evidence or historical data by this review.

## Qualified decisions and explicit open items
- T02-11: native permission refusal and unchanged DB accepted as the security behavior for the tested actor. Error envelope UNEXPECTED instead of PERMISSION_MISSING is an error-mapping issue, not an authorized write; carry to existing T17/T18 security/guard checks.
- T02-09: create reached REVISION_IMMUTABLE; runtime merge was blocked by absence of duplicate criteria, not by proof of reaching the merge hooks. Hook unit coverage reported. Generic REST/Import/bulk HTTP not separately executed. Do not label these runtime routes verified. Complete generic parent creation, REST/import/bulk and native write-surface coverage in existing T17, confirm in T18 before internal readiness/production claims.
- T02-01 used a programmatic DOM click on the lifecycle control, with observed matching HTTP, not a manual pointer-actionability test. Actual manual owner review remains R01.
- SDK placeholders retained, accepted as an internal compatibility decision relying on application write authority; this is not a database NOT NULL or universal integrity guarantee. Full tenant-authoritative issuer configuration belongs to T11.
- Two build logs exist (architect tip and final corrected tip); do not claim a single build overall. No further build/test loop is authorized for T02 unless a demonstrated regression occurs.
- Existing Dev credential exposure/rotation OPEN; no live Asan. Preview Vite reportedly exited and :3001 is occupied by Hermes after evidence capture; runtime gate evidence remains historical. Do not terminate unrelated processes or allocate new port. Restore existing CRM preview when authorized before owner review.

No code, build, runtime, migration or data mutation performed by architect during final review. Next T03 only after owner's execution request, on same branch and existing infrastructure. R01 after T03. Residuals above are explicit gates, not waived.
