# T03 final-closure — test results

## Preflight
| Check | Result |
|---|---|
| HEAD | `e811f30444c5d8b7d1635bd8468fa85a36595a5e` |
| Poppler `pdftotext` / `pdffonts` / `pdftoppm` | 26.09.0 installed & invoked |
| Jest `quotation-pdf.service.spec.ts` | 6/6 PASS |
| `tsgo` twenty-server | PASS |

## Runtime gate (one run)
`verify-t03-financial-pdf-runtime.cjs` → **14/18 PASS, 4 FAIL** (`t03-results.json`, `harness-run.log`).

Failed: T03-13, T03-14, T03-15, T03-18.

## Rendered pages for architect
- `t03-reference-53273-page-1.png`
- `t03-repeat-page-1.png`
- `t03-after-live-mutation-page-1.png`
- `t03-ui-download-page-1.png`
- `t03-ui-issued.png`
- `t03-ui-history-pdf.png`
