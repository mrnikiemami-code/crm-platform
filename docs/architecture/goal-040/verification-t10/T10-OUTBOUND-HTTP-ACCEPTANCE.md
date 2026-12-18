# T10 — Outbound HTTP acceptance (B01–B06, E03, E09)

Evidence class: **INTEGRATION** — same run as T10-INBOUND-HTTP-ACCEPTANCE (`integration/t10-party-integration-1797577952301.json`; re-executed 28/28 PASS on the final app 0.1.120 as `integration/t10-party-integration-1797581833673.json`). Every outbound write goes to the Mock adapter only; the remote state is read back independently from the Mock durable document and through `preview-party-push`.

| ID | Requirement | Method | Expected | Actual | Status |
|---|---|---|---|---|---|
| B01 / G32 / G40 / G41 / G42 / G43 | Create natural person: preview → confirm → durable claim → Mock create → independent readback → link + ledger | `accounting-outbound-preview-party-push` then `…-execute-party-push` with the preview fingerprint | integer vendor id distinct from the success flag; link persisted; actor recorded | `externalPartyId 1124691076`, `externalCode 1124691076`, `remoteVersion mock-party-1124691076-v1`, ledger actor `027d9706-…`; `unsupported: partyType, nameSplit, email` | PASS |
| B02 / G33 | Create legal entity | same for a Company | Company sent as company (11-digit legal id), never as a person | `externalPartyId 1210187760` | PASS |
| B03 / G34 / G35 / E03 | Link to an existing remote Person and Company | outbound preview returns `blockedCode ASAN_CUSTOMER_ALREADY_EXISTS` + candidates; link through `apply-parties` explicit target | one mapping each, no remote creation | candidates `77523040`, `77523041`, `vendorCopiesAdded 0`, next preview mode `UPDATE` | PASS |
| B04 / G36 / G37 | Update linked Person and Company with reviewed remote version | UPDATE push after preview | new remote version | person `mock-party-1124691076-v1-u`, company `mock-party-1210187760-v1-u` | PASS |
| G46 / C05 | Repeated identical successful request | execute again with the same fingerprint | already-completed result, no second remote customer or link | `replay: alreadyCompleted` | PASS |
| B05 / E09 / G38 | Full replacement preserves every non-target field | seed remote record with remote-only fields, change one CRM field, push, read back every field | only target changes | changed `remoteVersion, secondPhone`; preserved `accountingCode, generalLedgerCode, subsidiaryLedgerCode, detailLedgerCode, accountGroup, postalCode, fax, address` | PASS |
| G39 | Unsupported CRM fields never transmitted | Mock stores only Asan-writable fields; preview lists unsupported | email/registration number/split names absent remotely | `unsupported` list in preview; Mock record has no email | PASS |
| B06 | Preview content and binding | preview payload fields: `mode, partyType, internalPartyId, connectionId, adapterId, externalPartyId, externalCode, expectedRemoteVersion, fullName, fingerprint, canExecute, blockedCode, changes, preserved, candidates, unsupportedFields, openOperation` | stale preview refused | `G47 ACCOUNTING_PARTY_PREVIEW_STALE` (changed CRM), `CONFLICT_REMOTE_CHANGED` (changed remote), `ACCOUNTING_PARTY_PREVIEW_STALE` (changed dataset binding) | PASS |
| §12 identity readback | Never read a success flag as the code | worker reads the created customer back; server requires `^[1-9]\d*$`, type, profile identity, version | unconfirmed ⇒ not success | E07/E08 `ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED` (see T10-RETRY-RECONCILIATION) | PASS |

Vendor identity rule: a link whose `externalPartyId` is not a positive integer (e.g. the synthetic `UAT-000001` fixture ids) is refused before any worker call (`ACCOUNTING_PARTY_REMOTE_ID_INVALID`, server spec). Production validation was not weakened; the Mock was corrected to assign integer ids above 100 (Asan `PersonCode` semantics).

No live Asan call: all fixture connections use adapter `mock`; `nonMockOperationsThisRun: 0` (G56).
