# TASK: CRM-129-ACCOUNTING-DOCUMENTS-FINAL-CLOSURE

**Owner instruction:** one bounded final task, no recurring audit loops. Complete the remaining Stagewise UX changes and prove the architect's committed source corrections on the actual Dev installation. No phase expansion or Task 2.

## 1. Baseline and execution rules

- Repo: mrnikiemami-code/crm-platform; existing branch `feat/crm129-g040-fast-dev`; local workspace `D:\CrmSource\twenty-g040-phase1`.
- Source/test candidate: `8841bcb803d63f5159193a5a2622411d712dd10e`. Fetch current branch and fast-forward safely (preserve local changes; no reset, force push, new branch or worktree). Read `CRM-ARCHITECT-RECOVERY.md`, this contract and previous design evidence.
- Architect has already changed source: native original-role document list/filter/sort/page/count; direct action authority; native draft header write and old/new party authorization in the transaction; direct UI lifecycle transaction native UPDATE policy; PDF original-role read/completeness guard; exact decimal price regex; fail-closed register data, request epoch/context, debounce; actual send via existing lifecycle panel, Host PDF acknowledgement. Do not rewrite or duplicate these.
- Stagewise 1.31.1, existing Metis deepseek-flash and CDP :9222: Stagewise itself must perform React markup, layout and CSS refinements. Record real tool calls and changed paths. Cursor coordinates/wires, fixes verified technical defects, validates, builds and deploys. No substitute designer, OpenDesign, Hermes or OpenCode. No model/provider/key/config changes.
- Dev `http://localhost:3002`, existing HMR :3001 / SDK watch. No new host, DB, port, deployment target or schema reset. No Intranet :6080, live Asan, real outbound SMS/email/Bale or customer delivery. Use isolated owned Dev fixtures and mock provider only. Do not delete operator records or alter accepted financial policy.
- Use fast loop; targeted builds while iterating, one coherent final release-style install. Reuse unchanged valid evidence, not previous-candidate runtime PASS claims. No pause for minor approvals; fix ordinary in-scope failures autonomously. If a material policy choice is necessary, report the precise blocker, not a fake PASS.

## 2. Stagewise visual closure (V01–V08)

V01. Single-line primary and refresh buttons; standard equal height, alignment, width and spacing. Use existing tax table toolbar/design system; no extra title/subtitle competing with the tab label.

V02. Search and status/type filters aligned, compact, searchable/native where applicable. Remove the permanent pointer focus ring but preserve keyboard focus-visible indication; use existing host menu boundary, not a global accessibility override.

V03. Center pagination; include row-count selection (8/20/50 or established shared choices, server max 100), bind pageSize to the server query, reset on filter/size change, use server count/clamped page. No client re-pagination.

V04. Fixed, labeled action column, consistent RTL/LTR layout, standard RowMenu, no clipping; outside click and Escape close correctly. Reuse existing LedgerRegister and RowMenu; do not fork tax table.

V05. Localized currency name (IRR = ریال in Persian), actual Jalali dates and exact amount format; no guessed issuer/customer/number; inspect installed metadata against manifest before resolving missing issuer label. No fictitious row sequence as document number. Use the existing draft label for unnumbered documents.

V06. Click document number opens existing quotation context without forced redirect. Create preselects the current Person/Company using current draft form, edit opens same form, preserve current customer page. Verify mobile behavior of native ViewRecord host (known fallback can navigate); reuse native side panel mechanism rather than changing global routing.

V07. Desktop 1440 and mobile 390, FA RTL and EN LTR, consistent table/header/row heights, no horizontal overflow or inaccessible actions, no raw technical text.

V08. Render only real quotations; no demo fallback, future document types or fake records. Controls reflect actual server authority (not merely status). Use existing lifecycle permission contract or bounded authoritative per-page capabilities; do not use N+1 unbounded requests or create a parallel permission engine.

## 3. Focused acceptance (A01–A10)

A01. Typecheck server/front/renderer/app, manifest plan/apply idempotent, targeted Jest (document service/controller, draft persistence, immutability, PDF, existing link/share) and app Vitest (document query/format and quotation regressions). Existing price provenance positive must SAVE and retain authoritative list name; wrong-price/list/amount remain rejected. Fix real defects, do not relax tests.

A02. Real authenticated HTTP with Admin, restricted/read-only and denied actors on controlled existing-workspace roles. Prove Person/Company lists, caller-role object/field and record permissions, cross-party and cross-workspace IDs rejected. Readable customer + hidden quote must not expose ID/total/count; denied fields cannot be disclosed by search/order/count/PDF. No metadata permission broadening or service-role fallback.

A03. Real PostgreSQL evidence for direct UI transitions/draft inserts and updates: native conditional update policy in the transaction, version/immutability/seal, missing/forged/new/old inaccessible customer; read-only shared quote cannot mutate; rollback leaves header/lines/unit locks and numbering unchanged. Verify native scoped header writes work on the installed metadata (no bypass added to make tests pass). Child writes remain domain-owned by parent transaction; validate line scope and field permission contract. Preserve all original unit, pricing and tax guards.

A04. Direct ID calls get-lifecycle/PDF/link/revoke/share/transition/save-draft: prove no unauthorized data, token, side effect, or provider dispatch; test legacy domain-owned link/share writes and permission change/race boundaries. PDF checks actual readable quote, party, revision/lines; sealed inaccessible or partially visible document must be rejected, never rebuilt partially; prove authorized positive draft and sealed PDF download. Do not grant all users access to confidential revisions to pass.

A05. >200 exact owned quotation fixtures across pages, deterministic date ties and exact numeric sort (2/10/100), search number/customer, status/type filter, pagination/count/page-size boundaries, SQL parameter binding, bounded response and explain/index evidence. No stale results or link tokens when switching customer/filter. Simulate server refusal/unavailable and show real error, not mock data.

A06. Person and Company real Playwright: both tabs at position 80, last after Calendar (owner UAT change 2026-12-03; supersedes position 25), persist after reload/app update; no redirect; new draft auto-selects party; save and edit real records; click number/open, actual PDF download, actual send panel with mock delivery and honest status semantics. Send is NOT merely SENT transition; manual share is not delivered. No live outbound.

A07. Nine row actions open/use correctly under relevant roles and status; actual menu dismissal, keyboard, mobile, toast, reload and appropriate read-only state; history opens original native record/timeline. Assert no unauthorized UI actions.

A08. Native Timeline types persist; verify manifests and native navigation. Task 2 real commercial event publication stays PENDING_IMPLEMENTATION; no parallel timeline.

A09. Tax table and shared RowMenu/renderer regressions, normal standalone quotation form/lifecycle/numbering/PDF, existing app/Host behavior preserved. D01–D10 evidence reconciliation; actual candidate identity, no pre-existing failure concealed.

A10. Final coherent Dev install, health 200, evidence screenshots for design and compact machine-readable acceptance with exact commit/image/app checksum and PASS/FAIL/NOT_RUN. Push same branch and update architecture recovery. No duplicate tasks, no unrelated development.

## 4. Report and stop

TASK / STATUS / STAGEWISE_EXECUTION / V01–V08 / A01–A10 / D01–D10 / SECURITY / REGRESSION / COMMIT / DEV_URL / BLOCKERS.

If all scoped gates pass: STOP_FOR_USER_DESIGN. Otherwise BLOCKED with exact evidence. Do not start Task 2, live accounting or intranet deployment.
