# Reporting / Stimulsoft 2017.2.4 — POC recovery and preservation contract

Date: 2026-12-07. Branch: `feat/crm129-g040-fast-dev`. Audited CRM reference before documentation: `f685807d99d75b6a398cd0026cd0a72cfaa5be7f`.
Status: **POC_ACCEPTED_BY_OWNER (reported) / PRODUCTION_NOT_AUTHORIZED / LOCAL_SOURCE_ARCHIVE_PENDING**.
Scope: independent reporting discovery; does not replace the existing official quotation PDF or alter Goal 040 or its owner-review gates.
Authority of this document: owner's supplied Cursor report dated 2026-12-07, earlier POC/rejection/repair reports and architect review. Actual local source and latest approved PDF were not accessible to architect (local bridge list_projects returned internal error). Reported measurements are not independently rerun or certified; no source, build, deploy or licensing approval is claimed by this checkpoint.

## 1. Business purpose and decision

The existing CRM React-PDF engine (`modules/quotation/pdf/render-quotation-pdf.ts`, Persian font and ZWNJ support) serves the official sealed quotation and must remain unchanged. The new value is an end-user visual report/template designer with a data dictionary, fields, relations, drag/drop, reusable template versions and controlled printing across CRM entities. Select a replaceable reporting-engine contract rather than coupling CRM metadata or financial domain to Stimulsoft 2017. Product development is parked until the owner explicitly resumes; current Goal 040 continues independently. No production use of the old proprietary engine without verified license, security review and technical acceptance.

## 2. Local recovery / artifact identity

| Item | Reported location / value |
|---|---|
| Original portable installation | `D:\STIMULSOFT\Stimulsoft Reports 2017.2.4` |
| Isolated POC root | `D:\_SF_PREVIEW_3001` (outside CRM Git repo) |
| Preview URL | `http://127.0.0.2:3001/` only |
| CRM URL | `http://127.0.0.1:3001/` — independent, preserve |
| Start | `start-preview.cmd` or task `SF-Preview-127.0.0.2-3001` |
| Engine | Stimulsoft Reports.JS 2017.2.4, reported build 2017-11-14; local `public/sf` |
| Font | local `public/fonts/Vazirmatn-*.ttf`; distinct Regular and Bold families |
| Template | `public/template-preinvoice.mrt` |
| Approved example (reported) | `C:\Users\User\Downloads\preinvoice-FIXED-271KB.pdf` |
| Earlier QA | `qa-downloads/preinvoice-{5,30,100}rows.pdf` (earlier repair stage; not final approved bytes) |

No new port, database, Docker build, CRM runtime change, vendor-library modification or Goal 040 change was reported. The existing local loopback alias is a separate host bind; do not create another environment. Verify process/port ownership before starting or stopping either preview. Hard refresh the POC only. No production credentials or real customer records.

## 3. Reported capabilities and history of failed evidence

- Designer/Viewer mount in Chromium, native ribbon, A4, print, MRT download, localStorage save/restore, template editing. Five synthetic sources (Buyer, Seller, Invoices, InvoiceLines, Currency) with Persian aliases. Four logical relations: Buyer → Invoices, Seller → Invoices, Currency → Invoices, Invoices → InvoiceLines. A drag/drop test with synthetic library events added Text1, but actual mouse UX is not independently verified.
- Owner initially rejected unreadable Designer, then rejected downloaded PDF. CSS leak into old engine, missing registered fonts and broken export were real reported causes; existence of PDF header/text, count, or file size alone was misleading. Prior user PDF visibly had missing Persian/number ink and truncated wrapping; that negative example must remain a regression case if legally and safely available.
- First local Node 24 probe reportedly needed rgbcolor, jsdom, global.opentype, NodeJs.initialize() and manual font registration (Element/opentype undefined, blank PDF otherwise). Actual Linux/container production runtime not certified. WinForms/WPF desktop designers were present; POC uses JS only.
- Owner subsequently reported readable connected letters, full outlines, approx. 271KB final downloaded PDF. Final repairs and the native Save route were reported in latest Cursor handoff. Earlier 96KB/133KB/242KB QA files preceded full font repair; do not treat as final passing corpus. Previous independent MuPDF/pdfjs, pdffonts, collisions and pagination checks are scoped historical reports, to be reproduced from archived exact final bytes.
- License status remains UNVERIFIED. No watermark, no key file, or validator returning true is not evidence of trial/commercial rights. Do not bypass or patch license logic, distribute vendor files, or use operationally without written applicable license. Verify third-party font and other dependencies' redistribution terms separately.

## 4. UI and data contract (observed report, not production implementation)

