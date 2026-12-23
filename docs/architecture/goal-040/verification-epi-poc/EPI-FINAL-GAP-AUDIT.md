# EPI — ممیزی نهایی شکاف‌ها (Final Gap Audit)

**وضعیت نهایی: `STOP_FOR_ARCHITECT_EPI_GAP_REVIEW`**

- **Baseline:** `a6b01ab8150cc0e47cd6dbef7da7a2f7a79451fc`
- **Branch:** `feat/crm129-g040-fast-dev`
- **نوع کار:** فقط ممیزی سورس و شواهد موجود. هیچ تغییری در سورس محصول، دیتابیس، نقش‌ها، کاربران یا داده‌های مالک داده نشد. Build، نصب، تست زنده، T19 و درخواست به آسان هم انجام نشد.
- **مسیر فایل‌ها:** همه مسیرها نسبت به `packages/twenty-server/src/` هستند. شماره خط‌ها مربوط به همین Baseline است.

## طبقه‌بندی شواهد

| برچسب | معنا |
|---|---|
| **قطعی (سورس)** | رفتار در کد بدون شرط پنهان دیده می‌شود: bypass صریح و برگرداندن داده. بازتولید زنده انجام نشده، چون این کار فقط ممیزی است. |
| **قطعی (زنده)** | قبلاً روی Dev با شواهد اجرایی ثابت شده است ([EPI-HARDENING-REPORT](EPI-HARDENING-REPORT.md)). |
| **شکاف اثبات** | کد خطری را نشان می‌دهد یا رفتار نامعلوم است، اما اثبات نشده. ضعف قطعی محسوب نمی‌شود. |

## خلاصه مدیریتی

1. **هسته EPI سالم است.** شامل گیت ردیف در ORM، fail-closed بودن declaration، رد تغییر scope، تراکنش‌های همزمان و نقش‌های بدون grant صریح. همه با شواهد زنده ثابت شده‌اند.
2. **چهار مسیر بومی Twenty با bypass رکورد دلخواه را می‌خوانند و EPI را نمی‌بینند.** این‌ها ضعف امنیتی قطعی در سطح سورس هستند (S1 تا S4).
   - ابزار AI `navigateApp`
   - غنی‌سازی رکورد در فرم Workflow
   - غنی‌سازی Realtime آیتم منوی ناوبری (Favorites)
   - مسیر Timeline تقویم و پیام
3. **اصل «ممنوعیت حذف وابستگی در حال استفاده» رعایت نمی‌شود.**
   - حذف یا غیرفعال‌سازی Anchor، رجیستری، فیلد scope و ایندکس یکتا در مسیرهای بومی متادیتا آزاد است. نتیجه نشت داده نیست و fail-closed است، اما همه رکوردهای وابسته از دسترس خارج می‌شوند (G1).
   - soft-delete ردیف رجیستری با رکوردهای وابسته مجاز است (G2).
4. **«پیش‌فرض بدون دسترسی» برای موجودیت‌های غیر EPI برقرار نیست.** نقش پیش‌فرض بومی (Member) دسترسی همه‌رکوردها دارد و موجودیت جدید خودکار باز می‌شود. برای موجودیت‌های EPI این مشکل وجود ندارد، چون grant صریح Anchor لازم است.
5. **بخش بزرگی از امکانات بومی برای موجودیت‌های EPI عمداً مسدود است.** شامل حذف، بازیابی، ادغام، import، انتقال scope، فایل، یادداشت، Timeline، Realtime، Webhook، تریگر و Automation خودکار. این‌ها ضعف امنیتی نیستند، محدودیت عملکردی‌اند.

---

## ۱. نقش پیش‌فرض بدون دسترسی و رفتار نبود نقش

