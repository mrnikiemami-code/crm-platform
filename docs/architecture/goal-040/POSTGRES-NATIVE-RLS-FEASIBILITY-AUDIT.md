# ممیزی امکان‌سنجی PostgreSQL Native RLS در Twenty

**FINAL STATUS: `STOP_FOR_ARCHITECT_POSTGRES_RLS_REVIEW`**

| مورد | مقدار |
|---|---|
| Repository | `mrnikiemami-code/crm-platform` |
| Branch | `feat/crm129-g040-fast-dev` |
| Baseline | `57ab6d14ca32767cd949633a047b1d0c6be4b7fe` |
| نوع کار | ممیزی فقط-خواندنی سورس به‌همراه چند کوئری فقط-خواندنی روی دیتابیس Dev (`pg_roles`، `pg_class`، `pg_constraint`، `pg_proc`) |

**محدوده:** هیچ تغییری در سورس، دیتابیس، EPI، نقش‌ها یا کاربران داده نشد. Build، نصب، تست و T19 هم انجام نشد. مسیر فایل‌ها نسبت به `packages/twenty-server/src/` است، مگر آنکه با `packages/twenty-front/` شروع شود.

**برچسب شواهد:**
- **[سورس]** در کد دیده شده است.
- **[DB]** با کوئری فقط-خواندنی روی Dev دیده شده است.
- **[تخمین]** تحلیل معماری است و بنچمارک نشده.
- **[PG]** رفتار مستند PostgreSQL است و در این پروژه آزموده نشده.

---

## ۱. نتیجه امکان‌سنجی (خلاصه)

1. **از نظر فنی ممکن است و به بازنویسی گسترده زیرساخت اتصال نیاز ندارد.** همه کوئری‌های داده workspace از دو کلاس اجراکننده کوچک عبور می‌کنند (`PoolQueryExecutor` و `ClientQueryExecutor`). هویت کاربر هم همان‌جا در `WorkspaceDataSource` در دسترس است.
2. **اما سه پیش‌نیاز سنگین دارد که با اولویت‌های مالک در تضاد است:**
   - **(الف) تفکیک نقش دیتابیس.** همه اتصال‌ها امروز با نقش `postgres` برقرار می‌شوند که Superuser است و `BYPASSRLS` دارد [DB]. Superuser همیشه RLS را نادیده می‌گیرد [PG]. پس باید یک نقش اجرایی بدون این امتیازها ساخته شود، با GRANT روی همه schemaها و `DEFAULT PRIVILEGES` برای جداول آینده.
   - **(ب) تراکنش برای هر کوئری.** کوئری‌های عادی امروز به‌صورت autocommit با یک `pool.query` اجرا می‌شوند. `set_config(..., true)` فقط داخل تراکنش معتبر است، پس هر کوئری عادی **۲ رفت‌وبرگشت اضافه** پیدا می‌کند: `BEGIN` به‌همراه `set_config`، و `COMMIT`.
   - **(ج) ریسک عملکرد جستجو.** عملگرهای `ILIKE` (`texticlike`) و `@@` (`ts_match_vq`) در این دیتابیس leakproof نیستند [DB]. در حضور RLS، شرط‌های غیر leakproof کاربر نمی‌توانند قبل از سیاست امنیتی یا به‌عنوان شرط ایندکس اجرا شوند [PG]. در نتیجه ایندکس GIN جستجو ممکن است عملاً بی‌اثر شود (باید بنچمارک شود).
3. **RLS مسیرهای دور زدن شناسایی‌شده را خودکار نمی‌بندد.** چهار مسیر S1 تا S4 در ممیزی قبلی با `shouldBypassPermissionChecks` یا system context اجرا می‌شوند. در طرح RLS هم این مسیرها باید با هویت سیستمی، یعنی نقش یا flag بایپس، اجرا شوند تا ۲۸۷ مورد استفاده بایپس سیستم نشکنند. پس همان اصلاح برنامه‌ای قبلی لازم است.
4. **تصمیم پیشنهادی: NO-GO برای جایگزینی EPI با PostgreSQL RLS در این مرحله.** GO برای ادامه EPI (همان الگوی لایه برنامه که Twenty برای RLS خود استفاده می‌کند) به‌همراه اصلاحات ممیزی قبلی. RLS پایگاه‌داده فقط به‌عنوان لایه دفاع دوم و پس از بنچمارک، گزینه آینده است. جزئیات در بخش ۱۰ آمده است.

---

## ۲. مدیریت اتصالات PostgreSQL

### ۲.۱ ساختار فعلی [سورس]

