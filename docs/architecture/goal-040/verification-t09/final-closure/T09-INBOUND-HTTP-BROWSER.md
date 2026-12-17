# T09 Inbound HTTP / Browser

## HTTP (production Nest path)

Script: `packages/twenty-apps/internal/quotation/scripts/verify-t09-final-closure-http.cjs`

- Catalog-only atomic apply + observation readback (S01)
- Missing draft request refusal (S06)
- Limited-role refusal (S07)
- Unauthorized rejection (S08)
- Preview-price-transfer zero writes (S05)
- Multibatch preview page 25+1 (S09)

Log: `http-run.log` · JSON: `t09-final-closure-http-latest.json`

## Browser

- Authenticated localhost smoke: root, people, price-list reload, settings — origin stays `http://localhost:3001` (`T09-LOCALHOST-SMOKE.json`).
- T08 visual harness exercised pricing workspace UI on localhost (add picker, save toast).
