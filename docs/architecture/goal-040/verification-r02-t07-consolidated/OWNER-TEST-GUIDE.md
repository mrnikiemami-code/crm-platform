# OWNER-TEST-GUIDE — R02 UAT

Preview: http://localhost:3001  
Do **not** treat this document as completed owner acceptance.

## Suggested smoke path

1. Catalog → New → Persian name/code → base price `۲۵۰٬۰۰۰` → currency `ریال ایران` → Create → reload.
2. Price lists → New → code `۱۲۵۴۴` → currency from selector → Create → confirm stored code `12544`.
3. Force a validation error (invalid amount / duplicate code) → confirm toast + draft retained + Create re-enabled.
4. Company/Person create still works (native).
5. Accounting → price-tier mapping → Preview without sample → expect explicit sample/required state, not fabricated amounts; Preview must not change commercial prices.

## Notes

Developer browser verification already passed for catalog/price-list create and native company create. Owner acceptance remains with the owner.