| جزء | رفتار | فایل و خط |
|---|---|---|
| Pool داده workspace | یک `pg.Pool` اصلی برای هر process (server و worker جدا)، به‌علاوه Pool اختیاری replica، هر دو از `PG_DATABASE_URL` یا `PG_DATABASE_REPLICA_URL`. برای همه workspaceها و کاربران مشترک است. | `engine/twenty-orm/datasource/workspace-data-source.service.ts:58-86,136-164` |
| ساخت DataSource برای هر درخواست | `getDataSource()` با `authContext` و نقش‌ها از AsyncLocalStorage، یک `WorkspaceDataSource` سبک می‌سازد. | همان فایل `:88-108`؛ `engine/twenty-orm/storage/orm-workspace-context.storage.ts:36-60` |
| کوئری بدون تراکنش | هر عبارت یک `pool.query` مستقل است. اتصال‌های پشت‌سرهم یک درخواست **الزاماً یکسان نیستند**. | `engine/twenty-orm/executor/pool-query-executor.ts:14-27`؛ `engine/twenty-orm/datasource/workspace-data-source.ts:60-72` |
| تراکنش | یک client ثابت با `BEGIN`/`COMMIT`/`ROLLBACK`. در خطای ROLLBACK، اتصال نابود می‌شود. | `engine/twenty-orm/datasource/utils/run-in-rollback-safe-transaction.util.ts:16-47`؛ `engine/twenty-orm/executor/client-query-executor.ts:14-27`؛ `workspace-data-source.ts:74-149` |
| تزریق نقش و بایپس | `buildRepositoryForObjectMetadataId` سه چیز را به repository می‌دهد: `authContext`، `rolePermissionConfig` و `shouldBypassPermissionChecks`. این **نقطه مشترک انتقال هویت** است. | `workspace-data-source.ts:186-250` |
| سابقه `set_config` محلی | جستجو همین الان `SELECT set_config('statement_timeout', $1, true)` را داخل `runInWorkspaceTransaction` اجرا می‌کند. یعنی GUC محدود به تراکنش روی همین اجراکننده کار می‌کند. | `engine/core-modules/search/services/search.service.ts:405-410` |
| DataSourceهای دیگر | DataSource هسته (TypeORM) و raw datasource هم با همان `PG_DATABASE_URL` کار می‌کنند. Runner مهاجرت متادیتا DDL را با TypeORM `queryRunner` و `SET LOCAL lock_timeout` اجرا می‌کند. | `database/typeorm/core/core.datasource.ts:41`؛ `database/typeorm/raw/raw.datasource.ts:9`؛ `engine/workspace-manager/workspace-migration/workspace-migration-runner/services/workspace-migration-runner.service.ts:342-359` |

### ۲.۲ وضعیت دیتابیس Dev [DB]

| بررسی | نتیجه |
|---|---|
| نقش اتصال | `postgres`، با `rolsuper = true` و `rolbypassrls = true`. نقش دیگری وجود ندارد. |
| مالک جداول workspace | `postgres` برای همه ۲۰۳ جدول در ۴ schema |
| RLS فعال یا FORCE | ۰ جدول |
| Policy | ۰ |
| `max_connections` | ۱۰۰ |
| نسخه | PostgreSQL 16.15 |

نتیجه: با پیکربندی فعلی، هر Policy که ساخته شود **بی‌اثر** است [PG: superuser و BYPASSRLS همیشه RLS را رد می‌کنند].

### ۲.۳ پاسخ به پرسش‌ها

| پرسش | پاسخ |
|---|---|
| نقطه مشترک انتقال هویت؟ | **بله.** `WorkspaceDataSource.buildRepositoryForObjectMetadataId` و `transaction()` (`workspace-data-source.ts:74-250`). اجراکننده‌ها فقط ۳ فایل‌اند: `pool-query-executor.ts`، `client-query-executor.ts` و `types/query-executor.type.ts`. |
| `SET LOCAL` یا `set_config` محلی ممکن است؟ | **بله، فقط داخل تراکنش.** مسیر `ClientQueryExecutor` آماده است. مسیر `PoolQueryExecutor` باید به «اتصال اختصاصی، سپس `BEGIN` به‌همراه `set_config`، سپس عبارت، سپس `COMMIT`» تبدیل شود. |
| همه کوئری‌های یک درخواست روی یک اتصال؟ | **خیر** (فقط داخل `transaction()`). برای RLS لازم هم نیست: کافی است هر عبارت یا تراکنش، هویت را خودش ست کند. |
| تفکیک اتصال اجرایی از مدیریتی | DataSource هسته و runner مهاجرت باید با نقش مالک بمانند. فقط Pool داده workspace به نقش اجرایی برود: یک متغیر جدید، مثلاً `PG_DATABASE_RUNTIME_URL`، در `workspace-data-source.service.ts:59-64,73-78`. مسیرهای بایپس باید یا روی Pool دوم با نقش مالک بروند، یا با GUC مخصوص بایپس اجرا شوند (بخش ۶). |
| جعل یا نشت هویت | با `set_config(..., true)`: مقدار در COMMIT یا ROLLBACK پاک می‌شود و نشت بین درخواست‌ها رخ نمی‌دهد [PG]. جعل فقط با اجرای SQL دلخواه روی همان اتصال ممکن است. این کار در کد برنامه آزاد است (`executeRawQuery` در ۲۴ فایل)، پس GUC همان سطح اعتماد کد برنامه را دارد. نبود GUC باید به deny منجر شود: `current_setting('app.x', true)` مقدار NULL برمی‌گرداند. ریسک جانبی: `setWorkspaceContext` از `enterWith` استفاده می‌کند (`orm-workspace-context.storage.ts:58-60`). مطمئن نیستیم ممکن است context به ادامه async دیگری نشت کند یا نه؛ این **شکاف اثبات** است. |
| Superuser، BYPASSRLS و FORCE | امروز Superuser است، پس RLS بی‌اثر است. پس از تفکیک: نقش اجرایی `NOSUPERUSER NOBYPASSRLS`، و برای هر جدول مشمول `ENABLE` و `FORCE ROW LEVEL SECURITY`. یک assertion هم هنگام شروع لازم است: اگر Pool اجرایی superuser یا bypassrls بود، سرور بالا نیاید. |

