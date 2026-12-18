# T10 — Customer field ownership matrix (§7)

Evidence class: **STATIC** (source contract) backed by **INTEGRATION** proofs referenced per row.

Sources read:

- Vendor contract: `src/domain/accounting/adapters/asan/asan-customer.ts` (`CustomerViewModel`), `asan-capabilities.ts` (`parties.fields`), `asan-wire-contract.ts`, `docs/architecture/goal-038/ASAN-DOMAIN-AND-WIRE-CONTRACT.md`.
- Inbound mapping: `src/services/accounting-party-identity.service.ts` (`partyCrmFields`, `partyProfileChanges`), `src/domain/accounting/party-profile.ts` (`SOURCE_FIELDS`, `mergeSourcePartyProfile`).
- Outbound mapping: `twenty-server/.../accounting-party-outbound.service.ts` (`buildPartyOutboundProfile`, `unsupportedOutboundFields`), Mock `mock-adapter.ts` (`createParty`, `updateParty`).

Documented Asan customer capability (`ASAN_CAPABILITIES.parties.fields`, contract version 2, identity `CUSTOMER_CODE`):

- readable: `code, fullName, mobile, nationalCode, legalNationalId, firstPhone, secondPhone, fax, economicCode, address, postalCode, accountGroup`
- writable: `fullName, mobile, nationalCode, legalNationalId, firstPhone, secondPhone, fax, economicCode, address, postalCode, accountGroup`
- create `POST Customers/postCustomer` (returns a result flag, **not** the code: `returnsAssignedCode: false`), update `POST Customers2/postCustomer` keyed by `PersonCode` (**full replacement**), read `GET CustomersNew/OneCustomer?CustomerCode=`.

T10 aligned the Mock customer write contract to exactly this writable list (`mock-profiles.ts`), so nothing proven on the Mock relies on a field a real vendor cannot store.

Legend: **R** = vendor read support, **W** = vendor write support, *n/a* = not in the documented vendor contract.

