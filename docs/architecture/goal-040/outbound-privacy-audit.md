# CRM outbound privacy review

Status is partial. No deployment, database operation or change to the development branch was performed.

## Scope and evidence

The starting Git tree at `f3fe466ae1bcb8d8ba76d6aecc9dd66dc04270e4` exposed 36,947 unique file paths. The upstream brand occurred in 34,494 paths, including 278 basenames. The alternate spelling had no path matches. This is a path inventory only.

The targeted content scan used the candidate source for this commit, excluding this note. It covered 434 files including the scanner. There were 213 body matches and eight files with domain indicators. The network scan correctly returned 1. The eight files comprised the license, a processor description in configuration, the shared outbound policy, three tests and two login legal link sources (FooterNote and getTwentyWebsiteUrl). The latter remain external user navigations. Obtain approved local terms, privacy and processing documents before changing the agreements presented at sign-in.

## Controls changed

- Signup publication no longer invokes a transport. The subscription API base is empty even with environment or database overrides. The six remote operations return false or null offline. Local verification and entitlement decisions have not been replaced. Online refresh, release, seat reporting, subscription status, checkout and portal use are unavailable. Existing time-limited grants may expire.
- A shared domain filter checks managed HTTP clients, redirect callbacks, protected agents and image resolution. The icon URL builders return undefined. Existing interface names remain for callers. The server version check no longer polls a remote registry.
- Installed app metadata, sign-in fallback, workspace defaults, email branding and 35 mail catalogs use local identity. External image fallback and contact-domain lookups are disabled in the reviewed helpers.

## Verification and remaining gates

Node 24 isolated checks exercised the configuration getter, six method bodies with simulated dependencies, request and redirect hooks with a simulated adapter, and the image helpers. All six subscription methods returned their offline result with zero calls to the fetch spy. This is not a packet capture. Catalog JSON and the local app manifest were parsed. Scanner controls returned 0 for clean network input, 1 for a known domain and 2 for unavailable input.

Run `node scripts/audit-outbound-brand.cjs --network` from a full checkout. Use `--strict` to flag all path and content matches and `--summary` to suppress per-file locations. Scan built assets separately with `find dist -type f -print0 | node scripts/audit-outbound-brand.cjs --stdin --network`. The scanner covers literal indicators and some escaped separators. It cannot identify visual trademarks, compressed resources, generated destinations, database values or previous releases.

Before release, verify direct fetch, custom clients, browser requests, worker jobs, webhooks, app extensions and redirects using the actual isolated runtime. Validate denied egress at the deployment boundary with an explicit list of permitted services. Review existing stored URLs, cached browser assets, app icons and email rendering. Full type checking, Jest and integration tests were not available in this workspace. Renaming package identities requires coordinated changes to workspace resolution, imports, lockfiles, build scripts and consumers. Retain license and attribution files.
