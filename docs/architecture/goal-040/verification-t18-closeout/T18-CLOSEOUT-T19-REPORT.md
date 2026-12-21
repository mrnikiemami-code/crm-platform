# T18 closeout and T19 real Asan read-only acceptance

**Status: `BLOCKED_T19_EXTERNAL`.** The T18 closeout items are complete. No real Asan request was made because the prerequisites for T19 are not met. R06/G0 is not accepted, and there is no approved destination, binding, credential or accountant approval. T20 is not started.

- **Branch:** `feat/crm129-g040-fast-dev`.
- **Baseline:** `3edd6d35b0bd631dc130a1fbc02ccbdaf7f3b34c`.
- **Dev:** `http://localhost:3001` (API `:3002`), with the existing database. No new branch, worktree, database, subdomain or Docker image.
- **Installed:** Quotation `0.1.139`, unchanged; the app was not reinstalled.

## T18 closeout

| Item | Result | Evidence |
|---|---|---|
| P07 legacy credential | Rotated for pilot.a and pilot.b only (owner decision). Exposed and previous passwords rejected; all refresh tokens and sessions revoked; reset link single-use; new passwords work. Pre-rotation access tokens rejected (`UNAUTHENTICATED`) after their 30-minute expiry. | `p07-rotation.json`, `p07-rotation-run1.json`, `p07-access-expiry.json` |
| P09 / T07 tier mapping | 7/7 PASS after one demonstrated defect was fixed (see below) | `p09-tier-mapping-before-fix.json`, `p09-tier-mapping.json` |
| A18 2,500-row grid | 7/7 PASS in the :3001 browser. The server-wide status filter is **DEFERRED to R07** by owner decision; it is not run and not PASS. | `a18-catalog-scale.json`, `a18-*.png` |
| A20 final provider acceptance | **DEFERRED to R07** by owner decision; not waived, not PASS | — |
| Enterprise record-level rules | Still `BLOCKED_BY_ENTERPRISE_LICENSE`; mandatory production acceptance requirement if Enterprise record-level rules are used | `../verification-sync-history/SYNC-HISTORY-REPORT.md` |
| R02 / R05 / R06 | Owner review open; checklist below | — |

### P07 — credential rotation

The owner authorized rotating pilot.a and pilot.b, revoking their sessions, and keeping the new passwords only in a local file outside Git. The owner's own account and other users were not touched.

- **How it was rotated:** the standard reset flow, `emailPasswordResetLink` then `updatePasswordViaResetToken`, which hashes the new password and revokes every refresh token and session of that user. The reset link came from the Dev worker's logger mail driver and was used once.
- **Credential storage:** new passwords were generated locally and written only to `%USERPROFILE%\.crm129\pilot-credentials.env`. They are not in Git, logs or reports.
- **First run:** the exposed password was rejected and active sessions dropped to 0. However, a refresh token presented within Twenty's built-in 1-minute reuse grace window was still honoured.
- **Second run (`p07-rotation.json`):**
  - the exposed and the previous password are both rejected;
  - the pre-rotation refresh token is rejected after the grace window;
  - reusing the reset link is rejected;
  - 0 active refresh tokens and 0 sessions remain for both users;
  - new logins work; Dev health is 200; 0 other users touched.
- **Access tokens:** access JWTs are stateless and are not checked against session revocation, so a pre-rotation access token stays valid until its 30-minute expiry. That is engine behaviour and was not changed. After expiry (2026-12-21T23:20:48Z), both pre-rotation access tokens are rejected with `UNAUTHENTICATED`, and the temporary token file was deleted (`p07-access-expiry.json`).
- **Scripts:** `crm129-mint-user-token.cjs` no longer carries a default password; it reads `CRM129_PILOT_B_PASSWORD`. The rotation is reproducible with `scripts/rotate-pilot-credentials.cjs`.
- **Older untracked files:** some local `probe-*`/`tmp-*` files still contain the old shared password. They are not committed, and that password no longer works.

### P09 — focused T07 check on the current runtime

The harness is `scripts/verify-p09-tier-mapping.cjs`. It uses an isolated Mock connection, two IRR price lists with a draft version and one seeded vendor item, and removes all of them afterwards (0 leftovers).

- **Two documented tiers:** SellPrice → BASE and SalesPrice#1 → stable PriceList ID.
  - Preview, save and reload return the same entries.
  - The revision changes on save, and `mappedOnly` returns exactly the mapped list.
  - The stored document in `financialSettings.priceTierMappings` matches.
