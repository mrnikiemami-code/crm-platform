# T01 — Runtime versions

| Component | Identity |
|---|---|
| Git HEAD (before T01 commit) | `c650f9954897273c55b7eebe38832af15b7c9e39` |
| Branch | `feat/crm129-g040-fast-dev` |
| Server container | `twenty-server-1` |
| Worker container | `twenty-worker-1` |
| Server/Worker image | `twenty-dev/crm129:0d9a2a64a15362ac4976d5a2dbdb44bbcc322f33` |
| Image digest | `sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b` |
| Host UI | Vite `http://glorious-aqua-whale.localhost:3001` |
| API | `http://localhost:3002` (`healthz` ok) |
| Quotation app sync | `yarn dev:cli -r dev-crm129 apply --no-delete` — frontComponent `quotation-draft-form` checksum `a6598f5c…` → `aa4a7c1c…` (1 change, 48 files) |
| Intranet `:6080` | Untouched |

Server and Worker share the same image tag. No Docker rebuild was
required: Nest already exposed `save-draft`; the defect was the
front-component actor path + host allow-list.
