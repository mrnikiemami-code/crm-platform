# T17 — Current route/model disposition (source audit, candidate baseline)

Baseline `f8f2acc4d501f9d517839ec49e3f544b2f689d84` on `feat/crm129-g040-fast-dev`. Derived from actual `asan-wire-contract.ts`, `asan-endpoints.ts`, `asan-http-adapter.ts`, `asan-approved-transport.ts`, and previous U05 disposition; no vendor request. Source implementation is not a new per-route runtime PASS. T16 proved five fixture write route policy parity, not all business field/readback behaviors. Real Asan is OFF. Previously proven fixture behavior may be reused only with matching source and named evidence; T17 execution annotates individual evidence paths or explicit NOT_RUN. 

## 47 operations

| Guide method/path | Current status | Owner | Field/limit disposition | Guide input → output |
|---|---|---|---|---|
| POST `Factors/RegisterFactor` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorViewModel → int |
| POST `PishFactors/RegisterPishFactor` | IMPLEMENTED_FIXTURE_WRITE / policy fixture-tested T16 / LIVE_PENDING (OFF) | Quotation | UserID/CustomerID/VisitorID/FactorDate/Description/FactorDetails; verified special rows discount/duty/tax; no undocumented rounding. | FactorViewModel → int |
| POST `PishFactorsNew/RegisterPishFactor` | OUT_OF_SCOPE / DISABLED | Future catalog/customer | Guide inventory only; no authorized quotation caller. | FactorViewModel → int |
| POST `ReturnFactors/RegisterReturnFactor` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorViewModel → int |
| POST `BuyFactor/RegisterFactor` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorViewModel → int |
| POST `ReturnBuyFactors/RegisterReturnBuyFactor` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorViewModel → int |
| POST `Factors/LastFactors` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | Count:int, Refer:int (1 sale/2 purchase) → FactorServiceViewModel[] |
| POST `Factors/LastCustomerFactors` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | Count:int, CustomerCode:long, Refer:int → FactorServiceViewModel[] |
| GET `PishFactorsNew/LastPishFactors` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Reconciliation | Count (1–100) → bounded recent proformas; absence not proof of non-registration. | Count:int → FactorServiceViewModel[] |
| POST `PishFactorsNew/LastCustomerPishFactors` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Finance | POST read-only exact Count/CustomerCode → customer's bounded recent proformas; original actor audit. | Count:int, CustomerCode:long → FactorServiceViewModel[] |
| GET `Factors3/GetFactorDetails` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorNumber:ulong, Atf:int (1/2) → FactorServiceViewModel[] |
| POST `FactorInformation/AddfactorState` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | TX:string[10], NM:numeric[10] → int |
| GET `FactorInformation/UpdateFactorState` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorNumber:int, Refer:int, Status:int, PayMethod:int → int |
| GET `FactorInformation/GetFactorState` | OUT_OF_SCOPE / DISABLED | Future accounting | Guide inventory only; no authorized quotation caller. | FactorNumber:int, Refer:int → int |
| POST `Customers/postCustomer` | IMPLEMENTED_FIXTURE_WRITE / policy fixture-tested T16 / LIVE_PENDING (OFF) | Customer | PersonCode 0, validated profile and UserID; assigned identity requires readback. | CustomerViewModel → int |
| POST `ParentCustomers/postCustomer` | OUT_OF_SCOPE / DISABLED | Future catalog/customer | Guide inventory only; no authorized quotation caller. | CustomerViewModel → int |
| POST `Customers2/postCustomer` | IMPLEMENTED_FIXTURE_WRITE / policy fixture-tested T16 / LIVE_PENDING (OFF) | Customer | Exact existing PersonCode/approved profile fields, UserID, readback. | CustomerViewModel → int |
| GET `CustomersNew/AllCustomers` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Customer import | Code, profile/identity/group/settlement fields → party; finance balances omitted; no vendor paging. | none → CustomerServiceViewModel[] |
| GET `CustomersNew/OneCustomer` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Customer/finance | Exact CustomerCode → profile; Remain/BookCredit/ChequeCredit only on restricted finance path. | CustomerCode:long → CustomerServiceViewModel[] |
| GET `CustomersNew/CustomerWithNationalCode` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Customer matching | NationalCode → exact candidate identity; no fuzzy auto-link. | NationalCode:string → CustomerServiceViewModel[] |
| GET `CustomersNew/CustomerWithMobile` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Customer matching | Mobile → bounded exact candidate identity; no fuzzy auto-link. | Mobile:string → CustomerServiceViewModel[] |
| GET `CustomersNew/LastCustomers` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Customer | Optional incremental read; no current caller; full authoritative snapshot used. | Count:int → CustomerServiceViewModel[] |
| GET `CustomerCardex` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Finance | Exact linked CustomerCode and bounded dates → ledger rows with observed monetary text; restricted actor/audit. | CustomerCode:long; optional FromDate:long, ToDate:long → CustomerCardexViewModel[] |
| GET `ProductsNew/AllProducts` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Catalog/pricing | ProductCode → identity; ProductName, unit, sell/tier prices, aggregate/store observation; full response cap, snapshot explicit incomplete. | none → Products[] |
| GET `ProductsNew/AllProducts2` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Inventory | Conditional alternate warehouse route, no current caller. | StoreID:int → Products[] |
| GET `ProductsNew/OneProduct` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Catalog | ALLOWLIST_ONLY / no adapter caller; serial-rich proof pending; do not activate. | ProductCode:decimal → Products |
| GET `ProductsNew/OneProductWithoutSerial` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Catalog/pricing | Exact ProductCode → identity/price/unit readback; no claim of serial-rich parity. | ProductCode:decimal → Products |
| GET `ProductsNew/AllProductsInSubProductCode` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Catalog | Optional taxonomy filter; no current caller. | ParentCode:int → Products[] |
| GET `ProductsNew/LastProducts` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Catalog/connection | Count → health probe; bounded response, not full catalog. | Count:int → Products[] |
| POST `Products2/AddParentProduct` | OUT_OF_SCOPE / DISABLED | Future catalog/customer | Guide inventory only; no authorized quotation caller. | ProductInput → int |
| POST `Products4/AddProduct` | IMPLEMENTED_FIXTURE_WRITE / policy fixture-tested T16 / LIVE_PENDING (OFF) | Catalog | ProductCode/ProductName/ProductName2/ProductSerial/SellPrice/SalesPrice; verified identity/readback. | ProductInput → int |
| POST `Products3/EditProduct` | IMPLEMENTED_FIXTURE_WRITE / policy fixture-tested T16 / LIVE_PENDING (OFF) | Pricing | Exact existing ProductCode; only SellPrice and documented sales tiers writable, preserve names/serial. | ProductInput → int |
| GET `ProductPriceNew/GetPrice` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Pricing | Optional targeted tier lookup; full-price route used, no current caller. | ProductCode:long (0=all) → Products[] |
| GET `ProductPriceNew/GetAllPrice` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Pricing | ProductCode/PriceList/StoreProduct → exact tier/store numeric observations; no paging; ceiling/failure. | none → ProductPrice[] |
| GET `ProductPlus/AllProductPlus` | OUT_OF_SCOPE / DISABLED | Future catalog/customer | Guide inventory only; no authorized quotation caller. | none → ProductPlusViewModel[] |
| GET `ProductPlus/OneProductPlus` | OUT_OF_SCOPE / DISABLED | Future catalog/customer | Guide inventory only; no authorized quotation caller. | ProductCode:int → ProductPlusViewModel[] |
| GET `ProductStatisticsNew/AmarKala` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Inventory/finance | Purchase-cost-bearing report; disabled pending separate permission. | StoreNumber:int? → AmarKalaViewModel[] |
| GET `ProductStatisticsNew/AmarKalaWithCount` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Inventory/finance | Purchase-cost-bearing report; disabled pending separate permission. | StoreNumber:int?, count:int? → AmarKalaViewModel[] |
| GET `ProductStatisticsNew/ProductStock` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Inventory/finance | Alternate cost-bearing report; distinct from ProductStock per store, disabled. | ProductCode:int → AmarKalaViewModel |
| GET `ProductsNew/ProductStock` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Inventory | ProductCode + StoreID → scoped stock amount, no warehouse guessing. | ProductCode:int, StoreID:int → double |
| POST `ProductsNew/ProductListWithMojodi` | BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER | Inventory | Alternative POST read, no current caller or allowlist; keep disabled. | lstProductCode:long[], StoreID:int → {ProductCode,StoreCount}[] |
| POST `Receive/PostReceive` | OUT_OF_SCOPE / DISABLED | Future finance | Guide inventory only; no authorized quotation caller. | ReceiveAmountFromCustomerViewModel → int |
| POST `Pay/PostPay` | OUT_OF_SCOPE / DISABLED | Future finance | Guide inventory only; no authorized quotation caller. | ReceiveAmountFromCustomerViewModel → int |
| GET `Receive/GetReceives` | OUT_OF_SCOPE / DISABLED | Future finance | Guide inventory only; no authorized quotation caller. | none → ReceiveViewModel[] |
| GET `Banks/GetBanks` | OUT_OF_SCOPE / DISABLED | Future finance | Guide inventory only; no authorized quotation caller. | none → BankViewModel[] |
| GET `Banks/GetBanksWithRemain` | OUT_OF_SCOPE / DISABLED | Future finance | Guide inventory only; no authorized quotation caller. | none → BankBalanceViewModel[] |
| GET `Stores/GetStores` | IMPLEMENTED_READ / LIVE_PENDING (OFF) | Inventory | StoreID/StoreName → store catalog; no paging, bounded response. | none → StoreViewModel[] |