- **Zero, missing, unmapped and unknown:**
  - Explicit `0` gives `sourceIsExplicitZero=true`.
  - `null` or `""` gives `MISSING_SOURCE`.
  - An observed but unmapped SalesPrice#2 is listed in `unmappedObserved` as `review-required`.
  - An undocumented source kind gives `REVIEW_REQUIRED`.
  - A missing sample gives `SAMPLE_REQUIRED`; a USD sample gives `PRICE_COMMERCIAL_CURRENCY_MISMATCH`.
- **Refusals:**

  | Case | Refusal |
  |---|---|
  | Stale mapping revision | `PRICE_TIER_MAPPING_CHANGED` |
  | Stale adapter version or dataset | `ACCOUNTING_CONNECTION_CHANGED` |
  | Stale binding inside the document, on save or preview | `PRICE_TIER_MAPPING_STALE` |
  | Two BASE destinations, or one list used twice | `PRICE_TIER_DESTINATION_CONFLICT` |
  | Duplicate source | `PRICE_TIER_BINDING_DUPLICATE` |
  | List without an ID | `PRICE_LIST_ID_REQUIRED` |
  | Unknown list | `PRICE_LIST_UNAVAILABLE` |
  | Position 11 | `PRICE_TIER_POSITION_INVALID` |
  | Missing revision | `INVALID_INPUT` |
  | Connection from another workspace | `CONNECTION_INACTIVE` |
  | Limited role: save | `FORBIDDEN` |
  | Limited role: get and preview | `PERMISSION_DENIED` |

  No refused save changed the stored revision.
- **Draft-version transfer:**
  - The price-transfer preview targeting the selected draft version succeeds, with `wrotePrices=false` and `wroteCatalog=false`.
  - Without a target it is refused with `PRICE_VERSION_TARGET_REQUIRED`.
  - A stale mapping revision gives `PRICE_TIER_MAPPING_CHANGED`.
  - A version belonging to another list gives `PRICE_TIER_DESTINATION_CHANGED`.
  - The limited role gets `FORBIDDEN`.
- **Digests:** price, price list, price-list version, catalog, item link, quotation, quotation line, revision, sync-ledger, other-connection and Mock-state digests are identical before and after preview and save. The owner's default connection is untouched.

**Demonstrated defect, now fixed.** Asan responses are canonicalized upstream: `SalesPrice10` accepts only `^(0|[1-9]\d*)$`, and `SellPrice`/`SalesPrice` arrive as numbers. The server preview, however, accepts a caller-supplied `sampleItem` that is not canonicalized. The first run (`p09-tier-mapping-before-fix.json`) showed two problems:

- `"0.00"`, `"0.0"`, `"00"`, `"000.000"`, `"+0"` and `"-0"` were previewed as non-zero amounts with validation `OK`;
- `"abc"`, `"1,250"`, `"0x0"`, `"1e3"` and `"NaN"` were accepted as proposed amounts.

The server util `price-tier-mapping.util.ts` now:

- treats every decimal spelling of zero as an explicit zero;
- refuses malformed sample amounts with `SAMPLE_AMOUNT_INVALID` before anything is read.

The app-side copy of `readAmount` only receives canonical adapter values, so it was not changed. After the fix, 11 zero representations, 2 missing, 3 non-zero and 5 malformed inputs all behave as expected.

### A18 — 2,500-row catalog grid

The harness is `scripts/verify-a18-catalog-scale.cjs`, run in the real :3001 browser with the Edge channel. The fixture is an isolated Mock connection with 2,500 vendor rows. 1,000 CRM catalog rows have matching SKUs and give `LINK_SUGGESTED`; one duplicated SKU gives `LINK_AMBIGUOUS`; 1,499 rows are `CREATE`. The grid runs on the owner's default connection, and its requests are redirected to the fixture, as in T17. All fixture rows were removed and owner digests are unchanged.

1. **Server snapshot:** an independent read of 25 pages of 100 rows gives 2,500 rows and `totalKnown=2500`, with decisions as seeded. A code search returns exactly 1.
2. **Total:** the pager shows «نمایش ۱ تا ۲۵ از ۲٬۵۰۰ رکورد», the section badge shows ۲٬۵۰۰, and the first 25 rows are in order.
3. **Numbered pages:**
   - next page: rows 26–50;
   - last page: rows 2,476–2,500;
   - go to page 41: rows 1,001–1,025;
   - page size 100: returns to rows 1–100, and its last page shows rows 2,401–2,500;
   - page size back to 25.