### ۲.۴ نقاط تغییر اتصال (دقیق)

| # | فایل | تغییر |
|---|---|---|
| 1 | `engine/twenty-orm/executor/pool-query-executor.ts` | اتصال اختصاصی و `BEGIN`؛ `set_config`؛ عبارت؛ `COMMIT` |
| 2 | `engine/twenty-orm/executor/client-query-executor.ts` | یک بار `set_config` بعد از `BEGIN` (یا در `run-in-rollback-safe-transaction.util.ts`) |
| 3 | `engine/twenty-orm/datasource/utils/run-in-rollback-safe-transaction.util.ts` | دریافت payload هویت |
| 4 | `engine/twenty-orm/datasource/workspace-data-source.ts` | ساخت payload هویت از `authContext` و نقش‌ها، و انتخاب Pool یا flag بایپس |
| 5 | `engine/twenty-orm/datasource/workspace-data-source.service.ts` | Pool اجرایی جدید (به‌علاوه replica) و assertion نقش |
| 6 | `engine/core-modules/twenty-config/config-variables.ts` | متغیر URL اجرایی |
| 7 | `engine/workspace-datasource/workspace-schema.service.ts:41` | `GRANT USAGE` و `DEFAULT PRIVILEGES` برای schema جدید |
| 8 | یک upgrade command | ساخت نقش اجرایی، GRANT روی schemaهای موجود و enumها |

**جمع:** حدود ۸ فایل برای لایه اتصال. این بازنویسی گسترده نیست، اما **تغییر زیرساخت و عملیات دیتابیس** است: نقش جدید، GRANTها و متغیر استقرار.

---

## ۳. موجودیت‌ها و فیلدهای پویا

| موضوع | رفتار فعلی [سورس] | اثر بر RLS | نقطه پیشنهادی |
|---|---|---|---|
| ایجاد جدول | `CreateObjectActionHandler` از `tableManager.createTable` استفاده می‌کند که `CREATE TABLE IF NOT EXISTS` اجرا می‌کند. | Policy باید پس از ساخت جدول و در همان تراکنش migration ساخته شود. | `engine/workspace-manager/workspace-migration/workspace-migration-runner/action-handlers/object/services/create-object-action-handler.service.ts:176-181`؛ `engine/twenty-orm/workspace-schema-manager/services/workspace-schema-table-manager.service.ts:8-30` |
| ایجاد schema | `queryRunner.createSchema` | GRANT و DEFAULT PRIVILEGES لازم است. | `engine/workspace-datasource/workspace-schema.service.ts:41` |
| تغییر نام فیلد یا جدول | `ALTER TABLE … RENAME COLUMN/TO` | Policyها با شماره ستون یا شناسه جدول ذخیره می‌شوند و rename آن‌ها را نمی‌شکند [PG]. | `workspace-schema-column-manager.service.ts:67`؛ `workspace-schema-table-manager.service.ts:63` |
| حذف فیلد | `DROP COLUMN IF EXISTS … CASCADE` | Policy وابسته **بی‌صدا حذف می‌شود** [PG]. اگر جدول RLS فعال داشته باشد و هیچ Policy مجازی نماند، دسترسی بسته می‌شود (fail-closed) [PG]. وجود هر Policy مجاز دیگر یعنی fail-open جزئی، پس فقط **یک Policy مجاز ترکیبی** برای هر جدول مجاز باشد. | `…/field/services/delete-field-action-handler.service.ts:89-94`؛ `workspace-schema-column-manager.service.ts:29-52` |
| حذف شیء | `DROP TABLE IF EXISTS … CASCADE` | Policyهای جداول دیگری که در زیرکوئری به این جدول اشاره می‌کنند هم حذف می‌شوند [PG]. نتیجه fail-closed است، به شرط «یک Policy برای هر جدول». | `…/object/services/delete-object-action-handler.service.ts:88-92` |
| تغییر نوع فیلد | Twenty نوع فیلد را با `ALTER COLUMN TYPE` تغییر نمی‌دهد. بازسازی search vector با drop و add انجام می‌شود. | ستون scope یا FK تحت تأثیر نیست. | `…/field/services/update-field-action-handler.service.ts:353-389` |
| غیرفعال‌سازی فیلد یا شیء | فقط متادیتا تغییر می‌کند و جدول می‌ماند. | Policy به ستون وابسته است، نه به `isActive`، پس همچنان اعمال می‌شود. ابهام: فیلد غیرفعال با Policy فعال. | validator (مشابه G1 ممیزی قبلی) |
| نصب، حذف یا sync اپ | sync اپ با `isSystemBuild` و `inferDeletion` اشیاء اپ را حذف یا ایجاد می‌کند. | همان مسیر create و delete بالا. نصب مجدد باید Policy را دوباره بسازد. | `engine/core-modules/application/application-manifest/application-sync.service.ts:344-447` |
| Upgrade Twenty | upgrade commandها با نقش مالک اجرا می‌شوند. | RLS برای مالک غیرفعال است، مگر با FORCE. با FORCE، commandهای داده‌ای upgrade باید GUC بایپس ست کنند وگرنه چیزی نمی‌بینند. **هزینه نگهداری.** | `database/commands/upgrade-version-command/**` |
| استاندارد و سفارشی | Policy در سطح PostgreSQL برای جدول استاندارد هم ممکن است. اما اشیاء استاندارد پیوندهای سیستمی گسترده دارند (timeline، attachment، note، task) و workerهای سیستمی زیادی روی آن‌ها کار می‌کنند. | باید با «بایپس سیستمی» همراه باشد، وگرنه sync ایمیل و تقویم و … می‌شکند. | — |
| تضمین عدم باز شدن | سه شرط لازم است: (۱) `ENABLE` و `FORCE` روی جدول؛ (۲) دقیقاً یک Policy مجاز ترکیبی که نبود GUC آن را NULL و در نتیجه deny کند؛ (۳) نبود declaration یا خرابی آن، Policy «همیشه نادرست» تولید کند، نه حذف Policy. | — | — |

