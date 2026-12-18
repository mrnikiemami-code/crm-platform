# T10 — Identity normalization and conflict matrix (§8, §9, D04)

Matching authority (reused, extended compatibly): `src/services/accounting-party-identity.service.ts` (`resolvePartyIdentity`, `classifyPartyRow`, `loadReverseLinks`) on top of `src/domain/accounting/import-plan.ts` (`planPartyImport`). Final authority on write: `AccountingPartyApplyService` (server), which re-checks every identity inside the per-row transaction under the shared identity locks.

## Normalization (§8)

| Rule | Implementation | Proof |
|---|---|---|
| Persian / Arabic / Latin digits | `normalizeNationalCode`, `normalizeEconomicCode`, `normalizeIranMobile` (digit folding before validation) | app unit tests `accounting-party-identity.service.test.ts` |
| Leading zeros kept | identities are strings end to end; Asan phones passed "as typed" (`withField`) | E09 / field matrix; national code `0012345678` fixtures |
| Mobile representations | `normalizeIranMobile` → 10-digit `9xxxxxxxxx`; sent as `0` + mobile | outbound profile `mobile: '0' + phone` |
| Trim surrounding whitespace | `text()` / `trim()` in every mapper | unit tests |
| National code vs legal id vs economic code kept distinct | person 10 digits, company 11 digits; economic code separate field and separate conflict reason | A01 `dupNat`/`dupLegal`/`dupEco` |
| External ID vs external code | link `externalPartyId` and `externalCode` are separate columns; UI shows `code (id)` when they differ | browser W01/W09 |
| No float conversion | only regex checks (`^[1-9]\d*$`) and `Number.isSafeInteger` on Mock id generation; ids stored as text | outbound `VENDOR_CUSTOMER_ID` guard |
| No legal-type inference from name/nature/phone/address | type comes from the CRM object or from the documented identity length only; `PersonGender` is never read as a type | A01 `unknown → PARTY_TYPE_UNKNOWN` |
| Display labels never identities | stable ids `uuidFrom(sha256('quotation/accounting-customer:' + [connectionId, externalPartyId]))` | integration fixture tracking |
| No invented identifier | absent national code stays null (`IDENTITY_MISSING` when neither code nor mobile/ID) | unit tests |
| Invalid identity never rewritten into a valid one | invalid national code ⇒ outbound profile `null` ⇒ refusal | unit tests |

## Decisions and conflicts (§9)

Identity scope of every decision: workspace (ORM workspace context) × accounting connection (`connectionId`) × remote identity (`externalPartyId`) × CRM object type × CRM record id.

