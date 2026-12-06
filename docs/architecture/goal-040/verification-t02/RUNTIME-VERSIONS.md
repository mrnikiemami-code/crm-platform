# T02 — Runtime versions

| Component | Identity |
|---|---|
| Branch | `feat/crm129-g040-fast-dev` |
| Baseline HEAD (task start) | `84ce626a634435581feacc1c3babc25986e5a2d8` |
| Tip HEAD (this delivery) | `6f571dac6905b3984644b435761797849ee4c1a6` |
| Server/Worker image tag | `twenty-dev/crm129:0d9a2a64a15362ac4976d5a2dbdb44bbcc322f33` |
| Server image id | `sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b` |
| Worker image id | `sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b` |
| Host | Vite `http://glorious-aqua-whale.localhost:3001` |
| API | `http://localhost:3002` |
| Schema | `workspace_aemygqnvl0yhlv0fg3qwjt525` |
| Migration | none |
| Docker rebuild | none |

## Runtime note

Issuance authority exercised against the **existing** Dev Nest image
(seal + GraphQL write guards already present). Source-only addition:
pre-insert `readSealedQuotation` readback in `quotation-revision.service.ts`
— not yet in the running image; required at next coherent Server/Worker
refresh (T18). Runtime proofs do not depend on that assert.

## Environment recovery

`:3001` was briefly occupied by unrelated `D:\_SF_PREVIEW_3001` Vite.
Process stopped; Fast Dev `twenty-front:start` restored on `:3001` with
`REACT_APP_SERVER_BASE_URL=http://localhost:3002`. No new port.