| شناسه | ضعف | رفتار فعلی | محافظت بومی موجود | ریسک | راهکار اصلاحی | فایل و خط سورس |
|---|---|---|---|---|---|---|
| R1 | کاربر، API Key یا Application بدون نقش | درخواست با exception رد می‌شود (`NO_ROLE_FOUND`، `API_KEY_NO_ROLE_ASSIGNED`، `INVALID_AUTH_CONTEXT`). نقش Application جای نقش کاربرِ مفقود را نمی‌گیرد. | کامل | پایین (سالم) | — | `engine/twenty-orm/utils/resolve-role-permission-config.util.ts:28-30`، `engine/twenty-orm/utils/resolve-role-ids-for-user.util.ts:12-15`، `engine/api/common/common-query-runners/common-base-query-runner.service.ts:380-394`، `engine/core-modules/api-key/services/api-key-role.service.ts:68-87` |
| R2 | نقش پیش‌فرض بومی صفر نیست | `workspace.defaultRoleId` هنگام ساخت workspace روی Member تنظیم می‌شود. Member همه مجوزهای رکورد را دارد. | default role قابل حذف نیست. حذف هر نقش دیگر اعضایش را به default منتقل می‌کند. | متوسط برای موجودیت‌های غیر EPI؛ صفر برای EPI | **بدون تغییر سورس:** یک نقش بومی با همه پرچم‌های `can*AllObjectRecords=false` بسازید و آن را default کنید. **قفل در برابر ویرایش:** `isEditable=false` فقط با system build قابل تنظیم است، پس قفل نیازمند تصمیم معمار است (نقش سیستمی از طریق manifest یک اپ داخلی یا validator). | `engine/workspace-manager/workspace-manager.service.ts:136`، `engine/metadata-modules/role/role.service.ts:453-478`، `engine/metadata-modules/role/role.service.ts:406-414` |
| R3 | موجودیت جدید خودکار باز می‌شود | هیچ ردیف objectPermission ساخته نمی‌شود. مجوز از پرچم «همه‌رکوردها»ی نقش گرفته می‌شود. objectهای `isSystem` برای همه نقش‌ها `true` هستند. | ندارد | متوسط برای غیر EPI. EPI امن است: Anchor فقط با grant صریح پذیرفته می‌شود (`resolve-admitted-anchor-universal-identifiers.util.ts:48-65`). | نقش‌های عملیاتی را با پرچم‌های all=false و override صریح تعریف کنید. این کار با امکانات بومی شدنی است. | `engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts:125-128,173-176` |
| R4 | Workflow خودکار (cron، webhook، تریگر DB) بدون نقش کاربر | نقش `defaultRoleId` اپ استاندارد استفاده می‌شود، در غیر این صورت Admin. bypass کامل فقط وقتی رخ می‌دهد که Admin هم وجود نداشته باشد. | در `common-api-context-builder` شیء EPI در حالت bypass رد می‌شود. | پایین برای EPI: Admin grant صریح ندارد، پس نتیجه صفر رکورد است (A6 زنده). در عمل یعنی Automation خودکار روی EPI ممکن نیست (F12). | جداسازی عملیات سیستمی ضروری از Automation کاربر: نقش اختصاصی Automation با grant صریح Anchor برای اپ استاندارد. روش بومی تنظیم `defaultRoleId` اپ تأیید نشده است. | `modules/workflow/workflow-executor/services/workflow-execution-context.service.ts:101-117`، `engine/core-modules/record-crud/services/common-api-context-builder.service.ts:105-127` |
| R5 | Auth context سیستمی | همیشه `shouldBypassPermissionChecks: true` است. از HTTP ساخته نمی‌شود و فقط کد داخلی آن را می‌سازد. | context سیستمی از مسیر HTTP قابل ساخت نیست. | به مسیر مصرف‌کننده بستگی دارد؛ S1 تا S4 را ببینید. | — | `engine/twenty-orm/utils/resolve-role-permission-config.util.ts:18-20`، `engine/core-modules/auth/utils/build-system-auth-context.util.ts:8-15` |
| R6 | مجوز خالی (`{}`) | objectهای عادی رد می‌شوند. objectهای سیستمی (به‌جز workspaceMember) مجاز هستند. | طراحی بومی | پایین (سالم برای EPI) | — | `engine/twenty-orm/utils/is-exempt-from-object-permissions.util.ts:51-66` |
| R7 | SettingsPermissionGuard در حین ساخت workspace | در وضعیت `PENDING_CREATION`/`ONGOING_CREATION` همه درخواست‌ها مجاز هستند. | فقط در مرحله Onboarding | پایین (بومی) | — | `engine/guards/settings-permission.guard.ts:35-42` (گزارش زیرعامل، تأیید سطحی) |
| R8 | ترتیب حذف نقش | اعضای نقش پیش از اعتبارسنجی `isEditable` و بیرون از تراکنش به نقش default منتقل می‌شوند. اگر اعتبارسنجی شکست بخورد، انتقال باقی می‌ماند. | TODO بومی در کد | پایین؛ کاهش دسترسی است نه افزایش. **شکاف اثبات.** | اعتبارسنجی پیش از rebind، یا rebind داخل همان تراکنش migration. این باگ بومی است و خارج از EPI. | `engine/metadata-modules/role/role.service.ts:416-441,507` |

## ۲. حذف وابستگی‌های در حال استفاده

