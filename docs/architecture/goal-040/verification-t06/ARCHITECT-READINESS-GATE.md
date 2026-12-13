# T06 readiness gate — no blind acceptance rerun

This is a preflight, not a claim of runtime acceptance. Use the existing worktree and installed tools. Do not run the old architect-repair harness again: it contains weak import assertions and incomplete fixture ownership. The new preflight validates the actual production PDF renderer, source typechecks, focused regressions, current signed session, existing infrastructure, default list/unit/connection and at least four free mock SKU identities. It does not create or modify business fixtures. The preview endpoint can maintain its existing cache.

Run from repo root after FF:
`node docs/architecture/goal-040/verification-t06/closure-tools/readiness.cjs`

Do not install dependencies, change source/config, reset DB, change ports or run acceptance when any prerequisite fails. Save exact log and exit status. No skip, force click, fake success, or use of original catalog items. A preflight PASS does not itself prove the post-refresh runtime or complete the remaining acceptance harness; a complete owned-fixture import runner and original acceptance matrix still need verified execution. In particular one historical seal returned UNEXPECTED even before the latest PDF change; do not exclude it silently. Preserve all previous failures.

Architect could run isolated Chromium ARIA reproduction and dictionary/parser-level checks, but direct local bridge is unavailable and package downloads are unavailable in architect sandbox. No claims of real renderer / runtime success until evidence.
