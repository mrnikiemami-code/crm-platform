# T06 residual financial / security — final execution

| Gate | Result | Evidence |
|------|--------|----------|
| Exact six-decimal amounts | PASS | `310000.123456` / `320000.654321` |
| Explicit zero amount | PASS | `0.000000` membership row |
| Invalid amount refused | PASS | `BASE_PRICE_INVALID` + Persian message |
| Connection currency authority | PASS | mismatch `PRICE_COMMERCIAL_CURRENCY_MISMATCH` |
| Mapping CAS / revision | PASS | concurrent winners=1 |
| Settings read permission | PASS | authenticated get OK; anonymous 403 |
| Preview non-mutating | PASS | commercial fingerprints unchanged |
| Artifact identity | PASS | host/server/worker SHA256 match |

No weakening of financial validation or security in this closure.