| شناسه | ضعف | رفتار فعلی | محافظت بومی موجود | ریسک | راهکار اصلاحی | فایل و خط سورس |
|---|---|---|---|---|---|---|
| G1 | حذف یا غیرفعال‌سازی وابستگی‌های EPI در مسیر متادیتای بومی آزاد است (Anchor، رجیستری، فیلد scope، ایندکس یکتای کلید Anchor، تغییر `isUnique`) | declaration تأثیر را در زمان خواندن کشف می‌کند و دسترسی را می‌بندد. هیچ validator بومی declaration را بررسی نمی‌کند. حذف شیء رجیستری فیلد relation طرف مقابل، یعنی scope اشیاء وابسته، را هم حذف می‌کند. | ندارد. validatorهای بومی فقط شیء سیستمی، remote یا استاندارد را رد می‌کنند. | **بالا (در دسترس‌بودن):** ادمین Data Model بدون مجوز ROLES می‌تواند همه رکوردهای scoped را از دسترس خارج کند. نشت داده ندارد (زنده: A1). | validator در pipeline موجود workspace-migration. اگر شیء، فیلد یا ایندکس در declaration فعال (`state: active`) باشد، delete، `isActive=false`، `isUnique=false` و تغییر relation رد شود و پیام «ابتدا retire کنید» بدهد. باید روی system build و app sync هم اجرا شود. | `engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/services/flat-object-metadata-validator.service.ts:106-170`، `.../flat-field-metadata-validator.service.ts:276-352`، `engine/metadata-modules/index-metadata/services/index-metadata.service.ts:312-346`، `engine/metadata-modules/field-metadata/metadata-side-effect/.../field-unique-backing-index-on-update-side-effect-handler.service.ts:51-52`، `engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util.ts:130-138,199-214,337-340` |
| G2 | soft-delete ردیف رجیستری با رکوردهای وابسته مجاز است | فقط `batch-update`، `upsert` و `delete` رد می‌شوند. `soft-delete` مجاز است و کل تیم بسته می‌شود؛ restore آن را برمی‌گرداند. | unique index از ساخت ردیف جایگزین جلوگیری می‌کند. | متوسط (در دسترس‌بودن). نشت ندارد (زنده: `a2.soft-deleted-registry-row-blocks-replacement-until-restored`). | `soft-delete` ردیف رجیستری وقتی رکورد زنده یا soft-deleted به آن اشاره دارد رد شود: یک COUNT روی جداول bound در همان `assert`. | `engine/twenty-orm/entity-permission-scope/utils/resolve-entity-permission-scope-write-refusal.util.ts:66-70` |
| G3 | حذف ردیف declaration در دیتابیس | `absent` یعنی بدون ثبت، پس رفتار بومی برمی‌گردد (**fail-open**). | هیچ API عمومی این کلید را نمی‌نویسد یا حذف نمی‌کند. تأیید زیرعامل: config storage فقط `workspaceId IS NULL` را لمس می‌کند، `KeyValuePairService.delete` فقط با کلید و نوع دقیق کار می‌کند، و سرویس EPI هرگز حذف نمی‌کند. | مرز superuser دیتابیس (BOUNDARY اعلام‌شده) | تصمیم معمار: یا پذیرش مرز، یا یک sentinel مستقل (برای نمونه رکورد feature flag فعال‌سازی EPI) که با `absent` همه اشیاء سفارشی را deny کند. | `engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util.ts:55-57`، `.../get-entity-permission-scope-index.util.ts:284-286` |
| G4 | حذف نقش دارای grant صریح Anchor | اعضا به نقش default منتقل می‌شوند و دسترسی EPI را از دست می‌دهند (fail-closed). ردیف‌های objectPermission با FK `CASCADE` حذف می‌شوند. | rebind بومی، منع حذف default، منع حذف نقش خود، منع حذف آخرین Admin | پایین؛ وابستگان تعیین تکلیف می‌شوند (سالم) | — (R8 را ببینید) | `engine/metadata-modules/role/role.service.ts:342-451,507-584` |
| G5 | retire، forget و register | retire فوراً deny می‌کند. forget تا وقتی ردیف یا رکوردی باقی است رد می‌شود. register تا وقتی پیوند قبلی وجود دارد رد می‌شود. | پیاده‌سازی EPI | سالم (زنده: A1، A2، POC-07) | — | `engine/metadata-modules/entity-permission-scope/services/entity-permission-scope-declaration.service.ts:356-465,541-591` |

## ۳. امنیت دسترسی سطح رکورد

