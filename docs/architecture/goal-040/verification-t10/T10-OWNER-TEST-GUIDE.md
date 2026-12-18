# T10 — Owner test guide (focused technical UAT)

This is the focused T10 handoff, not a numbered roadmap review (the canonical R04 review stays at the end of T12). Owner acceptance has **not** been claimed by the engineering run.

## Environment

- Origin: `http://localhost:3001` (single workspace, no subdomain; API on `localhost:3002`)
- Log in with «Continue with Email» and the prefilled owner credentials.
- Installed quotation app: `0.1.120`
- Default accounting connection: the active **Mock** connection (`PARTY_UAT` profile). No real Asan connection is called by any step below.

## URLs

| Surface | URL |
|---|---|
| Accounting settings → «مشتریان» | `http://localhost:3001/page/20c28688-fc16-42f8-a231-9d5735d1b2c2` then choose «مشتریان» in the left settings list |
| People list | `http://localhost:3001/objects/people` |
| Companies list | `http://localhost:3001/objects/companies` |
| Example linked Person (view only) | `http://localhost:3001/object/person/006b8f4c-c810-4204-b20e-ded880b3f184` → tab «اسناد حسابداری» (accounting code `UAT-000005`) |
| Example linked Company (view only) | `http://localhost:3001/object/company/7604867f-1335-4211-afb5-d62e447d1a18` → tab «اسناد حسابداری» (accounting code `UAT-000065`) |

The example records are existing owner records; open them to view the link card only. Use your own test customers for write steps.

## Scenarios

Create your own clearly named test customers (for example prefix `UAT-T10-`) for write scenarios and remove them yourself afterwards; the engineering suites never touch owner records.

1. **Search and filters** — on «مشتریان», type a code, name or national code and press «جست‌وجو». Check the type filters «اشخاص» / «شرکت‌ها» and the state filters «نیازمند انتخاب», «دارای تعارض», «شناسهٔ تکراری», «وصل‌شده». Paging and page size are at the bottom.
2. **Inbound create (Person and Company)** — select an accounting row with status «ثبت‌نشده در CRM», press «انتقال انتخاب‌شده‌ها (N)», confirm. The result panel lists «مشتری جدید در CRM» per row; the new record opens from People/Companies with the accounting code filled in.
3. **Inbound link to an existing customer** — on a row with «پیشنهاد اتصال به مشتری موجود» or «نیازمند انتخاب», press «انتخاب CRM», pick the record, confirm. CRM-owned fields of the existing record stay as they were.
4. **Cancel** — select rows, press «انتقال انتخاب‌شده‌ها (N)», then «لغو» in the dialog. Nothing is written and the selection is kept.
5. **Conflict** — rows with «شناسهٔ تکراری در حسابداری» or another conflict show the reason under the badge (for example «کد ملی با مشتری دیگری تعارض دارد.») and cannot be selected.
6. **Outbound create** — open your test Person or Company → «اسناد حسابداری» → «ارسال به حسابداری» → «پیش‌نمایش ارسال» → review the fields → «تأیید و ارسال». The card shows «ثبت مشتری تأیید شد» with the accounting code returned by the Mock.
7. **Outbound link to an existing accounting customer** — on a record whose national code already exists in accounting, the preview offers «اتصال به مشتری موجود» instead of creating a duplicate.
8. **Update a linked customer** — change the name of a linked test record, open the card, «ارسال به حسابداری» → «پیش‌نمایش ارسال» shows the current and new values, «تأیید و ارسال» updates the accounting record; fields CRM does not own are preserved.
9. **Operation status** — on the card press «مشاهده ارتباط حسابداری»; the «وضعیت عملیات» section lists the last customer operations (for example «ایجاد در حسابداری» with a successful state) and the linked accounting code.
10. **Limited role** — log in as `pilot.b@local.test`. On a Person assigned to that user the card is read-only with «ارسال، اتصال و به‌روزرسانی فقط برای نقش دارای مجوز تنظیمات حسابداری فعال است.»; on a record outside its assignment it shows «برای این عملیات دسترسی کافی ندارید.».
11. **Reload** — reload the settings page and the record page; links and states persist.
12. **Group result** — select several rows including one conflicting row and transfer; the result panel counts new customers, links and refusals separately and names the refused row.
13. **«انتقال همه»** — the confirmation announces the eligible count and the number needing manual review. Press «لغو» unless you intend to import every eligible accounting customer into CRM.

## What is out of scope (do not test as T10)

Salesperson/VisitorID mapping, issuer legal profile, seller authorization (T11); price-list recommendation by customer group, settlement terms, due dates, balance/credit/Cardex reports (T12).

## Reporting

For each scenario record PASS/FAIL with the record name and a screenshot. Report issues against T10 before T11 is authorized.
