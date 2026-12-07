# R01 owner UAT — runtime versions

- Branch: `feat/crm129-g040-fast-dev`
- Source HEAD: `f685807d99d75b6a398cd0026cd0a72cfaa5be7f`
- Server image (unchanged; no Docker rebuild): `twenty-dev/crm129:e811f30444c5d8b7d1635bd8468fa85a36595a5e` — healthy on `:3002`
- Local renderer: rebuilt once (`nx build twenty-front-component-renderer --skip-nx-cache`)
- Quotation SDK sync: `yarn twenty -r dev-crm129 apply --no-delete` — metadata matched after sync (`No changes` on re-plan); client-gen schema warning only
- Preview: Vite CRM on `127.0.0.1:3001` → API `:3002`; Stimulsoft left on `127.0.0.2:3001`
- Owner URL: `http://glorious-aqua-whale.localhost:3001/`
