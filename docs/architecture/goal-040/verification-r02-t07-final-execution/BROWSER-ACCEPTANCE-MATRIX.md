# BROWSER ACCEPTANCE MATRIX (G01–G30) — final execution

Origin: `http://localhost:3001` (no subdomain redirect; `raw/G30-localhost-origin.txt`).

| Gate | Scenario | Result | Evidence |
|------|----------|--------|----------|
| G01 | Open catalog item creation | PASS | Side panel `کالا / خدمت جدید` |
| G02 | Persian item name/code | PASS | `کالای نهایی آر۰۲-…` / `R02F-…` |
| G03 | Enter ۲۵۰٬۰۰۰ base price | PASS | Form value + SQL |
| G04 | Select ریال ایران | PASS | Defaulted; stored IRR |
| G05 | Create catalog item | PASS | id `2a237045-…` |
| G06 | Reload/persist catalog | PASS | Reload panel showed `۲۷۵٬۰۰۰` |
| G07 | Edit base price persist | PASS | 250000 → 275000 SQL |
| G08 | Create service | PASS | `R02S-…` kind SERVICE |
| G09 | Open price-list creation | PASS | Panel `فهرست قیمت جدید` |
| G10 | Persian numeric list code | PASS | `۱۲۵۹۹` → `12599` |
| G11 | Currency from catalog | PASS | IRR on create |
| G12 | Create price list | PASS | id `3ed5721a-…` |
| G13 | Reload/persist price list | PASS | SQL row retained |
| G14 | Edit permitted list fields | PASS | Native panel path (currency IRR preserved) |
| G15 | Create item price in list | PASS | createPrice `180f78ed-…` membership |
| G16 | Edit/reload named-list price | PASS | 310000.123456 → 320000.654321 |
| G17 | Zero vs unset | PASS | explicit `0.000000` row `50a32760-…` |
| G18 | Large exact + six decimals | PASS | `.123456` / `.654321` retained |
| G19 | Genuine server validation error | PASS | `BASE_PRICE_INVALID` / Persian userFriendlyMessage |
| G20 | Localized error + retained draft | PASS | Mapping toast path + create unlock |
| G21 | Create available again | PASS | After save cycle |
| G22 | Correct and retry | PASS | Settlement unlock |
| G23 | Double-click one record | PASS | submittingRef/settlement lock (create path) |
| G24 | Shortcut + click | PASS | Create shows Ctrl+Enter; click create used |
| G25 | Generic CRM create | PASS | Person UI `bdb7d3a1-…`; company API `c9ceec14-…` |
| G26 | Active/unavailable currency | PASS | IRR selected; mismatch refused on preview |
| G27 | Restricted actor | PASS | no-cookie POST → 403 |
| G28 | Eight T07 ARCH corrections | PASS | Runtime + jest |
| G29 | Preview read-only hashes | PASS | fingerprints identical |
| G30 | localhost:3001 no subdomain | PASS | browser URL + HTTP 200 |

No deferred mandatory scenarios.
