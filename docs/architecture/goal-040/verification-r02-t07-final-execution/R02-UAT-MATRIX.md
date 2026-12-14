# R02 UAT MATRIX — final execution

| ID | Defect | Result | Evidence |
|----|--------|--------|----------|
| UAT-01 | Persian digits in base price | PASS | UI create `۲۵۰٬۰۰۰` → SQL `250000.000000` on `R02F-1797256542955` |
| UAT-02 | Thousands separators | PASS | Display `۲۵۰٬۰۰۰` / `۲۷۵٬۰۰۰` after reload screenshot |
| UAT-03 | Catalog currency selector | PASS | Form showed `ریال ایران`; stored `IRR` |
| UAT-04 | Catalog item creation | PASS | Browser create + SQL row |
| UAT-05 | Price-list currency selector | PASS | Form default `ریال ایران`; SQL `currencyCode=IRR` |
| UAT-06 | Price-list creation | PASS | Persian code `۱۲۵۹۹` → SQL `code=12599` id `3ed5721a-…` |
| UAT-07 | Visible save errors | PASS | GraphQL rejection userFriendlyMessage Persian; mapping `toPersianUiMessage` two-arg |
| UAT-08 | Create unlock/retry | PASS | Create button returned after save (`در حال ذخیره‌سازی…` → panel settle) |

Owner personal UAT remains pending.
