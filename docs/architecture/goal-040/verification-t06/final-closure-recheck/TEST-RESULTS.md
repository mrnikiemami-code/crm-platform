# T06 runtime closure recheck — acceptance matrix

| ID | Result | Proof highlights |
| --- | --- | --- |
| T06-01 | PASS | Typechecks + focused suites; picker page/lists live; app token denied; SDK re-plan no changes; server/worker picker hashes match overlay tip `3301754de01` |
| T06-02 | PASS | Explicit base mode (`priceListId=null`); product/service base `1000000.000000`; missing vs zero; foreign currency unavailable; draft BASE readback |
| T06-03 | PASS | Wholesale `800000` / representative `700000` LIST saves; inactive + uncoded refused; price rows intact |
| T06-04 | PASS | Keyset 100+100+10 over 210 seeded rows; no overlap; bad cursor refused |
| T06-05 | PASS | Limited actor refused picker page/lists (`PERMISSION` / entity permission) |
| T06-06 | PASS | Transition preview BASE→wholesale shows `800000`; cancel leaves draft list null |
| T06-07 | PASS | Preview 200 OK; 201 and duplicate IDs refused |
| T06-08 | PASS | BASE/LIST/MANUAL provenance persisted; hidden catalog item refused |
| T06-09 | PASS | Amount/list/price-id tamper refused; application token save denied |
| T06-10 | PASS | Stale BASE blocks READY_TO_SEND seal; after reselect/save, seal count=1 |
| T06-11 | PASS | Native line create/update/destroy + financial header update refused |
| T06-12 | PASS | Concurrent save-draft vs catalog base update; no deadlock |
| T06-13 | PASS | Vector `53273.000000` saved and DB-confirmed |
| T06-14 | PASS | RTL screenshots 1440/480/360 + LTR smoke; `dir=rtl`→`ltr` |
| T06-15 | PASS | Original digests unchanged; active fixtures cleaned to 0 |

**15 PASS / 0 FAIL / 0 NOT_RUN**

Machine-readable: `results.json`. Raw run log: `verify-run.log`.
