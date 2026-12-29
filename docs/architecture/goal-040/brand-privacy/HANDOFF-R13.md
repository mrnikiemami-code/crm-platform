# R13 — visual identity and distributable assets

2026-12-30 update — [Authenticated Chromium](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627383735) and [frontend and website artifacts](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52629134073) passed. [R15](./HANDOFF-R15.md) describes native acceptance on the merged build.
Date: 2026-12-29. Architect branch only: `audit/issue-6-record-access-7fb3f3b98e3`.

**Status: VERIFIED build, artwork, browser asset/cache, SDK and email checks. Authenticated UI smoke running; physical OS installation and the final merged deployment are not yet certified.** No production deployment or cloud-branch change was made.

## Changes
- [9d27c926](https://github.com/mrnikiemami-code/crm-platform/commit/9d27c92604cdc3db57ae1174c70a9166267baa5c): generated website favicon (9 icon sizes), 1200×630 local OG, self-contained CRM C-shaped GLB, and neutral halftone reflection JPEG + identical embedded data. Both hero and footer reference `/models/crm-mark.glb`; halftone studio and app preview use the current `/crm.svg`. Seven retired public asset paths removed; 37 historical README images moved byte-for-byte outside Next public to `archive/upstream-readme/`. Third-party logos, historical release content, license notices and upstream attribution remain. Existing animation controls and public route `/why-twenty` remain. Valid owner origin required for OG absolute URL; no fallback.
- [9eb8dba1](https://github.com/mrnikiemami-code/crm-platform/commit/9eb8dba10c59839b9b12e681198c2bf756655a1e): source checks and actual Chromium/Next production browser artifact test. Synthetic old **one-pixel** cache entry proves the legacy unversioned HTTP key is cached while the versioned new install icon is decoded; no old proprietary image reproduced for the test.
- [ac2a93dd](https://github.com/mrnikiemami-code/crm-platform/commit/ac2a93dd7aafa8304ca21acb30905b3c1f1a3f55) and [ba48fcde](https://github.com/mrnikiemami-code/crm-platform/commit/ba48fcdeda6a00779ef9c1e70be301411f9eace6): SDK generated Marketplace cover replaces its old mark with the approved C and teal tile; caller-provided logo, 1388×858 dimensions, manifest asset path, package identity/custom gallery, no-logo/remote-logo behavior preserved. The old source-only SDK mark export is an alias. Separate lockfile-matched Sharp fixture covers real generation and real manifest pipeline, no publish.
- [b2c2e928](https://github.com/mrnikiemami-code/crm-platform/commit/b2c2e928c0e3ff41237ded71d90daa1376e5cbec): dedicated browser UAT using real built app, isolated Postgres/Redis, newly generated test-only account, onboarding and workspace sidebar. See the execution history below.
- [R13-R14-DISPOSITION.tsv](./R13-R14-DISPOSITION.tsv) records every historical V01/T01/N03 action and path with exact tracked SHA or absence and rationale (322 rows across both inventories; duplicated paths intentional). No blanket exemption for directories in the product.

## Verified evidence
| Check | Result and evidence |
|---|---|
| Front/UI inventory | Local 21,957 examined, 0 findings; 112 PNGs exact rerender from crm.svg on Chromium (64 distinct layouts). |
| Source visual/SEO tests | 10 asset/source tests + 12 SEO tests, all pass. Three stale SEO assertions updated only to match R07's already-archived legal routes and actual next.config.mjs. |
| Actual front build + Chromium | [52459011245](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52459011245), job 162283089803 PASS: 23,538 files examined after build, 0 findings; 112 PNGs byte-identical; fresh manifest/icon decode and real HTTP cache isolation in light/dark. Shell check deliberately suppresses JS via local-only CSP; not an authenticated UI test. |
| Actual Next build + Chromium/WebGL | Same run, job 162283089518 PASS: logo decoded, exact new public assets, retired paths return 404, OG metadata, hero and footer canvases and actual GLB request. Light/dark screenshots downloaded and visually inspected. [Permanent montage](./evidence/r13-website-ci-52459011245.jpg); original artifact 18118508336. Site section intentionally has dark stage in both media preferences; footer card partly covers decorative model by design. |
| SDK cover | [52460252757](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52460252757) PASS 2 actual Sharp/manifest tests; first Vitest invocation unavailable in cached runner, replaced with isolated pinned actual-source fixture. Color sample tolerance 3 accounts for raster shadow/color rounding, not different artwork. |
| Transactional email | [52459572865](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52459572865), server job 162284926138 PASS 12 HTML/plain renders (6 templates × EN/FA). |
| Marketplace regression after R14 | [52459572782](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52459572782) PASS 6 suites, 45 tests, 3 snapshots; actual seeded DB installation/update/function/uninstall. |
| Real authenticated visual flow | [52464551997](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52464551997) — in progress after the workspace logo fix. |

## Authenticated visual smoke execution history
- [52460916304](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52460916304): front/server builds passed; disposable DB reset failed configuration validation on blank registry URLs.
- [49147288](https://github.com/mrnikiemami-code/crm-platform/commit/491472889cc8eb4bf2444f4b5c94acd8e5b8bd12) uses valid isolated loopback registry/CDN URLs; [52461793305](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52461793305) passed actual builds, DB seed and server health, but Playwright browser installation does not support Ubuntu 26.04. R08 fixtures and website build also passed on this commit.
- [f4fc1dfe](https://github.com/mrnikiemami-code/crm-platform/commit/f4fc1dfe6479612eb6e0464819241553a6ef0af4) uses the preinstalled system Chrome (already proven in the R13 built visual gate). No app code, production configuration or authentication policy was modified by these two CI repairs.
- [52462873510](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52462873510): real sign-up, workspace creation, activation, onboarding and landing in Companies succeeded. Welcome light/dark and onboarding screenshots (artifact 18120303084) were downloaded and inspected. Sidebar brand check found a real bug: the public default was being resolved as a user file (/files/crm.svg); screenshot proves a letter avatar fallback.
- [58e3afd5](https://github.com/mrnikiemami-code/crm-platform/commit/58e3afd54492238e9f51301826cd7690f77cf2b4) separates bundled public artwork from stored image resolution. All workspace logo consumers use the same helper (sidebar, workspace selector, auth, billing, admin and favicon). Null/empty -> actual frontend origin /crm.svg; stored relative/absolute/signed/data images and vendor block follow the unchanged file resolver. Actual-source compatibility fixture (5 tests) passed locally and in CI; source visual checks (4) passed locally. The end-to-end check now also rejects any /files/crm.svg request. Re-run: [52464551997](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52464551997).

Original CI screenshot SHA-256:
```
7f503ee03ec71e73ee6b7f55b8be6ef1637fe3905b63919b88c7f448e38d83fd  website-dark-footer.png
01f8911585573e0db22754f7c4d2db13b205e32cd3b726cf855d762910a6c63d  website-dark-hero.png
8c9092f6984b0eb71e33eb40405e360c6b573a0d2bde3d5c688d1dc67f3bf92f  website-light-footer.png
0a56f691ad8300a25daca53c29aa8f0fbb53533790e269137c0e6516e28ddb79  website-light-hero.png
```

## Distribution and native acceptance boundaries
Core Dockerfile copies front build/server dist, not the standalone Electron Companion, upstream Docs or agent plugin source. Original third-party Discord/Fireflies images remain genuine integrations. The upstream agent plugin preserves the author's identity and its independent release gate; the desktop package is a separate native app, retaining existing bundle identity and permissions. No release of either was authorized. If independently distributed as CRM, a separate approved owner identity/manifest and native package upgrade review are required; do not silently rename appBundleId/userData or sign using a different identity.

Browser cache test verifies actual versioned icon delivery in a clean and a stale browser cache, **not** installation/upgrade inside iOS/Android/Windows launchers. Physical/OS PWA upgrade and final merged cloud install smoke are R15/G99/F00 release gates. Preserve customer-provided workspace logos and signed URLs; do not replace stored customer data. No changes to MCP, permissions, licensing, migration, or production config.

## Resume
Run the branch-scoped CI gates `crm-r13-visuals.yml`, `crm-r13-sdk-cover.yml`, `crm-r13-auth-visuals.yml`; rebuild from the merged candidate at R15. Verify final deployment in approved staging with actual native fresh/upgrade install, authentication, onboarding, sidebar and light/dark. No claim of physical-device acceptance from synthetic browser artifact tests.
