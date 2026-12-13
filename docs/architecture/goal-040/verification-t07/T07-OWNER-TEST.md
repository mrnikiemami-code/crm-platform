# T07 — Owner test guide (Mock only)

Environment (leave running): `http://localhost:3001`  
Workspace: `4d` / `afc7afb6-94ef-4142-872b-52a81b3e91dd`  
API: `http://localhost:3002`  
Real Asan: disabled

## Navigation path

1. Open `http://localhost:3001`
2. Sidebar → **حسابداری** → **تنظیمات حسابداری**  
   Direct: `http://localhost:3001/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`
3. Section rail → **کالاها**
4. Scroll to **نگاشت سطوح قیمت آسان**

## Fixtures

- Mock connection default: `NATIVE_TABLE 085 805670` (adapter `mock`)
- Catalog demo rows with multi-tier amounts: codes **1001**, **1002** (SellPrice + SalesPrice slots)
- PriceLists:
  - `نرخ فروش پیش‌فرض (IRR-DEFAULT)` id `b2ab658c-7972-4a81-9ae8-3e38cbd93ff2`
  - `T07-UAT-WHOLESALE (T07-WHOLESALE)` id `a7e07107-0007-4000-8000-000000000071`

## Steps / expected

1. **Map two tiers to two lists**  
   - Row 1: `SellPrice` → فهرست قیمت موجود → `نرخ فروش پیش‌فرض`  
   - Row 2: `SalesPrice` position `1` → فهرست قیمت موجود → `T07-UAT-WHOLESALE`  
2. **Save** → snackbar: نگاشت ذخیره شد (بدون تغییر قیمت‌های CRM)  
3. **Reload** page / reopen کالاها → both rows restore  
4. **Preview** → table shows source amounts, destinations, `wrotePrices=false`, `wroteCatalog=false`, `vendorMutations=false`  
5. **CRM prices unchanged** → price row count stays constant across preview/save (see `raw/price-count-*-*.txt`)

Do not expect catalog transfer; that is T09.
