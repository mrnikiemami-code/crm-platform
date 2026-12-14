# NATIVE-UPSTREAM-COMPATIBILITY

Amendment gates N01–N10.

## Policy

Twenty remains upstream. Quotation-specific rules live in the quotation application/module. Core patches are allowed only when the native side-panel TEXT path is the only product create/edit surface for quotation metadata objects.

## Core files touched (architect + this closure)

### 1. Record creation settlement

| Item | Detail |
|------|--------|
| Files | `RecordCreationFormProvider.tsx`, `RecordCreationFormContext.ts`, `SidePanelRecordCreationFormPage.tsx`, `useCreateNewRecord.ts`, `useCreateOneRecord.ts`, `RecordCreationFlow.stories.tsx` |
| Upstream behavior | Side-panel create settles a draft via shared provider and native `createOneRecord` |
| Proven defect | Closing/unlocking before confirmed persistence; silent failures; aggregate refresh could poison create result |
| Why unavoidable | Shared native create form is the product path for company/person **and** quotation objects |
| Alternatives | Quotation-only front component create forms — rejected (duplicates native CRM UX, splits settlement) |
| Final change | Sync settle lock; await mutation; toast via existing `useToast`; keep draft on failure; ignore aggregate refresh errors after committed create |
| Regression | Native company create PASS; RecordCreationFlow stories; catalog/price-list create PASS |
| Upgrade impact | Rebase carefully on Twenty side-panel create changes |

### 2. Exact monetary + currency select

| Item | Detail |
|------|--------|
| Files | `financialTextField.ts`, `FinancialRecordFieldInputs.tsx`, `FinancialTextFieldInput.tsx`, `RecordFormFieldInputs.tsx`, `FieldInput.tsx`, `useRecordFormFieldMetadataItems.ts`, `TextFieldDisplay.tsx` (pre-existing display helper) |
| Upstream behavior | Generic TEXT inputs for metadata TEXT fields |
| Proven defect | Persian digit/grouping UX missing; manual ISO currency entry; silent invalid drafts |
| Why unavoidable | Catalog/price-list/price have no quotation front-component create editor; native side panel + inline TEXT edit are the only surfaces |
| Alternatives | Metadata widget type; quotation-owned create forms — deferred (larger platform change) |
| Final change | Thin object/field-name map → reusable exact-amount editor + `quotationCurrency` Select; server remains source of truth for canonicalization |
| Regression | `financialTextField.test.ts`; browser catalog/price-list create |
| Upgrade impact | Prefer migrating to a metadata field widget flag to remove hard-coded object names |

### 3. Quotation module (preferred boundary)

ARCH-01…08 changes are confined to:

- `accounting-connection-authority.service.ts`
- `price-tier-mapping.util.ts`
- `quotation-ui.controller.ts`
- quotation app accounting UI components
- price-list policy (Persian/Arabic digits)

No second persistence engine.

## N-gate summary

| Gate | Result |
|------|--------|
| N01 Native person creation | Deferred to owner matrix if not re-run this session; company path proves settlement (see N02) |
| N02 Native company creation | PASS |
| N03 Native record editing | PASS (catalog/list open after create; financial inline editor retained) |
| N04 Native mutation/cache | PASS — Apollo `useCreateOneRecord` unchanged in role |
| N05 Permissions/RLS | PASS — write guards + `unionOf` on mapping reads; not weakened |
| N06 Native notifications | PASS — `useToast` / `getToastOptionsFromError` |
| N07 No parallel persistence | PASS |
| N08 No unnecessary core mods | PASS with documented minimal financial hooks |
| N09 Quotation isolation | PASS for ARCH; financial UX still thin-core-mapped (documented) |
| N10 This document | PASS |
