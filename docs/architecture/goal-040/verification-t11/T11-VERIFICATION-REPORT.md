# CRM-G040-T11 — Compact Verification Report

- **Task ID**: `CRM-G040-T11` (Workspace legal profile authority, active `workspaceMember` seller authority, sealed revision/PDF immutability, destination-specific `VisitorID` mapping)
- **Status**: `READY_FOR_OWNER_T11_UAT`
- **Branch**: `feat/crm129-g040-fast-dev`
- **Baseline**: `a433dfaa2f54297bd835f130f73c88eb745c762b`
- **Installed App Version**: `quotation@0.1.127` (`50a8667b-39cc-4e1c-ae3b-dab5ec41d117`, additive `yarn dev:cli -r dev-crm129 apply --no-delete`, follow-up `plan --no-delete`: `"No changes. Twenty metadata matches your manifest."`)
- **Runtime**: Frontend `http://localhost:3001`, API `http://localhost:3002/healthz` (`ok`)
- **Fast Build SHA-256 Parity** (`modules/quotation/services/quotation-issuer-authority.service.js`):
  - Host / `twenty-server-1` / `twenty-worker-1`: `f0d521d65c5a3a44410e21296982e904c5806a7375c85a60de302ecd61b4fe0c`

## Verification Commands & Results

1. **`twenty-server` unit & typecheck**:
   - `npx tsgo -p tsconfig.json --noEmit` -> exit `0`
   - `oxlint --type-aware` on touched files -> `0` errors, `0` warnings
   - Focused Jest (10 suites / 181 tests including `quotation-t11-identity-authority.spec.ts`) -> **PASS**
2. **`packages/twenty-apps/internal/quotation` unit & typecheck**:
   - `yarn typecheck` -> exit `0`
   - `oxlint` on touched files -> `0` errors, `0` warnings
   - Vitest (97 files / 1004 tests including `accounting-outbound-visitor-mapping.test.ts`) -> **PASS**
3. **Runtime Acceptance (`verify-t11-acceptance.cjs`, exit `0`, `T11_ACCEPTANCE_OK`)**:
   - `T11-01-issuer-profile-authority-and-isolation`: **PASS** — settings-role gate (`ISSUER_SETTINGS_FORBIDDEN` for `pilot.b@local.test`), complete & empty save/readback, two-workspace isolation (`afc7afb6` vs `5366ae07`).
   - `T11-02-seller-picker-paging-and-refusals`: **PASS** — bounded server-side paging (`limit: 1`, `offset: 0 -> nextOffset: 1 -> offset: 1`), search & `selectedId` retention, refusal of forged `visitorName` (`SELLER_LABEL_FORGED`), foreign-workspace member (`SELLER_MEMBER_NOT_AVAILABLE`), and client issuer override (`ISSUER_CLIENT_OVERRIDE_FORBIDDEN`).
   - `T11-03-draft-issue-seal-pdf-immutability-and-legacy`: **PASS** — persisted `sellerWorkspaceMemberId` + server-resolved `visitorName` + workspace issuer in PostgreSQL, stale-profile issuance refusal (`ISSUER_PROFILE_REFRESH_REQUIRED`), explicit refresh, `DRAFT -> PENDING_INTERNAL_APPROVAL -> READY_TO_SEND` seal freezing `sellerSnapshot` + `issuerSnapshot`, post-issue profile mutation leaves `snapshotHash` & `snapshotJson` byte-identical and PDF valid (`%PDF`), legacy quotation `b1696e40-18ca-4170-a38a-a020cd240113` PDF + hash preserved.
   - `T11-04-generic-graphql-write-guards`: **PASS** — direct GraphQL `createQuotation` and `updateQuotation` refused with `QUOTATION_DRAFT_SAVE_REQUIRED`.
   - `T11-05-visitor-mapping-and-export-prerequisite`: **PASS** — unmapped seller fails closed (`SELLER_MAPPING_REQUIRED`), seller-less quotation previews `VisitorID = 0`, limited user refused (`FORBIDDEN`), explicit Mock destination mapping (`reza reza -> 305`) resolves `VisitorID = 305`, second Mock destination remains isolated (`SELLER_MAPPING_REQUIRED`), stale `adapterVersion` fails closed (`SELLER_MAPPING_STALE`).
   - `T11-06-real-browser-3001-ui`: **PASS** — Edge headless on `http://localhost:3001`: admin saves & reloads «مشخصات صادرکننده» tab, quotation draft form displays read-only workspace issuer card + `SearchableCombobox` seller picker, accounting settings opens VisitorID mapping dialog, limited user sees disabled read-only issuer inputs.
   - `T11-07-owner-preservation`: **PASS** — pre-flight vs post-flight MD5 digests of `_quotation`, `_quotationRevision`, `_accountingConnection`, owner default connection `0f547f61`, `_catalogItem`, `person`, and legacy `snapshotHash` are **byte-identical**.