## 17 wire models

Every documented model retained without speculative wire values. For exact field types, see `asan-wire-contract.ts`. Fields not listed in the implemented disposition below remain unsupported/unverified, not silently inferred.

| Model | Current application disposition | Documented fields (guide names) |
|---|---|---|
| FactorViewModel | Proforma payload: immutable customer/user/visitor/date/code/detail fields; number auto-assigned, optional unsupported fields not invented. | UserID, CustomerID, FactorDate, TasvieDate, Description, VisitorID, FactorNumber, RequestNumber, FactorType, OtherCustomerName, OtherCustomerTell, StorageID, FactorDetails |
| FactorDetailsViewModel | ProductID/Count/Price/Description/StorageID and documented special rows; discount exactly once; serial/alternate dimensions only if documented/validated; no rounding row. | ProductID, Count, Price, DiscountPercent, OriginalPrice, Description, Serial, TasvieDate, StorageID, Ted1, Tol, Arz, Ertefa, Color |
| CustomerViewModel | Explicit validated customer create/update fields and PersonCode/UserID; no guessed assigned identifier. | PersonCode, PersonFullName, PersonGender, PersonAddress, PersonFirstTell, PersonSecoundTell, PersonMobile, PersonNationalCode, PersonFax, PersonAccountGroup, PersonEcoCode, PersonPostalCode, UserID |
| ReceiveAmountFromCustomerViewModel | Out of quotation scope; no payment or receipt writes. | PersonCode, Amount, TransactionNumber, Description, PaymentDate, BankID, UserID |
| ProductInput | Exact ProductCode, product name/serial and allowed prices; updates limited to price. | ProductCode, ProductName, ProductName2, ProductSerial, SellPrice, SalesPrice |
| Products | Product identity, names, units, tiers, quantity/stores and observations; purchase costs excluded; vendor serial-rich parity pending. | ProductCode, parent, ProductName, ProductName2, ProductSize, Size, ProductSerial, Serials, TotalCount, StoreProduct, VisitorPercent, SellPrice, SalesPrice, SalesPrice10, SellPrice3, SellPrice4, BuyPrice, LastBuyPrice, ProductUnitID, ProductUnitTitle, SecondUnitTitle, ProductUnitCount, TaxID, Karton |
| ProductPrice | Exact product identity and price tier positions / stock observation, no inferred tier labels. | ProductCode, ProductName, parent, PriceList, StoreProduct |
| AmarKalaViewModel | Blocked cost-bearing inventory reports; no normal catalog exposure. | ProductCode, ProductName, ProductSerial, Count, SalePrice, SalePriceArray, SalePrice4, BuyPrice |
| ProductPlusViewModel | Out of scope extra attributes; no mapping. | ProductCode, Prop1, Prop2, Prop3, Prop4, Prop5, Prop6, Prop7, Prop8, Prop9, Prop10, Prop11, Prop12 |
| FactorServiceViewModel | Bounded observed document number/customer/date/reference and rows; reconciliation evidence, not independent proof of fiscal registration. | FactorNumber, CustomerCode, FactorDate, DateTasvie, Description, Atf, FactorDetails |
| FactorDetailServiceViewModel | Observed product, quantity, price/storage and report details only; preserve original seal; unsupported data not inferred. | ProductCode, Count, Price, Price_whitout_takhfif, Description, StorageID, SettlementDate, Serial, VisitorID |
| CustomerServiceViewModel | Code/profile/linked identities/group, settlement/visitor observation; balances and credit only via role-gated finance read. | Code, FullName, Parent, Address, Tellephone, Tellephone2, Mobile, Fax, NationalCode, EconomicCode, PostalCode, Gender, GenderTitle, Remain, BookCredit, ChequeCredit, SettlementDays, AccountGroup, AccountGroupPriceList, VisitorID, VisitorPercent |
| CustomerCardexViewModel | Restricted exact customer/date report with debit/credit/balance display text; not normal customer card. | Row, ActionDate, ShowDate, Description, snd, PersonCode, ProductCode, FactorNum, FactorType, Count, show_Bedehkar, show_Bestankar, show_Mande |
| ReceiveViewModel | Out of scope payment history. | Date, year, Month, day, PersonID, Price, Factor, Atf, Refer, BankID |
| BankViewModel | Out of scope bank directory. | BankID, BankName |
| BankBalanceViewModel | Out of scope restricted bank balances. | ID, Name, Balance |
| StoreViewModel | Exact store ID/name; scope stock by ID, not inferred names. | StoreID, StoreName |

