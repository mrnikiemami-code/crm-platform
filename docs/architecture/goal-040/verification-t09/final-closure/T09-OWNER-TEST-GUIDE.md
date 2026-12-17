# T09 Owner Test Guide (R03)

Runtime: **http://localhost:3001** (API http://localhost:3002)

## Suggested owner checks

1. Login at `http://localhost:3001` — stay on localhost (no subdomain hop).
2. Open price list `http://localhost:3001/object/priceList/bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f` — full-width members panel, compact rows, save toast.
3. Accounting settings — Mock connection inbound catalog transfer:
   - Explicit draft selection required for price transfer.
   - Preview shows additions/updates/missing before confirm.
4. Confirm historical IRR-DEFAULT and issued quotations look unchanged.
5. Optional Mock outbound only if outbound switches remain enabled for Dev UAT.

Owner decision is required for R03 acceptance. Technical pack is ready.
