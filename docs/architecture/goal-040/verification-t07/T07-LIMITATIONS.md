# T07 — Remaining limitations

1. **R02 owner UAT** is not claimed. Owner test guide is prepared; do not treat this commit as owner acceptance.
2. **Architect acceptance** is pending (`STOP_FOR_ARCHITECT_REVIEW`).
3. **PriceList selector filters to active IRR lists** for this workspace commercial path; USD lists remain available in CRM but are not offered as mapping destinations here (explicit, not inferred currency conversion).
4. **Dataset binding** may be null until F07/dataset attestation is confirmed; mappings still scope to the connection and stored adapterVersion.
5. **Edge browser**: Edge was launched against `http://localhost:3001/objects/people` (`logs/edge-launch.txt`). Primary interactive matrix captured in Chromium/Cursor browser; operator should spot-check Edge session restoration locally.
6. **T08/T09 not started** — catalog transfer and stock views remain future work.
7. Historical Goal 040 phase ledger entries above T06 remain as previously recorded; this task only advances T07 development closure.