## Capacity and external boundary

- Unpaged catalog/customer/price/store reads: no invented page argument; transport byte ceiling; explicit bounded snapshot status and no unsafe complete claim. Check actual response/parser refusal on oversized or malformed rows in T17 only when impacted.
- Count-limited document reads cap at 100, no fabricated paging and no absence-based retry. Link and CRM queries are separate bounded pages; exact identities or explicit refusal.
- `OneProduct` is allowlisted but uncalled; no serial capability claim. No new API routes enabled, no live reads/writes. Rotation remains BLOCKED_EXTERNAL, G1/G2 NOT_AUTHORIZED.

## P15 — evidence per implemented route (T17 close-out, quotation 0.1.136)

No route was called against real Asan; every implemented route is `NOT_RUN_EXTERNAL` for live behaviour. The columns below name what was actually exercised. "Wire test" is a Vitest file under `src/domain/accounting/adapters/asan/__tests__` (or `src/services/__tests__`) that builds or parses that exact path. "Mock runtime" is the same CRM operation run on :3001 against the Mock adapter, which proves CRM-side completeness, ordering and idempotency but not the Asan wire. "Source only" means the path is reached only through adapter source plus the T16 route policy and parity tests; no test names it directly.

| Route | Status after T17 | Wire / policy evidence | Mock runtime evidence |
|---|---|---|---|
| POST `PishFactors/RegisterPishFactor` | FIXTURE_WRITE_VERIFIED / NOT_RUN_EXTERNAL | `asan-approved-transport.test.ts`, `asan-approved-transport-tls.test.ts`, `asan-fixture-write-transport.test.ts` (five-route parity, one invocation per claim) | T17 `P04-121-line-quotation-sealed-and-sent-once` (121 lines, one document, replay `ALREADY_SUCCEEDED`), `R05-draft-one-rial-action-3001` (unrounded mode sent once; rounded mode refused before any write), `P06-send-versus-retire-destination`; T15 six-way race; T16 R05 |
| GET `PishFactorsNew/LastPishFactors` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-http-adapter.test.ts`, `asan-approved-transport.test.ts` | T15 reconciliation (`verification-t15/T15-VERIFICATION-REPORT.md`) |
| POST `PishFactorsNew/LastCustomerPishFactors` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-customer-finance.test.ts`, `asan-http-adapter.test.ts`, `asan-approved-transport-tls.test.ts` | T14/T16 finance audit (original actor) |
| POST `Customers/postCustomer` | FIXTURE_WRITE_POLICY / SOURCE_ONLY wire / NOT_RUN_EXTERNAL | `asan-fixture-write-transport.test.ts` parity only | T17 `P04-outbound-item-push-beyond-100` (concurrent new-customer push from two sessions: one vendor customer, one link, one `SUCCEEDED:PARTY_CREATE`); T10 party integration |
| POST `Customers2/postCustomer` | FIXTURE_WRITE_POLICY / SOURCE_ONLY wire / NOT_RUN_EXTERNAL | `asan-fixture-write-transport.test.ts` parity only | T10 party integration (update of a linked customer) |
| GET `CustomersNew/AllCustomers` | READ_TESTED / NOT_RUN_EXTERNAL | `accounting-read-strategy.test.ts` (unpaged snapshot strategy) | T17 `P04-parties-exact-pages-and-apply` (130 rows, 6 pages, 125 links, 25 linked beyond row 100) |
| GET `CustomersNew/OneCustomer` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-http-adapter.test.ts`, `asan-approved-transport.test.ts` | T16 finance (restricted path) |
| GET `CustomersNew/CustomerWithNationalCode` | SOURCE_ONLY / NOT_RUN_EXTERNAL | no direct test | — |
| GET `CustomersNew/CustomerWithMobile` | SOURCE_ONLY / NOT_RUN_EXTERNAL | no direct test | — |
| GET `CustomerCardex` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-customer-finance.test.ts` | T16 finance audit |
| GET `ProductsNew/AllProducts` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-http-adapter.test.ts`, `asan-approved-transport.test.ts`, `accounting-read-strategy.test.ts` | T17 `P04-items-exact-pages-beyond-100`, `P04-unpaged-snapshot-ceiling-is-explicit` (20,001 rows → `INCOMPLETE`, taken 20,000) |
| GET `ProductsNew/OneProductWithoutSerial` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-approved-transport.test.ts` | — |
| GET `ProductsNew/LastProducts` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-approved-transport.test.ts` | T16 connection test (refused without approval, zero sockets) |
| POST `Products4/AddProduct` | FIXTURE_WRITE_POLICY / NOT_RUN_EXTERNAL | `asan-http-adapter.test.ts`, `asan-fixture-write-transport.test.ts` | T09/T10 G30 and G45–G52 (concurrent outbound). Not rerun in T17: a new CRM item needs a published price, and publishing one would change the owner's price list |
| POST `Products3/EditProduct` | FIXTURE_WRITE_POLICY / NOT_RUN_EXTERNAL | `accounting.test.ts`, `asan-fixture-write-transport.test.ts` | T17 `P04-outbound-item-push-beyond-100` (a link at position 113 found; no second vendor item); T09/T10 |
| GET `ProductPriceNew/GetAllPrice` | SOURCE_ONLY / NOT_RUN_EXTERNAL | no direct test | T09 price transfer (Mock prices) |
| GET `ProductsNew/ProductStock` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-approved-transport.test.ts` | — |
| GET `Stores/GetStores` | READ_TESTED / NOT_RUN_EXTERNAL | `asan-approved-transport.test.ts`, `asan-approved-transport-tls.test.ts` | — |

The other 29 operations keep their status from the 47-operation table: 9 `BLOCKED / NOT_RUN_EXTERNAL_OR_NO_CALLER` and 20 `OUT_OF_SCOPE / DISABLED`. No caller exists for them, and none were exercised.

- **Count cap.** The cap of 100 on `LastPishFactors` / `LastCustomerPishFactors` is a CRM transport and adapter bound, not a documented vendor maximum. Absence from that window is never treated as proof that a document was not registered.
- **Credential rotation.** Remains `BLOCKED_EXTERNAL / NOT_RUN_EXTERNAL`.
- **Owner gates.** R02 and R05 stay open until the owner gives an explicit disposition.