| شناسه | ضعف | رفتار فعلی | محافظت بومی موجود | ریسک | راهکار اصلاحی | فایل و خط سورس |
|---|---|---|---|---|---|---|
| S1 | **ابزار AI `navigateApp` نام و ID رکوردهای EPI خارج از scope را برمی‌گرداند** | در `navigateToRecord` تمام رکوردهای هر شیء فعال با system context و `shouldBypassPermissionChecks: true` خوانده می‌شوند، fuzzy-match می‌شوند و `displayName` و `recordId` به کاربر چت برمی‌گردد. هیچ بررسی مجوز یا EPI ندارد. | ندارد | **بالا — ضعف امنیتی قطعی (سورس).** هر کاربر دارای دسترسی AI Chat می‌تواند نام رکوردهای تیم‌های دیگر را کشف کند. این ID ورودی S3 و S4 را هم تأمین می‌کند. | repository با `rolePermissionConfig` نقش کاربر از `ToolExecutionContext` (همان الگوی `tool-registry.service.ts:435-438`)، یا حداقل رد اشیاء EPI مثل record-crud. | `engine/core-modules/tool/tools/navigate-tool/navigate-app-tool.ts:263-403` (bypass در 344-357) |
| S2 | **فرم Workflow رکورد دلخواه را با bypass می‌خواند** | در `enrichFormStepResponse` برای فیلد `RECORD` شناسه رسیده از پاسخ فرم با bypass و همه relationها خوانده می‌شود و کل رکورد در state اجرای Workflow ذخیره می‌شود. | `submitFormStep` نیازمند `SettingsPermissionGuard(WORKFLOWS)` است. | **بالا — ضعف امنیتی قطعی (سورس)،** محدود به دارندگان مجوز WORKFLOWS. هر رکورد EPI با داشتن ID قابل خواندن است. | خواندن با `rolePermissionConfig` همان اجرای Workflow (`WorkflowExecutionContextService`) یا رد اشیاء EPI. | `modules/workflow/workflow-builder/workflow-version-step/workflow-version-step-operations.workspace-service.ts:714-785` (bypass در 759-768)، `engine/core-modules/workflow/resolvers/workflow-version-step.resolver.ts:180-194` |
| S3 | **غنی‌سازی Realtime آیتم منوی ناوبری (Favorites)** | ساخت آیتم با `targetRecordId` دلخواه، که readability را بررسی نمی‌کند، باعث می‌شود publisher بدون auth context، یعنی با `type: 'system'` و bypass، برچسب رکورد را بخواند و Broadcast کند. اگر آیتم سطح workspace باشد، به همه کاربران می‌رسد. | فیلد `targetRecordIdentifier` در resolver با context کاربر کار می‌کند (سالم). | **متوسط — ضعف امنیتی قطعی (سورس).** نشت برچسب با داشتن ID. | ارسال auth context مالک یا سازنده آیتم به `resolveRecordIdentifier`، یا رد اشیاء EPI در fallback سیستمی (برگرداندن `null`). | `engine/subscriptions/metadata-event/metadata-event-publisher.ts:114-161`، `engine/metadata-modules/navigation-menu-item/services/navigation-menu-item-record-identifier.service.ts:62-112` |
| S4 | **Timeline تقویم و پیام از ریشه دلخواه** | `objectNameSingular` و `recordId` ورودی کاربر هستند. روی resolver فقط `CustomPermissionGuard` قرار دارد و readability ریشه بررسی نمی‌شود. `RelatedPersonIdsService` مسیرهای relation تا Person را با bypass طی می‌کند و رویدادها و شرکت‌کنندگان مرتبط برمی‌گردند (عنوان و متن طبق visibility کانال redact می‌شود). | redaction بومی visibility | **متوسط — ضعف امنیتی قطعی (سورس)** وقتی شیء EPI مسیر relation به Person داشته باشد. نشت وجود رابطه و شرکت‌کنندگان. | پیش از walk، ریشه را با repository نقش کاربر بخوانید و در صورت نبودن آن را رد کنید (یک `findOne` scoped). | `engine/core-modules/related-person-ids/services/related-person-ids.service.ts:26-120` (bypass در 85-89)، `engine/core-modules/calendar/timeline-calendar-event.resolver.ts:74`، `engine/core-modules/messaging/timeline-messaging.resolver.ts:81-200` |
| S5 | گیت رویداد (`buildEventRecordAccessGate`) گیت EPI ندارد | Realtime، Webhook، تریگر DB و Logic-function از این گیت استفاده می‌کنند. | **EPI انتشار رویداد را برای همه اشیاء EPI کاملاً سرکوب می‌کند**، و در حالت malformed برای همه اشیاء سفارشی. | پایین (defense in depth). نشت فعلی ندارد (زنده: A5 worker، `secondary.events-and-timeline-suppressed`). | در صورت بازکردن رویدادها (F7)، گیت EPI به `buildEventRecordAccessGate` اضافه شود. | `engine/twenty-orm/repository/workspace-repository.ts:1874-1885`، `engine/core-modules/record-share/services/record-access-policy.service.ts` |
| S6 | غنی‌سازی relation در تریگر DB Workflow با bypass | relationهای MANY_TO_ONE رکورد رویداد با bypass در payload قرار می‌گیرند. | پیوند به رکورد EPI از هیچ مسیر غیر bypass ساخته نمی‌شود (write refusal). ثبت binding تا وقتی پیوند قبلی هست رد می‌شود. | پایین. **شکاف اثبات** (به invariant «هیچ پیوند به EPI وجود ندارد» وابسته است). | defense in depth: در `enrichRecordsWithRelations` اشیاء EPI غنی‌سازی نشوند. | `modules/workflow/workflow-trigger/automated-trigger/listeners/workflow-database-event-trigger.listener.ts:260-330` |
| S7 | ترکیب مجوزهای کاربر، نقش، اپ و API Key | intersection: grant صریح فقط وقتی برقرار است که در همه نقش‌ها صریح باشد. API Key و MCP با نقش خودشان scoped هستند. | کامل | سالم (زنده: `secondary.api-key-role-scoped`، `read.mcp-api-key-scoped`) | — | `engine/twenty-orm/utils/compute-permission-intersection.util.ts:80-86,134-141` |
| S8 | مدیر سیستم و نقش‌های گسترده | Admin یا نقش‌هایی با پرچم «همه‌رکوردها» بدون grant صریح Anchor هیچ رکورد EPI نمی‌بینند. Admin به دلیل `isEditable=false` grant صریح هم نمی‌پذیرد. | — | سالم از نظر امنیت (زنده: `team.workspace-admin-broad-default-fails-closed`). محدودیت عملکردی F11. | — | `.../resolve-admitted-anchor-universal-identifiers.util.ts:48-65` |
| S9 | مدیر چند تیم | یک نقش با چند grant صریح Anchor، دسترسی اجتماع تیم‌ها را دارد. هر کاربر یک نقش دارد. | — | سالم امنیتی (زنده: `revoke.single-anchor-removal-for-multi-anchor-role`، supervisor). محدودیت F10. | — | همان |
| S10 | رکورد فاقد scope معتبر | `scopeId IS NULL`، ردیف رجیستری حذف‌شده و Anchor نامجاز پنهان هستند. ایجاد بدون scope رد می‌شود. | — | سالم امنیتی (زنده). محدودیت F9 را ببینید. | — | `.../build-entity-permission-scope-gate.util.ts:108`، `engine/twenty-orm/repository/workspace-repository.ts:1975-1984` |
| S11 | تغییر یا لغو مجوز حین پردازش، کش و همزمانی | مجوز یک بار در ساخت context درخواست resolve می‌شود. تغییر commit‌شده برای درخواست‌های بعدی فوری است. | invalidation بومی کش | سالم برای یک نمونه سرور (زنده: ۲۴ تغییر، ۰ تخلف). **شکاف اثبات** برای استقرار چند instance: کش محلی هر process آزمایش نشده است. | آزمون چند instance پیش از Production. | `.../entity-permission-scope-declaration.service.ts:686-688` |
| S12 | مسیرهای GraphQL، REST، MCP، ORM، جستجو، group-by، duplicates و merge | از query runnerهای scoped عبور می‌کنند. | کامل | سالم (زنده: POC-03، POC-04) | — | `engine/api/common/common-query-runners/common-base-query-runner.service.ts:378-415`، `engine/core-modules/search/services/search.service.ts:112-127` |
| S13 | Raw SQL (`executeRawQuery`، `executeRaw`، `dataSource.query`) | بدون مجوز. در مسیرهای بررسی‌شده فقط برای lock، `set_config`، آمار `pg_stats` یا کار داخلی EPI استفاده می‌شوند. | — | پایین (B). مسیرهای بررسی‌نشده: create-connected-account، call-recording، user و workspace-invitation (**شکاف اثبات**). | — | `engine/twenty-orm/datasource/workspace-data-source.ts:122` |
| S14 | Event logs (ClickHouse) | before/after/diff همه اشیاء ذخیره می‌شود. فقط با مجوز SECURITY خوانده می‌شود. | رویداد اشیاء EPI منتشر نمی‌شود. | پایین برای EPI | — | `engine/core-modules/event-logs/ingest/create-event-log-from-internal-event.ts:123-131` |
| S15 | Code step و دانلود فایل | مجوزی که Code step برای فراخوانی API استفاده می‌کند ردیابی نشده است. دانلود فایل به JWT امضاشده وابسته است. | ضمیمه یا فیلد FILES روی EPI رد می‌شود. | **شکاف اثبات** | ردیابی هویت اجرای Code step | `engine/core-modules/file/guards/file-by-id.guard.ts` |