4. **Search:**
   - one code: «۱ تا ۱ از ۱»;
   - name prefix `… کالا 24`: 100 results, rows 2400–2424 on page 1;
   - clearing the search: the total is back to 2,500.
5. **Page select-all is page-local:** 25 eligible rows on the page are checked, the counter shows 25, and unchecking clears them.
6. **Transfer-all review:**
   - with an active one-row search, the dialog counts the full eligible set: «۱٬۰۰۰ کالا برای دریافت» and «۱٬۵۰۰ کالا نیازمند بررسی است»;
   - it states that it covers all items, not only the search result;
   - Cancel writes nothing: link and operation counts are unchanged.
7. **Bounded network and memory:**
   - 39 grid requests for the whole walk; largest response 65,551 bytes; 1.69 MB in total;
   - JS heap 235 MB; 1,369 DOM nodes;
   - no response carries the whole snapshot.

The sync-history 2,500-row ledger evidence covers server-side filters and counts for a different table. It is not reused for A18.

## T19 — prerequisites and result

Before any request, every prerequisite was audited. No Asan host, IPv4 address, tunnel or credential was contacted.

| Prerequisite | State |
|---|---|
| R06 / G0 owner acceptance | **Not accepted** (roadmap R06 PENDING; architect closeout: R06/G0 NOT_ACCEPTED) |
| Separate owner authorization for T19 | Not on record in the repository |
| Approved destination (base URL, public IPv4, TLS pin) | None. `ASAN_APPROVED_READ_BASE_URL`/`_IPV4` are empty (0-byte plaintext). |
| Read binding (connection, dataset, generation, remote user) | None. `ASAN_APPROVED_READ_CONNECTION_ID`/`_DATASET_ID`/`_GENERATION`/`_REMOTE_USER_ID` are empty. |
| Approval switches | `ASAN_APPROVED_READ_ENABLED` and `ASAN_TRANSPORT_APPROVED` are empty (OFF) |
| Tunnel / transport | `ASAN_TUNNEL_TOKEN` is empty |
| Real Asan credential | Not present. The previously exposed Asan-side credential's rotation is `BLOCKED_EXTERNAL`; per policy it must not be used. |
| Accountant approval | No evidence |
| Security prerequisites | Kill switch OFF and workspace-scoped; TLS pin/SNI/no-redirect/byte-ceiling seam verified in T16; P07 Dev credential rotated (this report) |

**Independent fail-closed check** (`scripts/verify-t19-asan-gate.cjs`, `t19-asan-gate.json`):

- All six Asan connections in the workspace were tested, 12 item and customer reads in total.
- Every read was refused with `ASAN_CONTRACT_RECHECK_REQUIRED`, which is raised while the adapter is being constructed, before any transport exists. Behind that gate, the T16 approval gate (`ASAN_READ_APPROVAL_REQUIRED`/`ASAN_TRANSPORT_UNAVAILABLE`, zero sockets) still applies.
- No read returned rows, so no Mock data was presented as Asan data, and the item link, party link, sync-ledger and catalog counts are unchanged.
- The Mock outbound flags `ACCOUNTING_OUTBOUND_ENABLED` and `ACCOUNTING_DOCUMENT_EXPORT_ENABLED` are pre-existing Mock settings and were not touched. Every real-transport flag is OFF.

### Asan vs CRM comparison

**NOT_RUN_EXTERNAL.** No real Asan data was read, so none of the following has been compared:

- connection and dataset identity;
- API version and documented routes;
- products and services;
- customers;
- units and conversion ratios;
- product groups and price tiers;
- warehouses and stock;
- customer pricing groups;
- sales representatives and visitor codes;
- Rial/Toman precision;
- financial reports.

No sample or discrepancy is claimed. These remain open after T19 is unblocked:

- the meaning of each source tier;
- the real rounding header semantics;
- the currency and money unit, currently `UNCONFIRMED` on all Asan fixtures;
- actual readback.

**To unblock T19, the owner must:**

1. accept R06/G0;
2. give separate T19 authorization;
3. provide the approved destination: base URL, public IPv4 and TLS pin;
4. provide a newly issued, read-only Asan credential outside Git, set through the existing approved variables and never in chat;
5. supply the dataset/remote-user binding;
6. record the accountant's approval.