**نقطه پیشنهادی ساخت خودکار Policy:** یک action handler یا side-effect جدید در pipeline موجود workspace-migration، کنار create و delete object و field. با این کار Policy در همان تراکنش DDL ساخته یا بازسازی می‌شود. Policy از declaration تولید می‌شود، **نه از کد اختصاصی هر موجودیت**.

---

## ۴. استفاده از نقش‌های بومی Twenty

پیشنهاد اصلی: محاسبه نقش در برنامه بماند و فقط **نتیجه** با GUC به PostgreSQL برود. این کار از ساخت سیستم نقش موازی جلوگیری می‌کند. Policy جدول نقش‌های هسته را نمی‌خواند.

| نیاز | زیرساخت قابل استفاده مجدد [سورس] | انتقال به Policy |
|---|---|---|
| مجوز سطح شیء (مشاهده، ایجاد، ویرایش، حذف) | `objectPermission` و `canRead…/canUpdate…/canSoftDelete…/canDestroy…` در `engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts:125-176` | در برنامه بماند. Policyهای جداگانه `FOR SELECT/INSERT/UPDATE/DELETE` فقط برای سطح رکورد. |
| همه رکوردها | نقش با پرچم «همه‌رکوردها» | GUC `app.scope_mode=all`، یا عدم ثبت شیء |
| بدون دسترسی | `canRead=false` | در برنامه رد می‌شود. Policy هم با GUC خالی deny می‌کند. |
| رکوردهای تیم | EPI: Anchor و grant صریح، در `engine/twenty-orm/entity-permission-scope/utils/resolve-admitted-anchor-universal-identifiers.util.ts:40-76` و `compute-permission-intersection.util.ts:80-86,134-141` | GUC `app.anchors` = آرایه Anchorهای مجاز. Policy: `scope IN (SELECT id FROM registry WHERE anchorUid = ANY(...))` |
| رکوردهای تحت مسئولیت کاربر | EPI امروز ندارد (assignee مستقل از scope است). Twenty این را فقط با RLS Enterprise دارد: `engine/twenty-orm/utils/build-row-level-permission-record-filter.util.ts` با برچسب `@license Enterprise`. | GUC `app.member_id`. Policy: `"<ownerField>Id" = current_setting(...)::uuid`. فیلد مالک باید در declaration ثبت شود (همان الگوی binding). |
| جلوگیری از انتقال غیرمجاز | EPI همه تغییرات scope را رد می‌کند (`resolve-entity-permission-scope-write-refusal.util.ts:46-51`). | **مزیت RLS:** `UPDATE … USING (مبدأ مجاز) WITH CHECK (مقصد مجاز)` انتقال بین scopeهای مجاز را به‌صورت بومی ممکن و بقیه را رد می‌کند [PG]. |
| نقش پیش‌فرض صفر | Member پیش‌فرض همه مجوزها را دارد (ممیزی قبلی R2). | مستقل از RLS؛ تصمیم معمار |
| منع حذف نقش در حال استفاده | rebind بومی به نقش default (`engine/metadata-modules/role/role.service.ts:395-448`) | مستقل از RLS |
| ترکیب نقش کاربر و اپ یا API Key | intersection موجود | GUC حاصل intersection را حمل می‌کند. |

**قابل استفاده مجدد:** declaration و index در EPI (`get-entity-permission-scope-index.util.ts`)، admission، intersection، کش نقش‌ها و مسیر GraphQL مدیریت declaration. **نیاز جدید:** تولیدکننده DDL برای Policy، payload هویت و Pool اجرایی.

---