## ۴. سازگاری با امکانات بومی Twenty

| شناسه | قابلیت | وضعیت | رفتار فعلی و شواهد | راه امن استفاده از همان قابلیت بومی | فایل و خط سورس |
|---|---|---|---|---|---|
| F1 | ایجاد و ویرایش | سالم | فقط در scope با grant خواندن و ویرایش. bulk داخل scope مجاز است، بین scopeها رد می‌شود و نوشتن نصفه ندارد. | — | `.../resolve-entity-permission-scope-write-refusal.util.ts:41-52` |
| F2 | حذف و بازیابی | مسدود | soft-delete، restore و delete برای اشیاء bound رد می‌شوند. | از soft-delete و restore بومی با همان گیت ردیف و پذیرش `readAndUpdate` اجازه دهید. trash-cleanup بومی باید system و بی‌خطر بماند. | همان فایل :41-44 |
| F3 | انتقال بین scopeها | مسدود | هر update فیلد scope، حتی از NULL، رد می‌شود. | update فیلد scope فقط وقتی مجاز باشد که scope مبدأ و مقصد هر دو برای نقش `readAndUpdate` پذیرفته باشند (همان `assertInsertedEntityPermissionScopesAreAdmitted`). | همان فایل :46-51 |
| F4 | تغییر مسئول (assignee) | سالم | مستقل از scope (زنده: `write.assignee-independent-of-scope`) | — | — |
| F5 | عملیات گروهی | محدود | update گروهی داخل scope مجاز است. update با فیلتر از طریق relation رد می‌شود. upsert و batch-update رجیستری رد می‌شوند. | — | `engine/twenty-orm/repository/workspace-repository.ts:2012-2044` |
| F6 | ادغام و import | مسدود | merge و upsert رد می‌شوند، پس import بومی که از upsert استفاده می‌کند هم کار نمی‌کند. | merge وقتی همه رکوردها در یک scope و برای نقش قابل ویرایش باشند. import از مسیر createMany با بررسی scope. | :41-44 |
| F7 | Timeline، تاریخچه، رویداد، Realtime، Webhook و تریگر DB | مسدود | انتشار رویداد برای اشیاء EPI سرکوب می‌شود. پس تاریخچه تغییرات، به‌روزرسانی زنده UI، Webhook و تریگر Workflow وجود ندارد (زنده: UI بدون reload به‌روز نشد). | گیت EPI به `buildEventRecordAccessGate` اضافه شود (S5). سپس رویدادها منتشر شوند و هر مشترک از گیت عبور کند. Timeline با `linkedRecordId` غیر relation نیاز به گیت خواندن دارد. | `engine/twenty-orm/repository/workspace-repository.ts:1874-1885` |
| F8 | فایل، پیوست، یادداشت و وظیفه | مسدود | پیوند به رکورد EPI رد می‌شود. فیلد FILES کل شیء را deny می‌کند. | گیت reference خواندن از قبل هست (هدف باید قابل خواندن باشد). اجازه پیوند وقتی هدف برای نقش `readAndUpdate` پذیرفته باشد. | `.../resolve-entity-permission-scope-write-refusal.util.ts:80-91`، `.../get-entity-permission-scope-index.util.ts:115-121,173-179` |
| F9 | رکوردهای موجود پیش از فعال‌سازی | محدود | binding فقط وقتی پیوند ورودی نباشد ثبت می‌شود، اما ردیف‌های `scopeId IS NULL` شیء را بررسی نمی‌کند. پس از ثبت، این ردیف‌ها برای همه پنهان می‌شوند و راه بومی برای تعیین scope ندارند (F3). | `registerBinding` تا وقتی ردیف بدون scope معتبر وجود دارد رد شود و تعیین تکلیف پیش از فعال‌سازی انجام شود. یا F3 اجازه NULL به scope مجاز را برای اپراتور بدهد. | `.../entity-permission-scope-declaration.service.ts:277-353` |
| F10 | مدیران چند تیم | محدود | هر کاربر یک نقش دارد، پس هر ترکیب تیم یک نقش بومی لازم دارد. | همان نقش بومی؛ تعداد نقش‌ها با ترکیب‌ها رشد می‌کند. | — |
| F11 | دسترسی Admin | محدود | Admin هیچ رکورد EPI نمی‌بیند و grant نمی‌پذیرد (`isEditable=false`). | نقش اپراتور بومی با grant صریح | — |
| F12 | Workflow و Automation | محدود | اجرای دستی با نقش آغازگر scoped است. اجرای خودکار با نقش Admin هیچ رکورد EPI نمی‌بیند. | نقش Automation با grant صریح برای اپ استاندارد (R4) | `modules/workflow/workflow-executor/services/workflow-execution-context.service.ts:101-117` |
| F13 | جستجوی سراسری | سالم یا محدود | با لیست object، scoped است. بدون لیست، برای نقش‌های محدود به‌طور بومی رد می‌شود. | — | `engine/core-modules/search/services/search.service.ts:112-127` |
| F14 | فیلتر، شمارش و group-by | سالم | زنده: POC-03 و POC-08 | — | — |
| F15 | گزارش‌ها و داشبوردها | سالم در سورس، **شکاف اثبات** | chart از group-by runner با context کاربر استفاده می‌کند. روی شیء EPI به‌صورت زنده آزمایش نشده است. | آزمون زنده | `modules/dashboard/chart-data/services/chart-data-query.service.ts:248-262` |
| F16 | خروجی CSV کلاینت | سالم | CSV واقعی برابر scope است (زنده). | — | — |
| F17 | خروجی غیرهمزمان | مسدود | رد صریح برای اشیاء EPI. فلگ async هم در workspace غیرفعال است. | خواندن صفحه‌ها با context کاربر از قبل هست. باز کردن آن فقط با بازبینی دوباره مجوز در هر صفحه. | `engine/core-modules/record-export/services/record-export.workspace-service.ts:563-577` |
| F18 | روابط مستقیم، معکوس و چندسطحی | سالم یا محدود | زنده: nested و reverse scoped هستند. از عمق ۳ به بعد فقط reference خالی مجاز است. | — | `.../build-entity-permission-scope-gate.util.ts:26-27,146-152` |

