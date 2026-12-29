# R10 — Product UI and transactional email copy

Status: **SOURCE UPDATED / OPEN-VERIFY**. No deployment, delivery of email, or owner UAT was performed.

- Rechecked the U01/U02/U03 and E01 paths identified in actions.json: UI labels and examples, billing errors, app claim descriptions and the five transactional email subject paths are already neutral. All 56 non-catalog email source files and a targeted 456 frontend source paths were inspected.
- Invitation and approved-domain email preview fixtures no longer request a remote placeholder image. The actual workspace-logo resolution, fallback behavior, recipient, invitation link, token, template and transport contracts are unchanged.
- The DPA creation screen now describes the provider signature specified in the agreement instead of hard-coding the upstream trade name. Existing signed documents, provider, signatures, DPA acceptance and download remain intact.
- The original license/copyright notices, genuine signed legal parties and historic legal documents cannot be renamed to a fictitious owner. R07 still requires approved operator-specific legal documents and destination configuration. No change to license enforcement, billing, permissions, auth, database or contract identifiers.
- Full React/Lingui build and real HTML/plain render with in-memory transport are still required under R10/R12. No screenshot or delivery proof is claimed.

Next: exercise the existing UI routes with synthetic authorized and unauthorized accounts in FA/EN; render all five email types with an in-memory transport; compare recipients/token URLs and logo requests; execute R12 catalog extraction/compilation. Keep this separate from Cloud and DEV.
