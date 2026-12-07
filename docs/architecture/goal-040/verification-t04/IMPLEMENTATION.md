# T04 — source implementation and pending gate

Status: SOURCE_COMMITTED / RUNTIME_NOT_RUN. Baseline 5dca06c70b29344e8fcdd9a095411fd9d6563504; product commits 8d9df124de8543302aafdbca8e53d9ef899c18c9 and 1ad20605d0ebe7707fac554b27e889eae411de1e.

## Decisions
- One nullable exact text amount on CatalogItem, six decimals, currency code validated against active workspace quotationCurrency rows. IRR default is existing operational currency, not a guessed price. No historical amount backfill; zero is explicit.
- Native create/edit fields and default grid; reused exact-price display formatter. Legacy global create route accepts IRR/TOMAN, uses caller delegated auth, writes same item fields and no Price/PriceList.
- Native GraphQL pre-query hooks validate createOne/createMany/updateOne; bulk price updates, priced merges and application-only priced writes fail closed. Existing native permissions remain required. A currency-only change of a priced record is refused, no silent reinterpretation; clear or submit explicit new price and currency. Non-IRR base prices can be stored only if currency exists/active; quotation operations remain IRR-only.
- Native forms use standard text editors for exact amount and currency code. No new currency catalog, currency selector, price list authority, FX or quotation price resolution; T05/T06 remain separate.
- No new branch/DB/port. Additive metadata plan required; no destructive migration/backfill. Hook checks run before native writes; concurrent write/permission surface proof is still pending, not certified.
- Existing accepted R01 behavior preserved; owner authorized progression with sole drag residual open. Issuer label backend mapping is already committed but needs refresh.

## Source-level preflight
Extracted canonicalBasePrice body, adapted TS signature to JS and replaced error factory with throw for isolated checks: 10/10 pass (Persian zero, grouped Persian value, USD decimal, amount beyond JS safe integer, empty, null, negative, exponent, seventh fractional digit, malformed grouping). This does not replace the actual Jest, Vitest, TypeScript or browser run.

## Runtime acceptance (all NOT_RUN)
T04-01 product create; -02 service create; -03 edit; -04 reload/DB exact parity; -05 explicit zero; -06 missing NULL; -07 negative refusal; -08 invalid amount refusal; -09 active workspace currency and unknown/inactive refusal; -10 IRR and configured foreign currency display; -11 limited-role native and app-only write rejection; -12 unchanged existing Price/PriceList; -13 unchanged issued seals; -14 native create/edit/grid. Test actual UI/HTTP plus exact DB by fixture IDs; never count source presence as PASS. If no active foreign currency exists, use an authorized isolated fixture only, else mark NOT_RUN.
R01 regression: actual RTL scrollbar thumb drag alone from first page, 100→200 unique options with next-page request; no wheel, button or synthetic event. Issuer label mapping should be read back from refreshed server. Other accepted gates are not rerun.

## Execution/rollback
Cursor: pull tip, run focused tests/typechecks, inspect additive SDK plan, one coordinated backend refresh and local Fast Dev sync; verify actual running version/checksums. Use existing dev infrastructure, no new ports, DB, worktrees, live Asan or repeat loops. Preserve prior evidence, commit/push runtime evidence, stop for architect review.
If rollback necessary, revert source changes on existing branch and preserve newly written base prices; never remove populated columns or restore older seals. Keep prior price data unchanged. No rollback executed.