## ۵. موجودیت‌های پویا و چرخه عمر متادیتا

| شناسه | ضعف | رفتار فعلی | محافظت بومی موجود | ریسک | راهکار اصلاحی | فایل و خط سورس |
|---|---|---|---|---|---|---|
| M1 | موجودیت‌های استاندارد پشتیبانی نمی‌شوند (Person، Company و …) | فقط شیء سفارشی فعال، غیرسیستمی و خارج از `STANDARD_OBJECTS` می‌تواند Anchor، رجیستری یا bound باشد. | — | محدودیت عملکردی مهم | تصمیم معمار. اشیاء استاندارد پیوندهای سیستمی گسترده دارند (Timeline، note، task، attachment) و `assertNoLinkedRows` ثبت آن‌ها را رد می‌کند. | `.../get-entity-permission-scope-index.util.ts:55-64` |
| M2 | موجودیت سفارشی جدید بدون تغییر سورس | ممکن است. فقط سه mutation ثبت لازم است (زنده: POC-07). | — | سالم | — | — |
| M3 | تغییر نام، حذف یا غیرفعال‌سازی فیلد، تغییر نوع یا مقصد relation | تغییر نام بی‌خطر است (نام ستون زنده خوانده می‌شود). حذف یا غیرفعال‌سازی deny می‌کند (G1). تغییر type یا relationTarget در API بومی ممکن نیست. تغییر `relationType` در `universalSettings` تأیید نشده است (در صورت عبور deny می‌شود). | validator بومی relation | در دسترس‌بودن (G1) | G1 | `engine/metadata-modules/flat-field-metadata/constants/flat-field-metadata-relation-properties-to-compare.constant.ts:3-16` |
| M4 | App Apply، uninstall و Manifest sync | اشیاء اپ برای EPI «سفارشی» حساب می‌شوند. sync با `inferDeletion` و `isSystemBuild` آن‌ها را حذف می‌کند و نتیجه deny است. نصب مجدد با همان universalIdentifier ممکن است declaration فعال را بدون بررسی مجدد «پیوند قبلی» اعمال کند. | — | **شکاف اثبات** | validator G1 در مسیر system build. forget اجباری پیش از uninstall. | `engine/core-modules/application/application-manifest/application-sync.service.ts:344-447`، `application-manifest-migration.service.ts:169-247` |
| M5 | Migration و ارتقای نسخه Twenty | هیچ upgrade command ردیف‌های keyValuePair سطح workspace یا universalIdentifier اشیاء را بازنویسی نمی‌کند. 2-19 فیلد `name` اشیاء سفارشی را بازنویسی می‌کرد (تاریخی). نتیجه هر بازنویسی آینده deny است. | — | پایین. **شکاف اثبات** برای نسخه‌های آینده. | یک بررسی فقط-خواندنی اعتبار declaration پس از هر ارتقا (query موجود `entityPermissionScopeDeclaration` و index). | `database/commands/upgrade-version-command/2-19/...backfill-deterministic-field-universal-identifiers.command.ts:279-282` |
| M6 | مدیریت تنظیمات با امکانات بومی | فقط mutationهای GraphQL متادیتا با مجوز ROLES هستند و UI ندارد. Audit در همان ردیف نگه داشته و به ۲۰۰ مورد محدود می‌شود. | SettingsPermissionGuard(ROLES) | محدودیت عملکردی و حاکمیتی | صفحه تنظیمات در UI نقش‌ها (خارج از این ممیزی). Audit به event log بومی هم ارسال شود. | `engine/twenty-orm/entity-permission-scope/constants/entity-permission-scope-declaration-key.constant.ts:4`، `.../entity-permission-scope-declaration.service.ts:658-667` |
| M7 | تفکیک مجوز ROLES و DATA_MODEL | تغییر declaration نیاز به ROLES دارد، اما حذف وابستگی‌ها فقط DATA_MODEL می‌خواهد. | — | همان G1 | G1 | — |