Host RTL; Designer/Viewer isolated LTR with `.sf-island` (unicode-bidi:isolate, content-box including descendants, Tahoma 13px, normal line-height); document itself RTL. Dictionary aliases and internal node caption «فیلدها», lazy expansion relabel using MutationObserver; internal APIs are version-fragile, prefer official localization/alias mechanisms when feasible. Reported Farsi locale via addLocalizationFile('/sf/locales/fa.xml', true) / setLocalizationFile, ?lang=en fallback. Zoom 100% default, 150% and fit; finite guard/clamp 10–200, getter does not mutate to NaN. Save/reopen MRT must preserve expressions, technical identifiers and relationships. For product use isolate old engine in dedicated sandbox/realm; CSS isolation alone does not isolate code or network.

Synthetic dataset only: dates explicitly preformatted Jalali, Persian digits and grouping, amount in words, immutable authoritative totals supplied from dataset; never use broken {Today} (observed 1899 output) or compute fiscal amounts inside templates. A4 180mm printable width, 15mm horizontal and 12mm vertical margins, table headers repeating, description CanGrow/WordWrap/RTL, money/count/date nowrap with sufficient widths; summary only on final page, signature boxes, page numbers. For real official documents use authorized sealed source, not live joins; print layout cannot alter financial truth. For general reports use independently scoped current authorized data. Preserve machine names and IDs, translate only aliases.

## 5. Exact reported PDF repair chain (all stages mandatory)

This is a reconstruction of the latest supplied handoff, not source code. Preserve actual implementation as-is before any refactor. The raw 2017 JS renderer is not reliable for Persian PDFs.

1. **Before every render/export:** register original binary TTF via `StiFontCollection.addOpentypeFont(font, family, bytes)`. Families `Vazirmatn` and `Vazirmatn Bold` are separate, not style=Bold on Regular. Keep source bytes. CSS font registration alone is insufficient. Missing binary registration produced one-value Widths ~1868, absent FontFile2 and ToUnicode, missing outlines.
2. **GSUB compatibility:** reported `neutralizeUnsupportedGsub()` excludes unsupported chaining-context lookup type 6 in ccmp/calt on the parsed font used by the engine's old opentype.js. Avoid measureString crash/zero-byte PDF; preserve supported init/medi/fina/rlig and original TTF bytes. This intentionally reduces shaping features and is not a general solution for every font. No vendor binary modification. `shape-fa.mjs` is reported not on the live import path; do not assume its use.
3. **Export:** `embeddedFonts=true; standardPdfFonts=false; useUnicode=false` for this exact build. useUnicode=true reportedly generates invalid five-hex codes under Identity-H. Rebuild/bind report with current dataset before export; detached designer reports previously lost rows. Browser and Node must use same template, source fonts, explicit options, and repair contract, not separate incompatible implementations.
4. **Mandatory post-processing `repairPdfBytes` in src/pdf-unicode.mjs:** replace damaged FontFile2 subset with complete TTF (old subsetter empties some Presentation Forms outlines); map AGL glyph names to actual font names, examples onepersian→uni06F1 and afii61664→uni0640; add ToUnicode/CMap (Adobe-Identity-UCS and NFKC presentation-form normalization reported). Verify glyph encoding, widths, font descriptors, streams, xref and text mapping against actual bytes. Do not merely replace font bytes if encoding/index mismatch; fail closed. Do not modify financial content.
5. **All PDF paths:** custom toolbar export and native Viewer/Designer Save→Adobe PDF must use repaired bytes. In 2017 engine `Object.saveAs` is reported actual global target, not System.StiObject. Missing hook produced raw ~93KB broken PDF. For POC preserve existing mechanism; for product never monkey-patch main CRM realm, scope inside isolated engine and prefer explicit API/interception. Ensure idempotent repair or exactly once and no raw fallback. Product server export must call the same repair boundary before returning bytes. Prevent any raw exportDocument(Pdf) download path, including native Print if it produces PDF; verify print separately. Do not treat a repaired custom-button download as proof of native Save.

Suggested product boundary: `exportPersianPdf(reportContext) -> Uint8Array` inside Stimulsoft adapter; register/load -> render with bounded authorized data -> export -> repair -> validate -> return, or typed error. If accepting bytes for internal repair, distinguish raw/repaired and validate; never expose arbitrary PDF repair as an unrestricted endpoint. Font replacement / new engine version requires full re-proof, not extrapolation.

## 6. Source preservation allowlist — exact source still pending

| POC relative path | Required custody / purpose |
|---|---|
| src/main.js | Boot, UI, export, actual native Save hook, Dictionary, zoom |
| src/report-fonts.mjs | TTF registration, GSUB trim, renames, source bytes |
| src/pdf-unicode.mjs | ToUnicode / FontFile2 repair |
| src/dataset.mjs, src/sf-data.mjs | Synthetic data and regData/relations |
| src/ui.css | UI isolation and readable labels |
| src/shape-fa.mjs | If exists, preserve as inactive investigation, document import status |
| public/template-preinvoice.mrt | Synthetic template and aliases (inspect for embedded vendor resources/secrets) |
| tools/build-template.cjs | Actual template generator |
| tools/check-glyph-ink.mjs, tools/repair-fonts.mjs | Outline audit and QA repair |
| start-preview.cmd, package.json, lockfile, Vite config, index.html | Actual launch/config/build dependency identity, inspect before copying |
| Additional first-party source/scripts | Review actual imports and execution paths; explicit allowlist, include only relevant own code |

