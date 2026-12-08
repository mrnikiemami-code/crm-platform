# T05 final execution acceptance

| ID | Result | Evidence |
| --- | --- | --- |
| T05-01 | PASS | Matching tip image/revision; membership DI wired; reused focused tests + front typecheck PASS |
| T05-02 | PASS | Create wholesale/rep lists, reload code, duplicate `PRICE_LIST_CODE_DUPLICATE` |
| T05-03 | PASS | Same item `2500000.000000` vs `12.345678`; base price NULL |
| T05-04 | PASS | Candidates pageSize 20, pages 1≠2, SKU search `AB-120/7` |
| T05-05 | PASS | Stale `PRICE_MEMBER_STALE`; exact amount/dates; overlap/reversed refused; adjacent OK |
| T05-06 | PASS | Soft-remove member; catalog + other list price + seals intact |
| T05-07 | PASS | Bad currency; inactive/uncoded unavailable; app-token denied; bulk/destroy unsafe; limited refused |
| T05-08 | PASS | Duplicate-code race one winner; overlap membership one winner; independent lists OK |
| T05-09 | PASS | Legacy digests unchanged; defaults NULL/true/NULL/NULL; fixtures soft-deleted extras only |
| T05-10 | PASS | RTL screenshots + membership panel; Persian digits; LTR smoke |

**10 PASS / 0 FAIL / 0 NOT_RUN**