## ۶. انطباق با اصول معماری

| اصل | وضعیت |
|---|---|
| نقش‌ها و مجوزهای بومی | رعایت شده (grant صریح بومی روی نقش). |
| بدون سیستم موازی نقش، کاربر یا ACL | رعایت شده. declaration فقط شناسه‌ها را نگه می‌دارد. |
| بدون Enterprise | رعایت شده. هیچ مسیر لایسنس یا entitlement لمس نشده است. |
| بدون کد اختصاصی برای هر موجودیت | رعایت شده (POC-07). |
| کنترل در سرور | رعایت شده، به‌جز S1 تا S4: مسیرهای bypass بومی. |
| پیش‌فرض بدون دسترسی | برای EPI رعایت شده. برای موجودیت‌های غیر EPI نه (R2، R3). مرز superuser: G3. |
| ممنوعیت حذف وابستگی در حال استفاده | **رعایت نشده** (G1، G2، F9). |
| حفظ امکانات بومی | محدود (F2، F3، F6، F7، F8، F12). |

## ۷. فهرست تجمیعی اصلاحات ضروری (یک تسک توسعه)

اصلاحات امنیتی، همه با الگوی موجود `common-api-context-builder` یا repository با نقش کاربر و بدون معماری جدید:

1. **S1:** `navigate-app-tool.ts` به‌جای bypass با `rolePermissionConfig` نقش زمینه ابزار بخواند.
2. **S2:** `enrichFormStepResponse` با `rolePermissionConfig` اجرای Workflow بخواند، یا شیء EPI را رد کند.
3. **S3:** `resolveRecordIdentifier` در publisher با auth context مالک یا سازنده آیتم صدا زده شود. در fallback سیستمی برای شیء EPI `null` برگردد.
4. **S4:** `RelatedPersonIdsService` پیش از walk، ریشه را با repository نقش کاربر بخواند و در صورت نبودن رد کند.
5. **S6 (defense in depth):** اشیاء EPI از `enrichRecordsWithRelations` حذف شوند.

