# T10 — Inbound HTTP acceptance (A01–A07, E01–E04)

Evidence class: **INTEGRATION** — authenticated HTTP `POST http://localhost:3002/rest/quotation/actions` against the running Nest server and worker, real Workspace ORM, existing dev database, isolated synthetic fixtures on two dedicated Mock fixture connections plus the default Mock connection. Independent PostgreSQL readbacks after every step.

- Script: `packages/twenty-apps/internal/quotation/scripts/verify-t10-party-integration.cjs`
- Detailed run quoted below: `integration/t10-party-integration-1797577952301.json`, log `logs/integration-run-final.log`, exit code 0, `T10_INTEGRATION_OK` (app 0.1.119)
- Re-executed unchanged against the final deployed artifacts (app 0.1.120): `integration/t10-party-integration-1797581833673.json` (also `-latest.json`), log `logs/integration-run-0.1.120.log`, 28/28 PASS, exit code 0, `T10_INTEGRATION_OK`
- Fixture tag `T10F952301`; actor `027d9706-5b53-48cd-be31-d06f82fec3ee` (pilot.a, admin)
- Earlier runs kept as history: `…1797576388901` (FAIL), `…1797576681268` (FAIL), `…1797576883423` (FAIL) — they found the two product defects and fixture-generator bugs; `…1797577392302`, `…1797577785910` (PASS before final cleanup hardening).

| ID | Requirement | Method | Expected | Actual | Status |
|---|---|---|---|---|---|
| A01 | Read-only paginated preview with type, state, suggestion, conflicts | `accounting-import-preview-parties-page` over 11 fixtures | correct decision + conflict per row | `p1 NEEDS_CRM_RECORD/PERSON`, `c1 NEEDS_CRM_RECORD/COMPANY`, `pLink/cLink LINK_SUGGESTED`, `unknown PARTY_TYPE_UNKNOWN`, `dupCode DUPLICATE_REMOTE_CODE`, `dupNat NATIONAL_CODE_CONFLICT`, `dupLegal LEGAL_ID_CONFLICT`, `dupEco ECONOMIC_CODE_CONFLICT`, `dupMob AMBIGUOUS_MOBILE`, `deletedMatch CRM_CUSTOMER_DELETED` | PASS |
| G06 | Preview writes nothing | counts + vendor KV md5 before/after preview | unchanged | counts `268/63/122/64` identical, `vendorMd5Unchanged: true` | PASS |
| A02 / E01 | Create Person + link atomically, then explicit update and readback | apply `createNew`, outbound UPDATE, readback | same person stays linked | person `80e7f694-…`, link `d81c04ca-…`, remote version `t10-77523011-v1-u`, `PARTY_UPDATE:SUCCEEDED` | PASS |
| A03 / E02 | Create Company with legal id | apply `createNew` on company fixture | native Company, legal id kept | company `66703b67-…`, legal id `79523010003`, version `t10-77523012-v1-u` | PASS |
| A04 / G09 / G10 / G12 | Link existing Person and Company without touching CRM fields | apply with explicit `internalPartyId` | 2 links, CRM rows byte-identical | `createdLinks: 2`, `personUnchanged: true`, `companyUnchanged: true` | PASS |
| A05 / G11 | Refresh link version without replacing CRM profile | remote version bump, apply | `LINK_UPDATED`, profile untouched | `REMOTE_CHANGED / REMOTE_VERSION → LINK_UPDATED` | PASS |
| A05 / G05 / G24 / G25 | Explicit field-scoped profile update with stale protection | `updateProfile` + `profileFields`, stale remote, stale CRM, unchosen field | stale refused; chosen field only | `ACCOUNTING_PARTY_REMOTE_STALE`, `ACCOUNTING_PARTY_CRM_STALE`, `PROFILE_UPDATED` (field `accountingAddress`), unchosen ⇒ `INVALID_INPUT` | PASS |
| A06 | Cancellation writes nothing | browser cancel (W05) + no request sent | zero writes | see T10-BROWSER-ACCEPTANCE W05 | PASS |
| A07 / G29 | Accurate per-row results in a mixed batch | 4 selections: synced, unknown type, new, linkable | each row reported in its own category | `UNCHANGED:ALREADY_SUCCEEDED`, `REFUSED:PARTY_TYPE_UNKNOWN`, `CREATED_CUSTOMER`, `LINKED`; counts `created 1, links 2, unchanged 1, refused 1, notProcessed 0` | PASS |
| E03 (inbound half) | Link remote Person/Company to existing CRM records, no extra remote customer | outbound CREATE refused, then explicit link | `vendorCopiesAdded: 0` | candidates `77523040`, `77523041`; `ASAN_CUSTOMER_ALREADY_EXISTS`; next mode `UPDATE` | PASS |
| E04 / G13–G23 | Identity conflicts refused with zero writes | apply each conflicting fixture | specific refusal codes | `REVERSE_LINK_CONFLICT`, `PARTY_TYPE_UNKNOWN`, `PARTY_TYPE_MISMATCH`, `DUPLICATE_REMOTE_CODE`, `NATIONAL_CODE_CONFLICT`, `LEGAL_ID_CONFLICT`, `ECONOMIC_CODE_CONFLICT`, `AMBIGUOUS_MOBILE`, `CRM_CUSTOMER_DELETED`, tombstone `ACCOUNTING_PARTY_MAPPING_DELETED`, duplicate external identity `REVERSE_LINK_CONFLICT` | PASS |

Batch semantics (§5.2): each selected row commits in its own transaction; the service never claims a whole-batch rollback. A failing row is `REFUSED` with its code; rows after a transport failure are counted `notProcessed` by the UI.

Cleanup (identity-scoped): `timeline 60, links 24, persons 24, companies 5, connections 2, snapshotRows 2`; `timelineOrphans 0`, `snapshotLeft 0`, `leftoverTagged 0`. Owner digests before = after (see T10-HISTORICAL-PRESERVATION).
