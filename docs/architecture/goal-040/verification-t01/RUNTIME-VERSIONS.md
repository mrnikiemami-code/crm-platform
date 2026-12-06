# T01 — Runtime versions (audit)

| Component | Identity |
|---|---|
| Branch | `feat/crm129-g040-fast-dev` |
| Audit baseline HEAD | `a89664faab5b252780ef7ed4824c01e703b1e656` |
| Server container | `twenty-server-1` |
| Worker container | `twenty-worker-1` |
| Image tag (both) | `twenty-dev/crm129:0d9a2a64a15362ac4976d5a2dbdb44bbcc322f33` |
| Image id (both) | `sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b` |
| Repo digest | `twenty-dev/crm129@sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b` |
| Host UI | Vite `http://glorious-aqua-whale.localhost:3001` |
| API | `http://localhost:3002` |
| Intranet `:6080` | Untouched |

## Changed-component checksums (SHA-256 of source files)

Recorded at harness run in `t01-results.json` → `runtime.checksums`:

- `packages/twenty-front/src/modules/front-components/utils/quotationRouteAllowList.ts`
- `packages/twenty-apps/internal/quotation/src/components/quotation-draft-form.tsx`

No Docker rebuild in T01; Nest already exposed `save-draft`.