## ۵. ارث‌بری دسترسی (شرکت، فاکتور، اقلام فاکتور، جزئیات اقلام)

| موضوع | تحلیل |
|---|---|
| یک‌طرفه (فرزند از والد) | Policy فاکتور: `EXISTS (SELECT 1 FROM company c WHERE c.id = invoice."companyId")`. زیرکوئری روی `company` **خودش تحت RLS شرکت است** [PG]، پس ارث‌بری چندسطحی خودکار است. اقلام: `EXISTS(invoice …)`. جزئیات: `EXISTS(invoiceItem …)`. |
| دوطرفه (والد از فرزند) | چرخه Policy می‌سازد، و PostgreSQL هنگام اجرا خطای `infinite recursion detected in policy` می‌دهد [PG]. **پشتیبانی نشود.** Validator چرخه را هنگام ثبت رد کند. |
| چندسطحی | برای هر سطح یک semi-join با کلید اصلی. عمق را مثل EPI و Twenty روی ۳ محدود کنید (`build-entity-permission-scope-gate.util.ts:26-27`؛ `core-modules/record-share/constants/max-inherited-readability-depth.constant.ts:3`). |
| یک‌به‌چند و چندبه‌یک | فقط سمت MANY_TO_ONE، یعنی ستون FK روی فرزند، مستقیماً قابل بیان است. ONE_TO_MANY همان سمت معکوس است. MORPH چند ستون FK دارد و یک `OR` از چند `EXISTS` لازم دارد. |
| مجوز موجودیت در برابر مجوز رکورد | مجوز موجودیت (دیدن جدول فاکتور) در برنامه است. مجوز رکورد (کدام فاکتورها) در Policy. ارث رکورد به مجوز موجودیت والد ربطی ندارد. |
| جلوگیری از چرخه | validator هنگام ثبت: گراف والدها DAG و با عمق ≤ ۳ |
| EXISTS، JOIN و ایندکس | زیرکوئری با `parent.id = child.fk` روی PK ایندکس‌دار است. سمت فرزند به ایندکس FK نیاز دارد: در Dev، **۵۱۸ از ۵۷۷** FK ایندکس دارند و ۵۹ ندارند [DB]. پیش از فعال‌سازی، ایندکس FK روی مسیرهای ارث باید تضمین شود. |
| کوتاه‌ترین راه امن | همان مدل reference فعلی EPI (MANY_TO_ONE، عمق ۳، بدون چرخه) را به‌صورت Policy رندر کنید. موتور جدید لازم نیست. |

---

## ۶. Workflow و عملیات سیستمی

| مسیر | هویت فعلی [سورس] | با PG RLS | نیاز به اصلاح برنامه |
|---|---|---|---|
| Workflow دستی | نقش آغازگر (`unionOf: [roleId]`) و user auth context، در `modules/workflow/workflow-executor/services/workflow-execution-context.service.ts:54-90` | خودکار درست است (GUC از همین نقش). | خیر |
| Workflow خودکار یا زمان‌بندی‌شده | `defaultRoleId` اپ استاندارد، وگرنه Admin، وگرنه **bypass** (همان فایل `:92-133`) | با Admin: Anchor ندارد پس صفر رکورد. با bypass: همه رکوردها. | **بله.** حذف fallback بایپس. انتخاب نقش اجرایی: Workflow امروز فیلد نقش ندارد و `defaultRoleId` اپ فقط از manifest ست می‌شود (`engine/core-modules/application/application.entity.ts:134`). |
| Worker و Job سیستمی | ۱۳۱ فایل `buildSystemAuthContext`؛ ۲۸۷ مورد `shouldBypassPermissionChecks: true` در ۱۱۷ فایل (۲۷ فایل ماژول‌های سفارشی quotation و record-access) | باید بایپس بمانند: Pool مالک یا GUC بایپس | — |
| API Key و Application | نقش خود یا intersection | خودکار درست است. | خیر |
| AI Chat (ابزار record-crud) | نقش کاربر، و رد بایپس برای اشیاء EPI (`engine/core-modules/record-crud/services/common-api-context-builder.service.ts:105-127`) | خودکار درست است. | خیر |
| AI ابزار `navigateApp` (S1) | system و bypass (`engine/core-modules/tool/tools/navigate-tool/navigate-app-tool.ts:344-357`) | **بسته نمی‌شود**، چون بایپس است. | بله |
| فرم Workflow (S2) | bypass (`…/workflow-version-step-operations.workspace-service.ts:759-768`) | **بسته نمی‌شود** | بله |
| Favorites (S3) | system context (`engine/metadata-modules/navigation-menu-item/services/navigation-menu-item-record-identifier.service.ts:62-112`) | **بسته نمی‌شود** | بله |
| Calendar و Messaging (S4) | walk با bypass (`engine/core-modules/related-person-ids/services/related-person-ids.service.ts:85-89`) | **بسته نمی‌شود** | بله |
| Realtime و Webhook | فیلتر در حافظه (`engine/subscriptions/object-record-event/object-record-event-publisher.ts:636-661`) | RLS اثری ندارد، چون SQL اجرا نمی‌شود. | بله، اگر رویدادها برای اشیاء محدود باز شوند. |
| SQL خام داخل تراکنش workspace | `executeRawQuery` در ۲۴ فایل | **بسته می‌شود** وقتی هویت کاربر باشد (مزیت واقعی RLS). | — |
| DataSource هسته و raw | ۱۸ فایل `coreDataSource.query` یا `createQueryRunner` (نقش مالک) | بایپس می‌ماند. موارد بررسی‌شده آمار catalog هستند، نه داده رکورد (`engine/metadata-modules/object-metadata/object-record-count.service.ts:28-29`). | بازبینی موردی |

