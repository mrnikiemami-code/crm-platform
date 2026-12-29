# R07 — standalone product: remove legacy legal navigation

2026-12-30 update — [R15](./HANDOFF-R15.md). The registration path no longer creates implicit agreements. The old create and preview paths reject new issuance. The history page keeps scoped access to existing files. [Database integration](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627245837) and [built Chromium registration](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627383735) passed. Retain previous records, source notices and independent review of distribution rights.

Status: SOURCE UPDATED / OPEN-VERIFY, not production acceptance.

Owner confirmed this is not an Enterprise edition, and requested removal of legacy legal navigation. The auth footer no longer presents upstream terms, privacy or DPA links or falsely asserts consent to another operator's agreement. The existing SSO bypass control, eligibility hooks, callback and compatible component prop are retained. The public website footer no longer advertises historical terms/privacy or a trust-center link. Copyright notices, LICENSE, existing DPA records, licensing/entitlement logic, auth and database contracts were not changed.

Source commits: 58c101440877546a81cdbf907c3c1b7d015ff5c8 and 66ee247b61902fcb6f2b1d9463e5784b48e83f21. Remote source read-back verified both edits, old link absence in these two components, SSO bypass callback, and unchanged root LICENSE blob.

Original follow-up at that revision: audit direct historical website routes and any other links/callers before removing routes or historical agreement resources; review operator-specific consent/privacy needs before production deployment; keep required AGPL/MIT notices, corresponding-source access and existing signed agreements. Non-Enterprise distribution must exclude any remaining commercially licensed code or use separately authorized implementations, not just hide the Enterprise menu or remove license headers. Full build, focused React/Next tests and Lingui extraction are not executed here. Cloud branch untouched.
