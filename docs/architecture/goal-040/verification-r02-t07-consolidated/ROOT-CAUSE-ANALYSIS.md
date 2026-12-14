# ROOT-CAUSE-ANALYSIS — CRM-G040-R02-T07-CONSOLIDATED

Baseline HEAD at start of closure work: `e9ae7b72b7e8455af8929dbf4ac5c482441e8ada`  
Ancestors verified: T07 `4218b6faafe…`, architect `a27c818…`, architect `e9ae7b72…`.

## Native comparison (N01–N04)

| Operation | Result | Origin |
|-----------|--------|--------|
| Native company create (`R02-NATIVE-CO-1797260001`) | PASS — count 45→46, panel opened | Native Twenty path + architect settlement lifecycle |
| Catalog item create | PASS after architect R02 UX + write-guard canonicalization | Custom quotation write guard + form UX (not upstream mutation engine) |
| Price list create (`۱۲۵۴۴` → `12544`) | PASS | Custom price-list policy + currency selector |

## UAT-04 / UAT-06 — prior failure class

Failures were **not** an inherited Twenty core create/mutate defect.

Observed successful create after corrections:

```text
mutation CreateOneCatalogItem
input.basePriceExact = "250000.000000"
input.basePriceCurrencyCode = "IRR"
HTTP 200 — persisted id 1c76d27a-6963-482c-96bf-6da8e574af99
```

Root causes of the original R02 blockers:

1. **Settlement lifecycle** — create UI must await the mutation, keep the draft on failure, unlock retry, and not treat aggregate refresh failures as create failures (`a27c818`).
2. **Financial input UX** — Latin-only TEXT entry + manual ISO currency codes produced inputs that failed quotation write guards or were unusable in Persian UI (`e9ae7b72`).
3. **Quotation write guards** — `CatalogBasePriceWriteGuardService` / `PriceListWriteGuardService` correctly reject invalid exact amounts and inactive currencies; they are application-layer, not native Twenty defects.

## Architect commit audit (native-first)

| Commit | Verdict |
|--------|---------|
| `a27c818` creation settlement | **KEEP** — necessary for confirmed persistence + retryable drafts; preserves native Apollo create path |
| `e9ae7b72` financial editors + price-list digit policy | **KEEP with documentation** — minimal core hooks required because quotation objects use native side-panel create (no front-component editor); policy itself lives in quotation server |

No parallel mutation/toast/form engine introduced. Native `useCreateOneRecord` / toast / Apollo cache retained.

## T07 ARCH defects

Implemented inside quotation server + accounting UI (not Twenty core). See `T07-ARCHITECTURE-MATRIX.md`.
