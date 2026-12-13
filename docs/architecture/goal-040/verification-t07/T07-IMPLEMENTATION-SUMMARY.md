# T07 — Implementation summary

Status: `T07_DEVELOPMENT_COMPLETE — STOP_FOR_ARCHITECT_REVIEW`  
Baseline: `1d4f47367d49d2b561072fffc6325455ad23044e`  
T06 acceptance ancestor: `3b2903b6ba1334aee6b6bcad7559c165b47e1724`  
Workspace: `afc7afb6-94ef-4142-872b-52a81b3e91dd` (subdomain `glorious-aqua-whale`, schema `workspace_aemygqnvl0yhlv0fg3qwjt525`)

## What shipped

Explicit, persistent Asan/Mock price-tier mapping on accounting connections:

- Source kinds: `SellPrice`, `SalesPrice`, `SalesPrice10`, plus `UnknownTier` → `review-required`
- Destinations: `BASE` (catalog base price) or existing IRR `PriceList`
- Scope: connection + datasetBindingId + adapterVersion (stored on document; workspace isolation via Nest auth + ORM)
- Persistence: `financialSettings.priceTierMappings` (no SDK metadata migration)
- Nest actions: `accounting-connection-price-tier-mappings-{get,save,preview}`
- UI: accounting settings → کالاها → «نگاشت سطوح قیمت آسان»
- Preview: zero price/catalog/vendor writes (`wrotePrices=false`)
- Save mapping: persists config only; does not import/overwrite CRM prices (T09 owns transfer)

## Localhost origin

Compose overlay `docker-compose.crm129-dev-single-workspace.yml` applied to server + worker:

- `FRONTEND_URL=http://localhost:3001`
- `IS_MULTIWORKSPACE_ENABLED=false`
- `DEFAULT_SUBDOMAIN=glorious-aqua-whale`

Browser origin verified as `http://localhost:3001` (no `glorious-aqua-whale.localhost` redirect).

## Mock fixture notes

- Catalog items `1001` / `1002` carry multi-tier SellPrice + SalesPrice slots for preview UAT
- Active IRR PriceLists used in owner test: `نرخ فروش پیش‌فرض (IRR-DEFAULT)` and fixture `T07-UAT-WHOLESALE`

## Out of scope

- T08 / T09 catalog transfer orchestration
- Real Asan API / remote mutations
- Production multi-workspace behavior
- Architect / owner UAT acceptance claims