**نتیجه بخش ۶:** RLS فقط مسیرهایی را می‌بندد که **با هویت کاربر** ولی بدون گیت ORM اجرا می‌شوند، مثل SQL خام، باگ join یا فراموشی گیت. **هیچ‌کدام از S1 تا S4 را مستقیماً نمی‌بندد.** دلیلش این است که هر چهار مورد عمداً بایپس‌اند و طرح RLS هم باید به بایپس سیستمی احترام بگذارد.

---

## ۷. عملکرد

### ۷.۱ هزینه‌های ساختاری [سورس و تخمین]

| مورد | امروز | با PG RLS |
|---|---|---|
| رفت‌وبرگشت برای هر عبارت بدون تراکنش | ۱ | ۳: `BEGIN` به‌همراه `set_config` به‌صورت simple-query؛ عبارت؛ `COMMIT`. یعنی **+۲** رفت‌وبرگشت. |
| رفت‌وبرگشت برای هر تراکنش | `BEGIN` و N عبارت و `COMMIT` | **+۱** (`set_config`) |
| نگه‌داشتن اتصال | فقط مدت هر `pool.query` | از `BEGIN` تا `COMMIT`، کمی بیشتر. با Pool دوم برای بایپس، تعداد اتصال‌ها تا دو برابر می‌شود. سقف `max_connections` برابر ۱۰۰ است [DB] و تقسیم آن بین server و worker و replica باید بازطراحی شود. |
| ارزیابی Policy | — | `current_setting` پایدار است و در `(SELECT current_setting(...))` یک بار محاسبه می‌شود [PG]. شرط EXISTS همان شکل گیت فعلی EPI را دارد (`build-entity-permission-scope-gate.util.ts:101-110`). |

**[تخمین]** روی شبکه محلی، هر رفت‌وبرگشت در حد کسری از میلی‌ثانیه است. یک درخواست GraphQL با ۵ تا ۲۰ عبارت چند میلی‌ثانیه اضافه می‌گیرد. هیچ عدد بنچمارکی در این پروژه وجود ندارد.

### ۷.۲ ریسک اصلی: جستجو و فیلترهای غیر leakproof [DB و PG]

```text
texticlike (ILIKE)    leakproof = f
textlike   (LIKE)     leakproof = f
ts_match_vq (@@)      leakproof = f
jsonb_exists          leakproof = f
uuid_eq / texteq / int4eq   leakproof = t
```

در حضور Policy، شرط‌های کاربر با عملگر غیر leakproof بعد از شرط امنیتی ارزیابی می‌شوند و به‌عنوان شرط ایندکس استفاده نمی‌شوند [PG، طبق security barrier]. جستجوی Twenty روی `searchVector @@` و fallback `ILIKE` کار می‌کند (`search.service.ts:385-430`). بنابراین **ممکن است ایندکس GIN جستجو بی‌اثر شود و جستجو به اسکن کامل جدول برسد.**

- **[تخمین]** در ۱ میلیون رکورد این می‌تواند به ثانیه‌ها برسد.
- راه‌حل `ALTER FUNCTION … LEAKPROOF` نیاز به superuser دارد و یک مصالحه امنیتی است.
- **بدون بنچمارک نمی‌توان GO داد.**
- در EPI که در لایه برنامه است، این محدودیت وجود ندارد: planner آزاد است اول ایندکس GIN را بزند و بعد گیت را اعمال کند.

### ۷.۳ سایر عملیات [تخمین]

| عملیات | اثر RLS |
|---|---|
| شمارش، صفحه‌بندی و مرتب‌سازی | درست است، چون RLS قبل از LIMIT اعمال می‌شود. هزینه مثل گیت EPI است. |
| Group By و داشبورد | درست است، با هزینه مشابه EPI. |
| فیلتر برابری روی uuid و text | ایندکس قابل استفاده است (leakproof). |
| عملیات گروهی | Policy برای هر ردیف `WITH CHECK` اعمال می‌شود. با ایندکس، هزینه خطی است. |
| Import و upsert | `ON CONFLICT` با ردیف نامرئی، خطای Policy می‌دهد و وجود ردیف را لو می‌دهد [PG]. |
| Export | درست است. |
| ۱۰۰ هزار و ۱ میلیون رکورد | فقط با بنچمارک قابل ادعاست. این ممیزی هیچ عددی ارائه نمی‌کند. |

---

## ۸. ساده‌ترین رابط کاربری (فقط مسیر؛ پیاده‌سازی نشده)

