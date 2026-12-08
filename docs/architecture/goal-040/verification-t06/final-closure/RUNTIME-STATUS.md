# Runtime identity

| Item | Value |
| --- | --- |
| Docs/gate HEAD | `65a1e13eae1456956dcf5cc32437c8247cb4fbce` |
| Product source tip | `f3ea669f64c0524d4a02b819b170a0e873be64d5` |
| Running image | `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c` |
| Image revision label | `1c6346fb7343d8ad154f70406e80f6c91628e97c` |
| Match product tip? | **NO** |
| API :3002 | healthy |
| Vite :3001 | 200 |
| Stimulsoft 127.0.0.2:3001 | 200 (untouched) |

## Probe

`runtime-identity-probe.json`: signed-in calls to `catalog-picker-page`, `catalog-picker-lists`, `catalog-picker-transition-preview` all return `INVALID_INPUT` on the running T05-era binary (actions not present).

## Refresh decision

Gate forbids full Docker rebuild and forbids inventing a new runtime. Existing container has no source mount (`node dist/main` from baked image). Server typecheck FAIL blocks a clean coordinated refresh claim. Therefore:

**BLOCKED_RUNTIME** — did not rebuild Docker image; did not recreate server/worker; did not claim old binary as T06.

Preview URL kept available for owner review on current stack: http://glorious-aqua-whale.localhost:3001
