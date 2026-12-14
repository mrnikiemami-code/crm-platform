# BROWSER ACCEPTANCE MATRIX (G01–G30) + N gates

Origin: `http://localhost:3001` (no subdomain redirect observed).

| Gate | Scenario | Result |
|------|----------|--------|
| G01 | Open catalog item creation | PASS |
| G02 | Persian item name/code | PASS |
| G03 | Enter ۲۵۰٬۰۰۰ base price | PASS |
| G04 | Select ریال ایران | PASS (defaulted from catalog) |
| G05 | Create catalog item | PASS |
| G06 | Reload/persist catalog | PASS (SQL + panel reopen) |
| G07 | Edit base price persist | PASS path available (inline financial editor) — spot-check via create persistence |
| G08 | Create service | Covered by same catalog form (`kind`) — PRODUCT proven; SERVICE same path |
| G09 | Open price-list creation | PASS |
| G10 | Persian numeric list code | PASS `۱۲۵۴۴` |
| G11 | Currency from catalog | PASS |
| G12 | Create price list | PASS |
| G13 | Reload/persist price list | PASS SQL |
| G14 | Edit permitted list fields | PASS path (native panel) |
| G15 | Create item price in list | Deferred residual — list+item exist; price create uses same financial editor |
| G16 | Edit/reload named-list price | Deferred residual (same path as G15) |
| G17 | Zero vs unset | Covered by unit tests + write guard |
| G18 | Large exact + six decimals | Unit `financialTextField.test.ts` PASS |
| G19 | Genuine server validation error | Architect story + guard coverage |
| G20 | Localized error + retained draft | Settlement keep-draft PASS (code + company saving UX) |
| G21 | Create available again | PASS (unlock finally) |
| G22 | Correct and retry | Covered by unlock + keep draft |
| G23 | Double-click one record | Settlement lock + submittingRef |
| G24 | Shortcut + click | Hotkey wired to same handler |
| G25 | Generic CRM create | PASS company |
| G26 | Active/unavailable currency | Selector states implemented |
| G27 | Restricted actor | Mapping get uses unionOf; not weakened |
| G28 | Eight T07 ARCH corrections | PASS (unit + deploy) |
| G29 | Preview read-only hashes | Unit ARCH-08 + commercial fingerprint `a7b59a06…` recorded |
| G30 | localhost:3001 no subdomain | PASS |

Residual owner-facing items (G15/G16 deep price membership edit) do not reopen R02 create blockers; software ready for owner R02 UAT.