T19 then runs read-only against that exact binding.

## Build, install, architecture and security

- **Source change:**
  - `price-tier-mapping.util.ts`: zero recognition, and the new `hasInvalidTierSampleAmount`;
  - `accounting-connection-authority.service.ts`: refuses malformed preview samples;
  - unit tests in `price-tier-mapping.util.spec.ts`.
- **Checks:**
  - `npx tsgo -p tsconfig.json --noEmit` in twenty-server: exit 0;
  - targeted Jest (util + authority spec): 36/36;
  - oxlint with the package config: 0 warnings, 0 errors on the three changed files.
- **One server Fast Build:**
  - `nx build twenty-server`;
  - `dist` copied into `twenty-server-1` and `twenty-worker-1`, both restarted;
  - health 200, :3001 200.
  - SHA-256 is identical on host, server and worker:
    - `price-tier-mapping.util.js`: `2f4fd388…88646d0`;
    - `accounting-connection-authority.service.js`: `4a2cc253…28d6062`.
- **App and data:**
  - the Quotation app is unchanged, still `0.1.139`, not reinstalled;
  - no metadata, workspace or app variable, role or permission was changed.
- **Preserved:**
  - authorization (settings role for save; limited role refused);
  - workspace isolation (a connection from another workspace is refused);
  - connection and dataset binding (stale stamps refused);
  - outbound guards (real Asan transport OFF);
  - the owner's default connection and records (digests unchanged).
- **No secrets** in Git, logs or reports. Neither new pilot password appears in any tracked or changed file.

## Owner checklist (فارسی)

**R02 — قیمت‌گذاری و T07**

1. «کالا و خدمات» ← فهرست قیمت: ایجاد فهرست، عضویت کالا، جست‌وجو و تغییر فهرست؛ نبودِ قیمت باید «نامشخص/بدون قیمت» نمایش داده شود، نه صفر.
2. «حسابداری ← تنظیمات حسابداری ← کالاها ← تنظیمات تطبیق قیمت‌ها»: یک سطح به «قیمت پایه» و یک سطح به یک فهرست قیمت؛ پیش‌نمایش، ذخیره و بارگذاری مجدد. صفرِ صریح «صفر» است و مقدار خالی «نامشخص».
3. پیش‌فاکتور نمونه با مالیات `TAX_1000` (۶٪ مالیات + ۴٪ عوارض): ردیف ۱ = **۷٬۸۰۰٬۰۰۰ ریال با ۵٪ تخفیف**، ردیف ۲ = **۶۲۰٬۰۰۰ ریال با ۱۰٪ تخفیف**؛ خالص ۷٬۹۶۸٬۰۰۰، مالیات و عوارض ۷۹۶٬۸۰۰، جمع قبل از رند **۸٬۷۶۴٬۸۰۰ ریال**؛ با رند هزار ریالی ۸٬۷۶۴٬۰۰۰.

**R05 — ارسال و مغایرت**

4. صدور پیش‌فاکتور ← پیش‌نمایش ارسال ← ثبت در Mock ← شماره سند و تاریخچه؛ ارسال دوباره رد شود؛ سند رندشده (۸٬۷۶۴٬۰۰۰) برای انتقال رد شود و نسخهٔ «بدون رند کردن (تا ریال)» ارسال شود.
5. «سوابق تبادل اطلاعات حسابداری»: وضعیت‌ها (ثبت قطعی / نامشخص / نیازمند بررسی) و نبودِ تکرار خودکار.

**R06 — پذیرش داخلی (G0)**

6. شواهد این گزارش: P07 (تغییر گذرواژه pilot.a/pilot.b و ابطال نشست‌ها)، P09 (۷/۷)، A18 (۷/۷)، و یک Fast Build سرور.
7. موارد باز و غیرقابل‌پذیرش به‌عنوان PASS: فیلتر وضعیت سراسری سمت سرور (A18) و پذیرش نهایی تأمین‌کننده (A20) به R07 موکول شده‌اند؛ قوانین سطح رکورد Enterprise بدون مجوز قابل آزمون نیست و در صورت استفاده، شرط اجباری پذیرش production است.
8. پذیرش R06 به‌تنهایی اجازهٔ اتصال واقعی نیست؛ برای T19 مجوز جداگانه، مقصد تأییدشده، اعتبارنامهٔ جدید فقط‌خواندنی آسان و تأیید مسئول حسابداری لازم است.
