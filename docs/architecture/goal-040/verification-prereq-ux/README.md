# Prerequisite UX fix — units tab, dialogs, currency code

Reported by Dev UAT: a dialog that would not close, dead-ish footer buttons,
a filled disc painted on the row-menu trigger, the label «بازخوانی», a units tab
that did not match the other accounting tabs, and a currency accounting code
that could not be edited.

## What changed

| Symptom | Cause | Fix |
| --- | --- | --- |
| Dialog ignores Escape and backdrop | The dialog lives inside the front-component worker; its click and key handlers never see host events | Host `NativeActionBoundary` re-activates every press on the next task and forwards host Escape to `button.fs-dialog-close` |
| Footer buttons work intermittently | Same boundary, only row menus had a press bridge | Every dialog control is now inside the boundary |
| Solid disc on the three-dot trigger | `:focus` rule painted a ring after a mouse press | `:focus:not(:focus-visible)` clears it; `:focus-visible` keeps keyboard access |
| «بازخوانی» wording | Inconsistent label | Renamed to «بارگزاری مجدد» on every prerequisite tab |
| Units tab unlike tax / rounding | Bare HTML table with loose buttons | Rebuilt as `UnitLedger` (badges, accounting-code chip, catalog count), all row actions inside `RowMenu` |
| Ugly unit dialog | Legacy inline form | Shared `FINANCIAL_FORM_CSS` fields, name validation, explicit active toggle |
| Currency code not editable | Only a kebab with no label | Labelled «ویرایش» control and a dialog that states the ISO code is fixed and only the accounting code is editable |

## Verification

Source gates (before the build):

- quotation Vitest: 883 passed
- `NativeRowMenuBoundary` Jest: 10 passed
- `tsgo --noEmit` clean for quotation and `twenty-front`
- oxlint: 0 errors / 0 warnings

Artifact gates (after deployment):

- image `twenty-dev/crm129:2672d35f98037035b40ebbace7b8a5a159f93fe2`,
  revision label matches `2672d35f98`, `healthz=200`
- only Dev `twenty-server-1` / `twenty-worker-1` recreated on `:3002`; Intranet,
  database and Redis untouched
- `twenty app apply -r dev-crm129 --no-delete`: 0 add / 18 change / 0 destroy,
  45 files uploaded
- built bundle carries the new ledger classes (`ul-register`, `ul-row`), the
  row-menu classes and the «بارگزاری مجدد» label
- host bundle carries `twenty-native-action-boundary`

Logs: `image-build-2672d35f.log`, `deploy-2672d35f.log`,
`app-build-2672d35f.log`, `app-apply-2672d35f.log`.