اصلاحات وابستگی و چرخه عمر (اصل ممنوعیت حذف):

6. **G1:** validator در `flat-object`، `flat-field` و `flat-index` metadata validator که برای وابستگی‌های declaration فعال، delete، `isActive=false`، `isUnique=false` و تغییر relation را رد کند، شامل system build و app sync.
7. **G2:** soft-delete ردیف رجیستری دارای رکورد وابسته رد شود.
8. **F9:** `registerBinding` تا وقتی ردیف بدون scope معتبر وجود دارد رد شود.

آزمون‌های لازم برای بستن شکاف اثبات، پس از اصلاح:

9. یک بار آزمون زنده هدفمند S1 تا S4، G1، G2 و F9.
10. داشبورد و chart روی شیء EPI.
11. چرخه App uninstall/reinstall (M4).

**نیازمند تصمیم معمار (در تسک بالا گنجانده نشود):**

- قفل نقش پیش‌فرض صفر (R2)
- sentinel مقابل حذف ردیف در دیتابیس (G3)
- پشتیبانی اشیاء استاندارد (M1)
- بازکردن کنترل‌شده امکانات مسدود: F2، F3، F6، F7، F8، F12 و F17
- نقش Automation (R4)
- UI مدیریت و Audit بومی (M6)
- آزمون استقرار چند instance (S11)
- اصلاح ترتیب حذف نقش بومی (R8)

## منابع

- سورس در Baseline بالا.
- شواهد زنده: [EPI-HARDENING-REPORT](EPI-HARDENING-REPORT.md) و پوشه [`hardening/`](hardening/).
- بازبینی معمار: [EPI-ARCHITECT-REVIEW](EPI-ARCHITECT-REVIEW.md).
- مسیرهای بومی با سه ممیزی فقط-خواندنی سورس استخراج شدند. ادعاهای کلیدی (R4، R8، S1 تا S4، G1، G2) در این گزارش مستقیماً در سورس بازبینی شدند. موارد علامت‌خورده با **شکاف اثبات** تأیید نشده‌اند.
