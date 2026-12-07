# R01 final closure — runtime versions

- Branch: `feat/crm129-g040-fast-dev`
- Evidence run HEAD: `120169ff6eccb8ac53157f053fb090d00ac50426` (pre-evidence commit)
- Server image (unchanged; no Docker rebuild): `twenty-dev/crm129:e811f30444c5d8b7d1635bd8468fa85a36595a5e` — healthy on `:3002`
- Local renderer: present under `packages/twenty-front-component-renderer/dist`
- Quotation SDK sync: draft-form apply updated checksum; known `applicationCoreGraphqlSchema` client-gen warning only
- Preview: Vite CRM on `127.0.0.1:3001` → API `:3002`; Stimulsoft left on `127.0.0.2:3001`
- Owner URL: `http://glorious-aqua-whale.localhost:3001/`
- Final closure gate: `verify-r01-final-closure.cjs` → **4/4 PASS**
