# ACCESS-01 — Execution Instructions

Current assignment: Phase 4 only. Phase 3 is accepted with deferred historical migration gates; do not repeat accepted tests. Read PLAN.md §10 including the latest binding owner direction, CORRECTION-PROGRESS.md and ACCEPTANCE.md. Historical §9 is evidence, not an execution instruction.

- Execute P4.01–P4.10 in the existing branch/worktree; no new planning round, branch, worktree, port, database or intermediate build.
- Native Twenty first: reuse existing mechanisms, then compatible upstream fixes, then minimal proven corrections. No new security revision column, cache subsystem, ORM redesign or framework without explicit approval.
- Use targeted source inspection and existing Graphify queries only when useful; no full graph rebuild or repeated reads.
- Continue independent work if a concrete security boundary needs architect decision. Do not weaken acceptance or silently bypass native checks.
- Preserve DEV and existing isolated test databases, Redis and backups. Use focused affected verification, no repeated accepted tests or browser tests.
- Record actual results in existing progress and acceptance files at phase close; formal E01–E04 remain Phase 7.
- Commit and push only relevant changes. Recover from actual Git state after interruption.
- Stop at ACCESS_01_PHASE_4_READY_FOR_ARCHITECT_REVIEW only after actual acceptance; otherwise report exact blocker. Do not start Phase 5 or ACCESS-02.
- Historical native upgrade and advanced resume remain mandatory ACCESS-04 production gates, not PASS.