| نیاز | کامپوننت موجود | فایل |
|---|---|---|
| فرم مجوز هر شیء در نقش | `SettingsRolePermissionsObjectLevelObjectForm`. امروز بخش سطح رکورد را با `BillingEntitlementKey.RLS` (Enterprise) gate می‌کند. | `packages/twenty-front/src/modules/settings/roles/role-permissions/object-level-permissions/object-form/components/SettingsRolePermissionsObjectLevelObjectForm.tsx:59-66,183` |
| محل بخش سطح رکورد | `SettingsRolePermissionsObjectLevelRecordLevelSection`، با دکمه Upgrade در `:42-71` | `…/record-level-permissions/components/SettingsRolePermissionsObjectLevelRecordLevelSection.tsx` |
| انتخاب نقش | `SettingsRolesDefaultRole` | `packages/twenty-front/src/modules/settings/roles/components/SettingsRolesDefaultRole.tsx` |

**طرح ساده:** در همان فرم شیء، به‌جای Filter Builder که Enterprise است، فقط یک **Select** با عنوان «کدام رکوردها؟» قرار بگیرد:

- همه رکوردها
- رکوردهای تحت مسئولیت من (فیلد مالک از روی declaration تعیین می‌شود)
- رکوردهای تیم من
- مانند [رابطه والد]
- هیچ

هیچ SQL یا Policy به کاربر نمایش داده نمی‌شود. همین UI برای EPI و برای RLS یکسان است، چون backend از روی آن یا declaration تولید می‌کند یا Policy.

**نقش اجرایی Workflow خودکار:** ساده‌ترین محل، یک تنظیم واحد «نقش اجرای خودکار» در صفحه نقش‌ها، کنار `SettingsRolesDefaultRole` است. با همان کامپوننت Select و نوشتن روی `defaultRoleId` اپ استاندارد، به mutation کوچک جدیدی نیاز است. گزینه دقیق‌تر ولی بزرگ‌تر: فیلد نقش برای هر Workflow، که به تغییر entity نیاز دارد.

---

## ۹. مقایسه PostgreSQL Native RLS با EPI

| معیار | PostgreSQL RLS | EPI فعلی (به‌علاوه اصلاحات ممیزی قبلی) |
|---|---|---|
| حجم تغییرات سورس | حدود ۸ فایل اتصال، به‌علاوه تولید Policy در migration runner (۴ تا ۶ فایل)، Validator چرخه، payload هویت، Pool اجرایی و upgrade command برای نقش و GRANT. **حدود ۲۰ تا ۲۵ فایل** [تخمین]. | موجود: ۱۴ فایل منبع (حدود ۱۷۰۰ خط) و ۱۲ نقطه اتصال. اصلاحات باقی‌مانده: **حدود ۸ تا ۱۲ فایل**. |
| پیچیدگی | بالا: DDL پویا، نقش و GRANT دیتابیس، دو Pool یا GUC بایپس، تعامل با upgrade و CASCADE | متوسط و شناخته‌شده؛ همان الگوی `buildRowAccessPolicy` در Twenty |
| زمان تخمینی [تخمین] | تفکیک نقش و GRANT: ۱ تا ۲ روز. اجراکننده و هویت: ۲ تا ۳. تولید Policy و چرخه عمر: ۳ تا ۵. ارث‌بری و Validator: ۲ تا ۳. نقش Workflow: ۱ تا ۲. مسئول فروش: ۱ تا ۲. S1 تا S4: ۱ تا ۲. بنچمارک ۱۰۰ هزار و ۱ میلیون و مسئله leakproof: ۲ تا ۳. UI: ۳ تا ۵. **جمع: ۱۶ تا ۲۷ روز.** | اصلاحات امنیتی و وابستگی (S1–S4، G1، G2، F9): ۳ تا ۵ روز. مسئول فروش: ۱ تا ۲. نقش Workflow: ۱ تا ۲. UI: ۳ تا ۵. **جمع: ۸ تا ۱۴ روز.** |
| امنیت | لایه دوم در DB، مؤثر برای SQL خام و باگ ORM با هویت کاربر. S1 تا S4 را نمی‌بندد. GUC هم‌سطح اعتماد برنامه است. خطر پیکربندی: Pool با superuser یعنی RLS خاموش، که با assertion کاهش می‌یابد. | لایه برنامه. مسیرهای بایپس با اصلاح موردی بسته می‌شوند. SQL خام با هویت کاربر محافظت نمی‌شود (۲۴ فایل، که بیشترشان سیستمی‌اند). |
| عملکرد | +۲ رفت‌وبرگشت برای هر عبارت. ریسک جدی اسکن کامل در جستجو (leakproof). فشار روی Pool. **اثبات‌نشده.** | گیت داخل همان SQL بدون محدودیت security barrier. planهای Dev در شواهد هاردنینگ قبلی موجود است، در مقیاس کوچک. |
| سادگی UI | یکسان (همان Select) | یکسان |
| سازگاری با امکانات بومی | `WITH CHECK` حذف، بازیابی و انتقال scope را بومی ممکن می‌کند. Realtime، Webhook، Timeline و بایپس‌ها همچنان در برنامه حل می‌شوند. upsert با ردیف مخفی خطا می‌دهد. | امروز حذف، بازیابی، انتقال، ادغام و import مسدودند و باید در برنامه باز شوند (ممیزی قبلی بخش ۴). |
| نگهداری و ارتقا | بالا: هر upgrade یا DDL باید با Policy، FORCE و GRANT سازگار باشد. نسخه‌های جدید Twenty فرض superuser دارند. | متوسط: نقاط تماس محدود به ORM و migration validator |
| وابستگی Enterprise | ندارد | ندارد |