| Field | Native CRM source | Vendor field | R | W | Ownership | Null handling | Validation | Conflict handling | Sensitivity | Unsupported-field behaviour |
|---|---|---|---|---|---|---|---|---|---|---|
| CRM record ID | `person.id` / `company.id` | — | — | — | CRM; immutable | never null | UUID | link `internalPartyId` is never rewritten by a refresh; reverse mapping refused (`REVERSE_LINK_CONFLICT`) | low | never sent |
| Person/Company classification | object type (Person vs Company) | none (Asan has one customer entity, `ASAN_HAS_NO_COMPANY_ENTITY`) | — | — | CRM; explicit | unknown remote type ⇒ `PARTY_TYPE_UNKNOWN` | inferred only from documented identity length (10-digit national code vs 11-digit legal id), never from name, account nature (`PersonGender`), phone or address | mismatch ⇒ `PARTY_TYPE_MISMATCH` | low | listed as `partyType` in outbound `unsupported` (kept in CRM) |
| External customer ID | link `externalPartyId` | `PersonCode` | R | assigned by vendor (create with `PersonCode=0`) | accounting destination | must be a positive integer for any outbound UPDATE (`ACCOUNTING_PARTY_REMOTE_ID_INVALID`) | `^[1-9]\d*$`, never parsed to float | duplicate ⇒ `REVERSE_LINK_CONFLICT` / one live link per remote party | low | — |
| External customer code | link `externalCode` | `code` (read) | R | — | accounting destination | stored separately from ID | text, leading zeros kept | duplicate ⇒ `DUPLICATE_REMOTE_CODE` | low | display only; never used as stable identity |
| First / last name | `person.name.firstName/lastName` | `PersonFullName` (single field) | R | W | CRM on existing records | absent remote name never blanks CRM | trimmed; ≤200 chars (`ASAN_CUSTOMER_NAME_TOO_LONG`) | linking never edits; change only through explicit `updateProfile` with field list | personal | split is CRM-only: `nameSplit` reported unsupported; Mock clears stale split names on rename |
| Legal company name | `company.name` | `PersonFullName` | R | W | CRM on existing records | as above | as above | as above | low | — |
| National code (person) | `person.nationalCode` | `PersonNationalCode` | R | W | identity; CRM-owned once present | absent ⇒ not invented | 10 digits after Persian/Arabic/Latin digit normalization; leading zeros kept | duplicate remote ⇒ `NATIONAL_CODE_CONFLICT`; CRM hit ≠ suggested ⇒ conflict | personal identity | — |
| Legal national identifier (company) | `company.nationalCode` | `PersonNationalCode` (legal id carried in the same vendor field; capability lists `legalNationalId`) | R | W | identity | absent ⇒ not invented | 11 digits | duplicate ⇒ `LEGAL_ID_CONFLICT` (distinct from person code) | low | — |
| Economic code | `person/company.economicCode` | `PersonEcoCode` | R | W | identity attribute | absent ⇒ kept | digit-normalized | duplicate ⇒ `ECONOMIC_CODE_CONFLICT` | low | — |
| Registration number | `company.registrationNumber` | *n/a* | — | — | CRM | kept | text | — | low | reported in outbound `unsupported`; never sent |
| Mobile | `person.phones.primaryPhoneNumber`, `company.accountingMobile` | `PersonMobile` | R | W | CRM on existing records | absent ⇒ kept | Iranian mobile normalized (`normalizeIranMobile`), sent with leading `0` | shared mobile ⇒ `AMBIGUOUS_MOBILE` (review, never proof of duplicate) | personal | previous primary preserved in `additionalPhones` |
| Telephone | `accountingPhone` | `PersonFirstTell` | R | W | CRM on existing records | absent ⇒ vendor value carried | passed through as typed (no reformatting) | — | low | — |
| Secondary telephone | `accountingSecondPhone` | `PersonSecoundTell` | R | W | CRM on existing records | absent ⇒ vendor value carried | as typed | — | low | — |
| Fax | `accountingFax` | `PersonFax` | R | W | CRM on existing records | absent ⇒ vendor value carried | as typed | — | low | — |
| Email | `person.emails`, `company.accountingEmail` | *n/a* | — | — | CRM | kept | — | — | personal | reported in outbound `unsupported`; inbound adds to `additionalEmails` instead of replacing the primary |
| Address | `person.accountingAddress`, `company.address` | `PersonAddress` (single line) | R | W | CRM on existing records | absent ⇒ kept; composite parts merged, never wiped | street/city/state joined with `، ` outbound | profile change only through explicit field-scoped update | personal | — |
| Postal code | `…Address.addressPostcode` | `PersonPostalCode` | R | W | CRM on existing records | absent ⇒ vendor value carried | text; leading zeros preserved | — | low | — |
| Customer group | link `sourceProfile.accountGroup` | `PersonAccountGroup` | R | W (vendor-owned) | destination observation | carried from vendor on update | text | — | low | never overwritten by CRM (not mapped from any CRM field) |
| Account nature | — | `PersonGender` (byte, default 0) | R | W | destination | default 0 | 0–255 | never interpreted as gender/type | low | not sourced from CRM |
| Parent account / ledger codes | link `sourceProfile.generalLedgerCode/subsidiaryLedgerCode/detailLedgerCode` | ledger fields (read) | R | — | destination observation | kept | text | — | low | preserved by full-replacement merge (E09) |
| Accounting price-list/group reference | `_accountingConnection.priceGroupMappings` | — | — | — | existing T09 mapping | unchanged by T10 | — | — | low | untouched (preservation digest) |
| Settlement days | link `sourceProfile.settlementDays` | observation | R | — | destination observation | kept | — | — | restricted | not exposed in customer preview (dispatch projection) |
| Visitor/salesperson reference | — | — | — | — | T11 | — | — | — | — | not implemented (T11) |
| Credit / balance | link `sourceProfile.creditLimitExact`, finance reports | finance endpoints | R (finance authority) | — | restricted (T12) | — | — | — | **restricted** | stripped from party preview rows by `projectPartyPreview`; finance only behind `customer-finance` authority |

Unsupported vs unknown vs empty:

- *Unsupported* fields are named in the outbound preview `unsupported` list (`partyType`, `nameSplit`, `email`, `registrationNumber`) and are never transmitted (integration `G32…`: `unsupported: ["partyType","nameSplit","email"]`).
- *Unknown/unavailable* vendor values stay `null` and full replacement carries the current vendor value instead of blanking it (`updateParty`, `?? current`).
- *Empty* CRM values are omitted from the vendor payload (`withField`), so an update cannot erase a vendor value the CRM simply does not hold.

Proof references: E09 (`changed: remoteVersion, secondPhone`; preserved `accountingCode, generalLedgerCode, subsidiaryLedgerCode, detailLedgerCode, accountGroup, postalCode, fax, address`), G05/G24/G25 (explicit field-scoped profile update, stale refusals), G09/G10/G12 (link leaves CRM rows byte-identical).
