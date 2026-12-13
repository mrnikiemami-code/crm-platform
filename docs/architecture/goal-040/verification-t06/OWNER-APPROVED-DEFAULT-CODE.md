# Owner-approved legacy default price-list code

Owner explicitly approved permanent code assignment on 2026-12-13: "کد چرا ندارد مشکلی ندارد اضافه شود". Existing DEV list b2ab658c-7972-4a81-9ae8-3e38cbd93ff2 was created before code became required; the exact creation history has not been verified. Assign IRR-DEFAULT once, through native signed GraphQL updatePriceList, no SQL write. Existing code immutability and uniqueness across deleted records remain enforced. No change to default flag, name, currency, prices, membership, or prior evidence.

Run from repository root on existing feat/crm129-g040-fast-dev after FF:
node docs/architecture/goal-040/verification-t06/closure-tools/assign-default-code.cjs

Then run readiness.cjs once with corrected Nx/Jest commands. Capture evidence and exit status. Establish new preservation baseline after approved configuration change. Do not run old acceptance harness; complete owned-fixture import race harness is still pending architect verification. Do not claim acceptance or start T07. Preserve preview, no SDK, no new infra. Commit/push evidence only.