Target: `experiments/reporting/stimulsoft-2017-poc/`, isolated from workspaces, production package graph and Docker release build. No executable release wiring. Record source SHA256 manifest, original local paths, actual dependency/engine/font version and hashes, license/provenance status and exact launch steps; include evidence summaries/hashes and only approved synthetic artifacts. Vendor binaries, locale files supplied by vendor, vendor resources, license keys, node_modules, caches, user localStorage/credentials, unrelated files and font binaries **not copied**. Fonts referenced via local provisioning until rights and source verified; no proprietary code fragments copied into own source without permission. No source placeholder or reconstructed pseudocode represented as actual tested implementation.

### Local executor preservation task (not new development)
TASK: REPORTING-SF2017-ARCHIVE-ONLY. Owner has authorized recording/preserving relevant first-party source; local access not available to architect. Cursor on Windows must verify current repo branch and preserve unrelated dirty files. Read-only inspect D:\_SF_PREVIEW_3001 and exact approved PDF; list all imports/paths. Copy only actual safe allowlisted files to target, preserving relative structure and license headers; sanitize synthetic template/fixtures, exclude restricted dependencies/secrets, document any omitted file and how to provision legally. Hash original/copy (matching unless explicit sanitization recorded), record final approved PDF SHA256/byte length and final 5/30/100 evidence if present. If final examples unavailable, mark NOT_AVAILABLE; don't regenerate or assert PASS merely to archive. Store final synthetic PDF in Git only if redistribution of all embedded assets has been verified and owner agrees; otherwise store redacted measurements, hash and local reference. Archive actual first-party source even if no license for vendor distribution, but do not run vendor binaries without verified permitted use. Use explicit git add paths, inspect staged diff and excluded asset/secret scan, commit/push existing branch, update this document/archive manifest and a secondary recovery note without displacing active Goal 040 state. Do not run builds, install packages, start/stop services, change product, or start RPT tasks. Report full commit SHA, file list, manifest/hash proof, omissions and blockers. STOP_FOR_ARCHITECT_ARCHIVE_REVIEW.

## 7. Future acceptance (not yet certified)

- Capture exact bytes downloaded using actual toolbar AND native Save; compare each against outline/structure/visual checks. 5, 30, 100 rows, all row identities and totals exact, no wrapping/collision/overflow, repeat headers, final summaries, page footer, dates and mixed Persian/English. Test long addresses, negative/zero/large amounts, different glyphs, ZWNJ, lam-alef and combining marks, Persian digits, and editable template paths. Use synthetic data only. Reject unrepresentable content with actionable error, never silently clip.
- pdffonts + PDF parser and check-glyph-ink: each font embedded, actual widths, ToUnicode, no blank required glyph outlines, inspect actual rendered pages in independent MuPDF/Poppler and Chromium/Adobe. Text extraction/copy/search and visual bidi/shaping are separate criteria. Reported visual-order extraction can reverse lam-alef or move diacritics; limitation open (no claim of logical extraction perfection). Full-font approx. 271KB versus raw ~93KB is diagnostic for the exact sample only; size alone never PASS. No full-page image workaround.
- Test server-side Node runtime matching product, dependency audit, resource limits, malformed MRT/PDF, tenant isolation, no direct SQL or arbitrary JS/HTTP/URL, permission-based dataset and field/row restrictions, safe external assets and print/download interception. Do not let user template access server environment, secrets, other tenants, arbitrary SQL/connector or mutable financial data.
- Existing official React-PDF historical output, hash/issued timestamp and money domain unchanged. New user-print template version, engine version, font/assets and data schema tied to issued document where applicable; decide official versus custom copy and retention explicitly.
- Licensing gate before product inclusion: proof of permitted use and deployment/distribution, security review of version and maintenance risk, compare supported release/alternative if 2017 fails. Product remains NOT_AUTHORIZED.

## 8. Resume order

1. Read this document and [separate reporting roadmap](REPORTING-12-TASK-ROADMAP.md).
2. Check archive manifest/commit; if not preserved, execute archive-only task before changing local POC.
3. Independently inspect source and owner-approved PDF, record scoped acceptance; no broad rerun while paused.
4. Owner explicitly chooses whether/when to resume reporting, then RPT01 only. The active CRM Goal 040 task/owner gate remains separate. No production, license approval, build, code change, deployment or new infrastructure in this documentation checkpoint.
