# CRM-G040-T05-INTEGRATED-VERIFICATION
Status: source checkpoint only; no PASS until execution.
Source anchor: 551d0e20589e8717b5cc0a46587882fc441f4000. Pull the final documentation commit on the existing feat/crm129-g040-fast-dev branch. Read Architect Recovery and T05 IMPLEMENTATION.md.

## Execution
One coordinated execution; no product edits by verifier and no repair loop. Existing workspace, DB, API :3002 and Vite :3001 only; preserve 127.0.0.2:3001 Stimulsoft. No live Asan. Run server, front, and quotation SDK typechecks plus focused T05 unit tests, common query hook regression, T04 base price guard, accounting item apply and existing RTL/amount/date regression tests. Stop before metadata apply if compile/DI/test failure or incompatible SDK plan. Report any failing file/line and original output. Capture additive SDK plan; apply --no-delete only after safe plan (new list fields, native view/command/component, intentional read-only legacy default flag). No schema reset, backfill, or delete. Capture before/after complete pre-existing Price/PriceList rows, including currency/default, exact base prices and previously issued revision hashes; explicitly distinguish the added fields and expected metadata changes from business data. Use one coordinated runtime refresh for changed server and UI; reuse layers where possible. No full rebuild loop.

## Gates
| ID | Evidence required |
| --- | --- |
| T05-01 | Typechecks, focused tests, native hook DI and signed-user host actions; ordinary CRUD unchanged. |
| T05-02 | Native price-list create/edit/reload: explicit normalized unique code, name, active currency, validity, lifecycle; legacy NULL remains NULL until explicit owner assignment; duplicate code rejected. |
| T05-03 | Same catalog item assigned independent exact prices in two lists (wholesale and representative); no implicit base price or quotation repricing; zero vs missing. |
| T05-04 | Contextual member panel opens for exactly one list; name/SKU literal server search, two+ distinct pages, max 20 rows per response, page clamp after removal; no fetch-all. |
| T05-05 | Edit and reread exact six-decimal amount, reject stale edit/delete, reversed dates and same-item/list overlapping ranges; adjacent disjoint dates and distinct lists allowed. |
| T05-06 | Remove one member via confirm and soft deletion only, cancellation no write; item, other list price and historical issued seals untouched. |
| T05-07 | Active/unknown/inactive currency, list inactive/uncoded, wrong-list id, missing actor/limited native role/field/RLS, application token, inverse relation, upsert/bulk/destroy/restore and workflow bypass refusal; no unexpected writes. |
| T05-08 | Real two-writer workspace ORM/HTTP evidence, overlapping membership and duplicate code exactly one winner, disjoint periods and independent lists succeed; direct mock writer also obeys locks; rollback no partial writes. Not a mocked or disposable-table substitute. |
| T05-09 | Full original row/seal preservation and cleanup, no live Asan; report explicitly if historical overlap is present, do not repair or guess mappings. |
| T05-10 | RTL native list grid/form and member panel in Persian, screenshots at 1440 viewport and narrow 360/480 side-panel widths plus computed direction/overflow. Names mixed فارسی/Latin, SKU AB-120/7, ISO currency code USD, amount ۱۲٫۳۴۵۶۷۸ and ۲٬۵۰۰٬۰۰۰, dates ۱۴۰۵/۰۱/۰۱ with Gregorian DB value; verify bidi ordering, no overlap/clipping, tab sequence/Enter, correct previous/next, date clearing and confirm cancel. LTR locale smoke: direction follows locale, code/number/date remain isolated; no claim of complete translations. Check host calendar preference and native date bridge. |

All results PASS/FAIL/NOT_RUN driven by actual evidence. Preserve historic evidence. Store outputs and screenshots under verification-t05/integrated-gate/. Redact tokens and credentials. Commit and push evidence and return verified source SHA, build/SDK/test summaries, per-ID result, preview URL, blockers and evidence commit. STOP_FOR_ARCHITECT_REVIEW; no T06/R02.
