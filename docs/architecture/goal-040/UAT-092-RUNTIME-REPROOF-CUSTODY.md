# UAT-092 runtime re-proof — fast loop activated, single coherent build, remaining blocker isolated

Date: 2026-11-29 (UTC+3:30). Repo `mrnikiemami-code/crm-platform`, branch `feat/crm-129-quotation`,
architect HEAD `c067ffa253bd487bc7e10793a96e5ac005ee56f7`.

Verdict: **STOP_FOR_ARCHITECT** — one acceptance criterion remains blocked by an architect-owned
server guard; every other criterion passes on a real browser plus Postgres readback against the
deployed artifact.

## 1. Fast development loop (activated and benchmarked)

| Loop | Status | Measured |
| --- | --- | --- |
| Vite HMR, `packages/twenty-front` on `:3001` proxying Dev `:3002` | working | **110 ms** edit-to-client-apply (`TabList.tsx`, mtime touch, Edge connected) |
| Cold page load through Vite | working | 3.7 s to DOM + HMR websocket on a warm server; 25 s for the very first transform |
| SDK `twenty dev -r dev-crm129 --no-delete` | working | full cycle ~45 s (build, upload, manifest, **98 entities synced**), `Api Client Generation done` |
| Renderer (`twenty-front-component-renderer`) | rebuilt in place | `nx build … --skip-nx-cache`, then consumed by Vite as source |

Notes and limits:

- `Chrome` cannot resolve `*.localhost` on this Windows host (pre-existing, reproduced again); all
  browser work therefore runs on the `msedge` channel. This remains a host limitation, not a product fix.
- Incremental SDK sync latency could not be measured without editing product source, which this
  checkpoint forbids; a mtime-only touch does not wake the Windows watcher. The full watch cycle above
  is the measured evidence.
- `/welcome` on `:3001` requires a workspace-name field; completing it would create a workspace, so
  authenticated UI verification was deliberately run against the deployed artifact instead.
- Vite's proxy, cookies and workspace resolution were proven live: `healthz=200`, `graphql` reached Nest,
  `findMinimalMetadata` returned `200`, and the app resolved workspace `4d` on
  `glorious-aqua-whale.localhost:3001`.

## 2. Single coherent build and install

- Build input: clean detached worktree of `c067ffa253bd487bc7e10793a96e5ac005ee56f7`
  (`build-crm129-dev-image.ps1`), no working-tree content, `APP_VERSION=0.1.103-uatsrc.c067ffa2`.
- Image: `twenty-dev/crm129:c067ffa253bd487bc7e10793a96e5ac005ee56f7`,
  digest `sha256:336587d2a81577e121cac4dff9d3fd163d7c20ce30c2fe0f9e4eeded37521cbb`,
  label `org.opencontainers.image.revision=c067ffa253…`.
- Recreated only `server` and `worker` of the existing Dev compose project `twenty`
  (overlays: Dev image, Dev app version, logic-function API, multi-workspace). Server reached
  **Healthy**; both containers report the same image; `healthz=ok`, `client-config=200`.
- Database, workspace `glorious-aqua-whale`/`4d` and Intranet `:6080` untouched. No schema command,
  no version bump, no product-source edit.

## 3. Source-level gates — all green

| Gate | Result |
| --- | --- |
| quotation `vitest` | **876 passed / 3 skipped** (81 files) |
| renderer confirmation effect (jest) | **2/2** — typed caller and legacy flat caller |
| host `NativeRowMenuBoundary` (jest) | **7/7** — outside dismiss, Escape, sibling isolation, disabled item |
| quotation `tsgo --noEmit` | clean |
| renderer `tsgo --noEmit` | clean |
| `twenty-front` `tsgo --noEmit` | **1 pre-existing error**, see §6 |

## 4. Runtime campaign on the installed artifact

All runs: real browser (Edge), authenticated workspace `4d`, assertions read Postgres directly.

| Suite | Result |
| --- | --- |
| `uat092-verify.cjs` — menus, dialogs, prerequisites shell, RTL, reload | **20/20 PASS** |
| `uat092-verify-catalog2.cjs` — searchable mapping, explicit kind, selected transfer + cancel | **9/9 PASS** |
| `uat092-verify-prereqs.cjs` — rounding/currency persistence | **3/3 PASS** |
| `uat092-verify-transfer-persist.cjs` — selected transfer of external item `1018` | **6 PASS / 3 FAIL** |
| `uat092-verify-bulk-transfer.cjs` — «انتقال همه» | **5 PASS / 4 FAIL** |

Persistence facts read from Postgres: 389 live catalog items, 17 live item links, 372 live rows in
`_price` (actual prices persisted), `unitRecordId` stored as the master record id on transferred rows,
`remoteVersion` pinned (`mock-camera-v1`).

## 5. Root cause of the remaining failures (evidence chain, not inference)

The confirmation bridge that caused the original UAT-092 complaint is **fixed**. Observed end to end:

1. Host dispatches `command-menu-item-confirmation-modal-result` with
   `{"caller":{"type":"frontComponent","frontComponentId":"2ebedd86-…"},"confirmationResult":"confirm"}`.
2. The guest worker consumes it and issues
   `POST /rest/quotation/actions {"action":"accounting-import-apply-items", … selections:[1018,1019]}`.
3. Nest answers `201 {"success":false,"code":"ACCOUNTING_LINK_CONFLICT",
   "message":"انتقال این دسته انجام نشد؛ هیچ ثبت ناقصی نباید باقی بماند."}`.
4. The operator sees that message (`TOAST_T+0.00s`), no rows are written, nothing is half-written.

Cause: `packages/twenty-server/src/modules/quotation/services/accounting-item-apply.service.ts`

- line 126 loads links with `withDeleted: true`; line 131 then asserts `existing.length === 0` for
  `CREATE_LINK`; line 155 asserts the reverse link set is empty as well.

The only two transferable mock items, external `1018` and `1019`, already have **soft-deleted** link rows
from an earlier verification round (`createdAt 2026-11-29 01:08/01:16Z`, `deletedAt 02:33Z`). Preview keeps
classifying them `LINK_SUGGESTED` (selectable), so the batch is announced as eligible and is then refused
by the server. Consequence: an external item that was ever transferred and then removed can never be
transferred again — a permanent state, not a race.

Secondary, same-run observation: the refusal path sets `setTransferError(...)` and then immediately calls
`loadPage(...)`, whose first statement is `setTransferError(null)` (`accounting-catalog-section.tsx`
lines 426-436 and 474). The inline error is therefore erased within the same tick; only the transient
snackbar survives.

## 6. Findings reported, not repaired

- `packages/twenty-front/src/modules/front-components/components/NativeSettingsTableHost.tsx:14` fails
  `tsgo` (`GridTemplateColumns<string | number>` assigned to `string | undefined`). Pre-existing at
  architect commit `dd92809e3b`, file unmodified here; `vite`/esbuild builds and the image ships.
- Unit FK coverage in current Dev data is 2 of 389 live catalog items (mock legacy data), so unit
  assertions on untouched rows prove storage shape, not coverage.

## 7. Required architect decision

Either (a) allow `CREATE_LINK` when every existing row for `(connectionId, externalItemId)` is
soft-deleted (and mirror the same rule for the reverse-link assertion), or (b) make the preview and the
guest eligibility predicate classify such rows as blocked with an explicit Persian reason so the batch is
never announced as eligible. Also decide how the inline refusal survives the immediate refresh.

After that decision, the re-proof is only the two suites in §4 that currently fail; no other criterion is
open. Operator data was not mutated to obtain a PASS: the two soft-deleted verification rows were left
exactly as found.