| Operational state | Decision / code (backend) | Persian message (UI, `errors.ts` / `partyReasonMessage`) | Write allowed? | Evidence |
|---|---|---|---|---|
| New customer eligible for creation | `NEEDS_CRM_RECORD` (`autoEligible`) | «ثبت‌نشده در CRM» | create after explicit confirmation | A01 `p1`, `c1`; browser W02/W03 |
| Existing customer eligible for linking | `LINK_SUGGESTED` | «پیشنهاد اتصال به مشتری موجود» | link after explicit confirmation | A01 `pLink`, `cLink`; W04 |
| Already linked and synchronized | `IN_SYNC` → apply returns `UNCHANGED:ALREADY_SUCCEEDED` | «وصل شده و هم‌خوان است»؛ نتیجهٔ انتقال: «بدون تغییر» | none | G29 |
| Linked but changed remotely | `REMOTE_CHANGED`, `changeKind: REMOTE_VERSION` | «در حسابداری تغییر کرده» | link version refresh only (`LINK_UPDATED`) | G11 |
| Changed CRM profile | `changeKind: PROFILE_DIFFERS`, `profileChanges[]` before/after | دکمهٔ «بررسی تغییرات» با جدول قبل/بعد | only explicit field-scoped `updateProfile` | G05 |
| Multiple matching candidates | `AMBIGUOUS_CRM_MATCH` | «چند مشتری متناظر؛ انتخاب لازم است» | refused | unit tests |
| Duplicate external identity | `REVERSE_LINK_CONFLICT` | «مشتری قبلاً به رکورد دیگری متصل شده است.» | refused | E04 `duplicateExternalIdentity` |
| Duplicate remote customer code | `DUPLICATE_REMOTE_CODE` | «کد مشتری تکراری است.» | refused | A01 `dupCode`, E04, W06 |
| Conflicting national code | `NATIONAL_CODE_CONFLICT` | «کد ملی با مشتری دیگری تعارض دارد.» | refused | A01 `dupNat`, E04 |
| Conflicting legal identifier | `LEGAL_ID_CONFLICT` | «شناسه ملی با شرکت دیگری تعارض دارد.» | refused | A01 `dupLegal`, E04 |
| Conflicting economic code | `ECONOMIC_CODE_CONFLICT` | «کد اقتصادی با مشتری دیگری تعارض دارد.» | refused | A01 `dupEco`, E04 |
| Ambiguous mobile | `AMBIGUOUS_MOBILE` | «شماره همراه دارای چند مشتری متناظر است.» | refused (review) | A01 `dupMob`, E04 |
| Conflicting external customer code | `DUPLICATE_REMOTE_CODE` / `ASAN_CUSTOMER_ALREADY_EXISTS` (outbound) | «کد مشتری تکراری است.» | refused; existing vendor customer offered for linking | E03 |
| Reverse mapping conflict | `REVERSE_LINK_CONFLICT` (preview reverse-link index + server check in tx) | «مشتری قبلاً به رکورد دیگری متصل شده است.» | refused | E04 `reverseLink`, E06 competing claims |
| Type mismatch | `PARTY_TYPE_MISMATCH` | «نوع مشتری مبدأ و مقصد یکسان نیست.» | refused | E04 `typeMismatch` |
| Unknown legal type | `PARTY_TYPE_UNKNOWN` | «نوع مشتری مشخص نیست.» | refused | A01 `unknown`, E04 |
| Deleted CRM target | `CRM_CUSTOMER_DELETED` | «مشتری CRM متصل حذف شده است؛ ابتدا وضعیت آن را در CRM بررسی کنید.» | refused; never revived | A01 `deletedMatch`, E04, W14 stale row |
| Deleted/retired mapping | `ACCOUNTING_PARTY_MAPPING_DELETED` | «مشتری CRM متصل حذف شده است؛ ابتدا وضعیت آن را در CRM بررسی کنید.» | refused; tombstone kept | E04 `tombstone` |
| Deleted or unavailable remote customer | planner re-reads the destination: absent remote ⇒ `INVALID_INPUT` ("Destination customer is missing", `accounting-import.service.ts`); outbound UPDATE on a missing vendor record ⇒ readback refusal | generic invalid-input message | refused | STATIC (planner source) + app unit tests; no dedicated integration scenario |
| Stale mapping | `LINKED_TARGET_MISMATCH` | «ارتباط موجود این مشتری با رکورد CRM هم‌خوان نیست…» | refused | unit tests |
| Stale remote version | `ACCOUNTING_PARTY_REMOTE_STALE` (inbound), `CONFLICT_REMOTE_CHANGED` (outbound) | «اطلاعات مشتری پس از پیش‌نمایش تغییر کرده است.» | refused | G25, G47 |
| Stale CRM version | `ACCOUNTING_PARTY_CRM_STALE` | same | refused | G24 |
| Unconfirmed remote result | `ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED` | «نتیجه ثبت در حسابداری تأیید نشده است.» | no success recorded | E07, E08 |
| Replay before reconciliation | `ACCOUNTING_PARTY_REPLAY_BLOCKED` | «ارسال مجدد تا تعیین وضعیت مجاز نیست.» | refused | E07, E08 |

Invariants enforced:

- A candidate suggestion is never permission: every write needs an explicit selection plus confirmation; the server re-derives the plan and refuses any selection whose plan row changed (`ACCOUNTING_PARTY_PLAN_STALE`).
- No automatic merge: two CRM hits produce a conflict, never a merge (`exact.length > 1 ⇒ CONFLICT`).
- A Person is never linked to a Company identity (`PARTY_TYPE_MISMATCH`), even when an identifier or name matches.
