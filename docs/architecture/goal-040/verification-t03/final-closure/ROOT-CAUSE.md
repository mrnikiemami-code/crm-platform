# T03 final-closure — gate outcome

## STATUS
**BLOCKED_RUNTIME / NOT TECH_VERIFIED.** One-shot harness on architect tip `e811f30444c` returned **14/18 PASS, 4 FAIL**. No source repair performed (task forbids source changes and repair loops).

## Runtime
- Image `twenty-dev/crm129:e811f30444c5d8b7d1635bd8468fa85a36595a5e`
- Image id `sha256:d6cce9af7efb3c00d9ec87f867f805a2aa1111b15642a890de90fb28fd8f0b55`
- Poppler 26.09.0 (`pdftotext` / `pdffonts` / `pdftoppm`) used for independent PDF inspection
- Original `verification-t03/` evidence preserved; this directory is closure-only

## FAIL summary (observed)
| ID | Observation |
|---|---|
| T03-13 | Poppler layout contains seal amounts/identity, but matcher missed unit label as one string (`کیلوگرم UXMX1YTON6 ویرایش` split across lines) and rounding token `-0.75` (PDF shows Persian `۰٫۷۵-`) |
| T03-14 | Customer HTML has payable `53273 ریال`, customer/issuer/lines; harness still FAIL (assertion stricter than rendered facts) |
| T03-15 | Seal hash + raster unchanged after live mutation; FAIL inherits T03-13 identity/amount matcher on after-PDF |
| T03-18 | UI issue + history/hash visible; `downloadOk=false` (download event / saved PDF check) |

## PASS highlights
T03-01…12, T03-16, T03-17 including 53273 vector, Vazirmatn `emb sub uni = yes yes yes`, tamper/unauthorized refusals.

## Next
Architect inspect rendered pages (`t03-reference-53273-page-1.png`, `t03-ui-*.png`) and decide whether FAIL is assertion/extraction vs product defect. Executor stopped without autonomous repair.
