# R01 owner UAT results

- HEAD: `f685807d99d75b6a398cd0026cd0a72cfaa5be7f`
- Finished: 2026-12-07T13:22:02.013Z
- PASS: 6 / FAIL: 2
- Preview: http://glorious-aqua-whale.localhost:3001

- **R01-53273**: PASS — `{"sourceHasVector":true,"unitTests":"vitest money 21/21 + jest draft-totals 14/14 (gate)"}`
- **R01-catalog-paging**: FAIL — `{"error":"locator.evaluate: Timeout 30000ms exceeded.\nCall log:\n  - waiting for locator('.qd-form:visible [role=\"listbox\"]').first()\n","serializeEventUnit":"serializeEvent.test.ts includes scrollbar+wheel geometry forward (18/18 gate)","loadMoreSource":true}`
- **R01-person-save**: PASS — `{"quotationId":"7adf00d8-488e-4924-98d3-dba4e30f6ac3","http":201,"title":"R01-P-1796649553647"}`
- **R01-person-register-no-reload**: FAIL — `{"quotationId":"7adf00d8-488e-4924-98d3-dba4e30f6ac3","dbOk":true,"noFullReload":true,"panelShowed":false,"titleVisible":false,"personTitle":"R01-P-1796649553647","urlBeforeSave":"http://glorious-aqua-whale.localhost:3001/object/person/2da25004-f99c-4202-a6c3-6d94c170bebb","urlAf`
- **R01-company-save**: PASS — `{"quotationId":"ed060aec-9a96-48ff-9ea9-f5de73cd9273","http":201,"title":"R01-C-1796649595144"}`
- **R01-company-register-no-reload**: PASS — `{"quotationId":"ed060aec-9a96-48ff-9ea9-f5de73cd9273","dbOk":true,"noFullReload":true,"panelShowed":false,"titleVisible":true,"companyTitle":"R01-C-1796649595144","urlBeforeSave":"http://glorious-aqua-whale.localhost:3001/object/company/ef8afc3e-a4e7-46e6-89a0-4dd1b9f00db8","urlA`
- **R01-reload-wording**: PASS — `{"sourceHits":[{"file":"packages/twenty-apps/internal/quotation/src/components/accounting-documents.tsx","hasCanonical":true,"hasLegacy":false},{"file":"packages/twenty-apps/internal/quotation/src/components/quotation-lifecycle-panel.tsx","hasCanonical":true,"hasLegacy":false},{"`
- **R01-issuer-guide**: PASS — `{"personFormHint":true,"personFormLabel":true,"labelVisible":true,"hintVisible":true,"error":"locator.waitFor: Timeout 45000ms exceeded.\nCall log:\n  - waiting for locator('.qd-form').first()\n"}`
