# Preservation

- Baseline: `../resume/preservation-before.json` (architect-accepted original rows).
- After: `preservation-after.json`.
- Original `price` / `priceList` / `catalogBasePrices` / `quotationRevision` id→SHA maps: zero missing, zero changed.
- Soft-deleted test extras remain (tombstones preserved); not claimed as identical DB.
- Recorded 21 prior fixture IDs (incl. probe `0f0841dd-…`): active count 0.
- This-run fixtures soft-deleted: active count 0.
- Legacy lists `b2ab658c-…` and `cb52d556-…`: code NULL, isActive true (unchanged).
- Stimulsoft `http://127.0.0.2:3001/` HTTP 200 during run.
- No live Asan; no Docker server rebuild; image remained `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`.