---

## ۱۰. موانع واقعی

1. **نقش دیتابیس:** همه چیز با superuser `postgres` اجرا می‌شود [DB]. RLS بدون تفکیک نقش و GRANT کامل بی‌اثر است. این یک تغییر استقرار است، نه فقط کد.
2. **کوئری‌های autocommit:** `PoolQueryExecutor` باید برای هر عبارت تراکنش بسازد (+۲ رفت‌وبرگشت).
3. **بایپس گسترده:** ۲۸۷ مورد در ۱۱۷ فایل. RLS باید آن‌ها را مجاز بداند، پس مسیرهای نشت شناخته‌شده (S1 تا S4) باقی می‌مانند.
4. **جستجو:** عملگرهای غیر leakproof (`@@`، `ILIKE`) می‌توانند ایندکس را بی‌اثر کنند [DB و PG]. این ریسک بنچمارک‌نشده است.
5. **CASCADE در حذف فیلد و شیء:** Policyها را بی‌صدا حذف می‌کند. فقط با قاعده «یک Policy برای هر جدول، به‌علاوه FORCE» fail-closed می‌ماند.
6. **رویدادها و Realtime:** در حافظه فیلتر می‌شوند، پس RLS پوشش نمی‌دهد.
7. **upsert و import:** رفتار `ON CONFLICT` با ردیف نامرئی، خطا و افشای وجود ردیف است [PG].

## ۱۱. کوتاه‌ترین مسیر پیاده‌سازی (اگر معمار GO بدهد)

1. ساخت نقش `twenty_runtime` (`NOSUPERUSER NOBYPASSRLS`)، GRANT روی schemaها و enumها، و `DEFAULT PRIVILEGES`. شامل upgrade command و `workspace-schema.service.ts`.
2. ساخت Pool اجرایی جدید و assertion نقش (`workspace-data-source.service.ts`). مسیرهای بایپس روی Pool مالک بمانند.
3. افزودن payload هویت (`member_id` و `anchors[]`) و اعمال `set_config(..., true)` در اجراکننده‌ها (۳ فایل) و در `workspace-data-source.ts`.
4. تولید **یک Policy ترکیبی برای هر جدول** از declaration فعلی EPI، با `ENABLE` و `FORCE` و ارث‌بری MANY_TO_ONE تا عمق ۳. این کار در pipeline موجود migration انجام شود. EPI در برنامه موازی فعال بماند (defense in depth).
5. اصلاح S1 تا S4 در برنامه، که در هر دو گزینه لازم است.
6. بنچمارک ۱۰۰ هزار و ۱ میلیون رکورد: جستجو، شمارش، group-by و صفحه‌بندی، با RLS و بدون آن. **شرط GO نهایی.**
7. UI: Select پنج‌گزینه‌ای در فرم شیء نقش، و Select نقش اجرای خودکار.

## ۱۲. تصمیم پیشنهادی

**NO-GO** برای جایگزینی EPI با PostgreSQL Native RLS در این مرحله:

- با اولویت «کمترین زمان و کمترین تغییر در هسته» در تضاد است: ۱۶ تا ۲۷ روز در برابر ۸ تا ۱۴ روز، و تغییر نقش و GRANT دیتابیس.
- «عدم افت محسوس عملکرد» اثبات‌نشده و دارای ریسک مشخص است (جستجوی غیر leakproof).
- «جلوگیری از دور زدن» را برای مسیرهای واقعی شناخته‌شده (S1 تا S4) حل نمی‌کند.

**GO** برای:

1. ادامه EPI به‌همراه فهرست اصلاحات ممیزی قبلی (`verification-epi-poc/EPI-FINAL-GAP-AUDIT.md`، بخش ۷).
2. افزودن حالت «مسئول فروش» به declaration.
3. Select ساده UI.
4. انتخاب نقش اجرای خودکار و حذف fallback بایپس.

**گزینه آینده (نیازمند تصمیم معمار):** PG RLS فقط به‌عنوان لایه دفاع دوم روی چند جدول حساس، پس از بنچمارک و تفکیک نقش دیتابیس.

> اعلام صریح: PostgreSQL RLS **نیازمند بازنویسی گسترده لایه اتصال یا تراکنش Twenty نیست**، چون نقطه تزریق متمرکز است. اما **نیازمند تغییر زیرساخت دیتابیس** (نقش، GRANT و Pool جدید) و **تغییر الگوی اجرای همه کوئری‌های غیرتراکنشی** است.

**FINAL STATUS: `STOP_FOR_ARCHITECT_POSTGRES_RLS_REVIEW`**
