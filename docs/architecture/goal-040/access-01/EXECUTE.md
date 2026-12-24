# ACCESS-01 — Execution Instructions

Execute the approved seven-phase plan in `PLAN.md`. Do not re-plan and do not re-open confirmed architecture.

- First read `docs/architecture/goal-040/access-01/PLAN.md` and `docs/architecture/goal-040/access-01/CORRECTION-PROGRESS.md`.
- Start from the first incomplete phase in `CORRECTION-PROGRESS.md`.
- Execute the approved plan, not a new planning pass.
- Use the updated Graphify graph to understand dependencies.
- Real source code is the final authority for correctness.
- Implement all related changes of a phase together.
- Run the phase's targeted end-of-phase verification once after completing it.
- Update `CORRECTION-PROGRESS.md` after each completed phase.
- Proceed to the next phase without stopping for intermediate approval.
- When a test fails, fix the cause and re-run that specific related test.
- If a session stops, recover from the actual Git state and `CORRECTION-PROGRESS.md`.
- Official reports and evidence E01–E04 are produced only in phase 7.
- Stop only for a real blocker, an architecture change requiring approval, or final delivery.
- No artificial time limit for development.
- No development outside ACCESS-01.
