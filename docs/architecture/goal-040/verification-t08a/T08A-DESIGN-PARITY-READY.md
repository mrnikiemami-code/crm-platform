# T08-A — READY_FOR_REAL_OWNER_UAT (approved design parity)

- Branch: `feat/crm129-g040-fast-dev`
- Architect source SHA: `e63f1ae6d6e4c0aa32a6ec062e28cab994f58c69`
- Quotation app: `0.1.108` applied on `dev-crm129` (plan after apply: No changes)
- Front: Vite `http://localhost:3001` — no Docker image rebuild, no backend/DB/port/branch change
- Isolated list: `T08A-PARITY-1797392487347` (`bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f`)
- IRR-DEFAULT price count unchanged (1134)

## Comparison vs approved HTML

Reference: `packages/twenty-front/public/price-list-design-preview.html`

Operational picker matches the approved shell: title «افزودن کالاها و خدمات», close ×, full-width search, table columns checkbox / نام و کد / نوع, paging, selected count, انصراف, افزودن موارد انتخاب‌شده. Main workspace keeps the approved header, three counters, toolbar, price grid, and single save.

Functional additions on the live workspace (version bar / history) stay outside the approved picker chrome.

## Browser gate

Harness: `packages/twenty-apps/internal/quotation/scripts/verify-t08a-design-parity.cjs`  
Evidence: `docs/architecture/goal-040/verification-t08a/parity-1797392487347/`

| Check | Result |
|---|---|
| Main workspace 1440×900 | PASS |
| Picker 760×680, header/footer, all controls reachable (1440×900) | PASS |
| 0 / 1 / 20 result dimensions stable | PASS |
| Search + paging keep selection | PASS |
| Cancel / close / Escape | PASS |
| History dialog compact, header/footer visible | PASS |
| Add + save + reload on isolated list | PASS (`1000.000000`) |
| Picker 1280×720 controls reachable | PASS |
| IRR-DEFAULT untouched | PASS |

Owner path: `http://localhost:3001/object/priceList/bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f` or any permanent list → «مدیریت قیمت‌ها».

Stop for real owner UAT.
