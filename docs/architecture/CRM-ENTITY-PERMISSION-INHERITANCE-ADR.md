# CRM — وراثت مجوز Entity مرجع (Entity-Based Permission Inheritance)

**تاریخ:** ۱۴۰۵/۱۰/۰۱ (2026-12-22)  
**وضعیت:** PROPOSED_ARCHITECTURE / SOURCE_AUDITED / POC_NOT_RUN  
**مبنای ممیزی:** feat/crm129-g040-fast-dev @ 676b3f9720250c09ae397e73694bcb7fefed92a9  
**ماهیت:** ثبت ایده مالک برای تکامل طراحی؛ نه دستور اجرای Cursor، نه مجوز تغییر هسته/نقش/داده، نه مرحله جدید حسابداری یا پذیرش production. بررسی POC فقط پس از تحویل و ممیزی تسک فعلی و با تصویب جداگانه مالک. این سند عمداً از Goal 040 جداست.

## ۱. مسئله و ایده مالک

در CRM فعلی هر رکورد می‌تواند یک مسئول انسانی داشته باشد. نیاز جدید این است که چند کاربر بتوانند روی همان مشتری، فرصت، وظیفه یا پیش‌فاکتور همکاری کنند و کاربران خارج از دامنه کاری نتوانند رکورد را ببینند یا تغییر دهند.

**ایده اصلی مالک:** موتور Twenty هنگام ایجاد Entity داینامیک مجوز مؤثر آن را برای نقش‌های موجود محاسبه می‌کند. به‌جای ایجاد نقش‌ها، عضویت‌ها و ACL مستقل، یک Entity داینامیک به‌عنوان **مرجع مجوز (Permission Anchor)** برای دامنه کاری ایجاد شود؛ دسترسی کاربران به آن مرجع از تنظیمات استاندارد نقش‌های Twenty تعیین گردد؛ رکورد کسب‌وکار علاوه بر مسئول فعلی به یک مرجع دسترسی متصل شود و مجوز آن را به ارث ببرد.

اصل راهبردی: **یک منبع حقیقت برای Role و Object Permission؛ یک لایه مستقل و جامع برای تفسیر وراثت.** کاربران، نقش‌ها، مجوزهای object/field، فرم‌ها، Viewها، جداول و API استاندارد حفظ شوند. فیلتر نمایشی جایگزین مرز امنیتی نیست. در صورت عدم اثبات امنیت تمام مسیرهای لازم، طراحی محدود یا رد شود.

## ۲. شواهد ممیزی واقعی سورس

این یافته‌ها source audit هستند؛ نمونه عملی دو تیم و یک Entity هنوز ساخته یا آزموده نشده. مسیرهای پیوندشده در همان ریپو و baseline بالا قابل بررسی‌اند.

| یافته | منبع | نتیجه معماری |
|---|---|---|
| مجوز هر Role برای هر ObjectMetadata ID محاسبه می‌شود. | [WorkspaceRolesPermissionsCacheService](../../packages/twenty-server/src/engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts) | برای هر نقش و Entity، read/update/soft-delete/destroy و مجوزهای field محاسبه می‌شوند. |
| default نقش و override مخصوص Entity، مجوز مؤثر object را تعیین می‌کنند. | [ObjectPermissionEntity](../../packages/twenty-server/src/engine/metadata-modules/object-permission/object-permission.entity.ts)، [ObjectPermissionService](../../packages/twenty-server/src/engine/metadata-modules/object-permission/object-permission.service.ts) | ایجاد Entity تازه الزاماً رکورد objectPermission جداگانه برای همه نقش‌ها نمی‌سازد؛ cache مجوز مؤثر را محاسبه می‌کند. Anchor جدید ممکن است به‌واسطه default بازِ یک Role ناخواسته مجاز باشد. |
| هر کاربر در هر Workspace یک نقش اصلی دارد. | [RoleTargetEntity](../../packages/twenty-server/src/engine/metadata-modules/role-target/role-target.entity.ts) | قید unique روی workspaceId/userWorkspaceId؛ نمی‌توان چند نقش مستقل را به یک کاربر stack کرد. یک Role می‌تواند هم‌زمان مجوز چند Anchor داشته باشد. |
| App acting for user به Role کاربر و Role برنامه محدود می‌ماند. | [resolveRoleIdsForUser](../../packages/twenty-server/src/engine/twenty-orm/utils/resolve-role-ids-for-user.util.ts) | برنامه نباید جای Role کاربر را بگیرد یا دسترسی او را افزایش دهد؛ intersection حفظ شود. |
| رابطه پویا به ObjectMetadata موجود متصل می‌شود و رابطه داده است. | [FieldMetadataEntity](../../packages/twenty-server/src/engine/metadata-modules/field-metadata/field-metadata.entity.ts) | داشتن رابطه خودبه‌خود مجوز Entity مقصد را به رکورد مبدأ منتقل نمی‌کند. |
| ViewFilter به view/field/operand/value مربوط است. | [ViewFilterEntity](../../packages/twenty-server/src/engine/metadata-modules/view-filter/entities/view-filter.entity.ts) | View تیمی سودمند است اما مرز امنیتی نیست؛ حذف فیلتر نباید دسترسی اضافه بدهد. |
| RLS و وراثت/اشتراک واقعی رکورد بومی Enterprise هستند. | [RowLevelPermissionPredicateService](../../packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service.ts)، [RecordSharingFeatureService](../../packages/twenty-server/src/engine/core-modules/record-share/services/record-sharing-feature.service.ts)، [resolveRecordShareGateKind](../../packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-record-share-gate-kind.util.ts) | مدیریت RLS نیاز به plan و entitlement معتبر دارد؛ record sharing نیز entitlement دارد. در حالت غیرفعال، PRIVATE/INHERITED می‌توانند open شوند. تنظیم آن‌ها به‌تنهایی راه‌حل امن بدون لایسنس نیست. |
| Dev محدودیت لایسنس را قبلاً تأیید کرده است. | [SYNC-HISTORY-REPORT](goal-040/verification-sync-history/SYNC-HISTORY-REPORT.md)، F05b | ROW_LEVEL_PERMISSION_FEATURE_DISABLED / BLOCKED_BY_ENTERPRISE_LICENSE؛ نه PASS، نه قابلیت قابل استفاده بدون مجوز. |
| اعمال شروط دسترسی روی aliasهای QueryBuilder و کنترل عملیات در لایه مشترک وجود دارد. | [WorkspaceRepository](../../packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts)، [isObjectOperationPermitted](../../packages/twenty-server/src/engine/twenty-orm/utils/is-object-operation-permitted.util.ts)، [buildRowAccessPolicy](../../packages/twenty-server/src/engine/twenty-orm/utils/build-row-access-policy.util.ts) | نقطه اتصال **بالقوه** policy مستقل پیش از اجرای query و برای joins؛ پوشش تمام مسیرها هنوز اثبات نشده است. |
| CRUD استاندارد از Common API query runners استفاده می‌کند. | [FindRecordsService](../../packages/twenty-server/src/engine/core-modules/record-crud/services/find-records.service.ts)، [CommonFindManyQueryRunnerService](../../packages/twenty-server/src/engine/api/common/common-query-runners/common-find-many-query-runner.service.ts)، [UpdateRecordService](../../packages/twenty-server/src/engine/core-modules/record-crud/services/update-record.service.ts) | حفظ UI استاندارد و استفاده مجدد از موتور امیدوارکننده است؛ search/export/events/files/automation و مسیرهای اختصاصی باید جداگانه ممیزی شوند. |
| Record Access فعلی مسئول فردی و وابستگی مشتری را دارد. | [assignee-field](../../packages/twenty-apps/internal/record-access/src/domain/assignee-field.ts)، [assigned-records.role](../../packages/twenty-apps/internal/record-access/src/roles/assigned-records.role.ts)، [CustomerOwnershipService](../../packages/twenty-server/src/modules/record-access/services/customer-ownership.service.ts) | assignee رابطه به workspaceMember دارد؛ نقش فردی فعلی RLS دارد و برای ایجاد/تخصیص محافظت‌های موجود دارد. آن‌ها را حفظ می‌کنیم. |

**مرز قطعیت:** Entity، relation و Object Permission بومی قابل استفاده‌اند. اما بدون policy مستقل، مجوز مرجع به رکورد کسب‌وکار سرایت نمی‌کند. هیچ ادعای وراثت بدون توسعه یا تضمین پوشش تمام مسیرهای استاندارد نداریم.

## ۳. مدل پیشنهادی اولیه (نه طراحی قطعی پیاده‌سازی)

### ۳.۱. سه مفهوم، نه موتور نقش موازی

1. **Permission Anchor:** یک ObjectMetadata واقعی و مستقل برای هر دامنه کاری؛ مثلاً فروش تهران و فروش اصفهان. می‌تواند Entity داینامیک کم‌داده/بدون اطلاعات عملیاتی باشد؛ مجوز فقط در صفحه native Roles/Object Permissions مدیریت می‌شود. **یک رکورد به ازای هر تیم در یک Entity مشترک Anchor مستقل نیست:** مجوز object روی همه رکوردهای همان Entity یکسان است.
2. **Access Scope registry:** در صورت نیاز به رابطه native یکنواخت، یک Entity سبک و محافظت‌شده (نام پیشنهادی accessScope) با نام نمایشی و شناسه پایدار Anchor ObjectMetadata (ترجیحاً universal identifier و resolve معتبر ID در همان workspace). صرفاً نگاشت metadata است، نه جدول عضویت، grant، Role یا ACL. فیلدهای امنیتی و lifecycle فقط توسط مدیر مجاز. انتخاب بین registry و مدل relation/morph بومی پس از POC؛ ObjectMetadata خودش رکورد عادی Workspace نیست، اتصال مستقیم relation به آن باید اثبات شود.
3. **Business record:** فیلد بومی فعلی assignee مسئول فردی باقی بماند. یک relation بومی جداگانه accessScope (نام پیشنهادی) به مرجع دسترسی اضافه شود. POC: فقط یک scope در هر رکورد؛ چند نقش/تیم با مجوز همین Anchor می‌توانند روی آن کار کنند. تنظیمات object/field و نوع relation با شناسه metadata پایدار validate شوند، نه label یا payload کلاینت.

    کاربر + Role موجود Twenty
             │
      Native Object/Field Permissions
        ├── Entity کسب‌وکار (مشتری)
        └── Entity مرجع (فروش تهران)
                  ▲
       رکورد مشتری ── AccessScope
                  │
       سیاست مستقل: اشتراک مجوز پایه و مرجع
                  │
           UI / API / Query استاندارد

### ۳.۲. فرمول مجوز مؤثر

برای رکوردی در Entity مشمول policy:

    effective(actor, record, operation)
      = nativePermission(actor, businessEntity, operation)
      AND nativeFieldRestrictions(actor, businessEntity, requestedFields)
      AND nativePermission(actor, resolvedAnchorEntity, correspondingOperation)
      AND validScopeBinding(workspace, record, metadata)
      AND allExistingApplicableSecurityRules

- read فقط در صورت مجوز native read روی Entity کسب‌وکار و Anchor. create/update/soft-delete/destroy/restore طبق معنای موجود OperationType و تصمیم صریح مجوز مرجع. update روی Anchor به معنی مجوز تغییر مرجع رکورد نیست؛ base permission و field restrictions همچنان لازم‌اند. عملیات با semantics مبهم (از جمله merge/restore) تا تصویب و اثبات deny شوند.
- **Fail closed:** Anchor ناشناخته، حذف‌شده، غیرفعال، foreign workspace، registry نامعتبر، metadata ناسازگار، Role ناشناخته، scope تهی یا cache نامعتبر مجوز ایجاد نکند. Entity غیرمشمول policy رفتار قبلی را حفظ کند؛ opt-in مشخص، نه فعال‌سازی خودکار سراسری.
- قبل از activation روی داده واقعی، همه رکوردهای موجود scope معتبر و تصمیم مالک داشته باشند؛ هیچ backfill حدسی یا تبدیل null به public. scope تهی در Entity مشمول = بدون دسترسی عادی؛ صف بدون تخصیص نیازمند سیاست مشخص مالک.
- قواعد فعلی assignee و هر Enterprise policy مجاز در آینده پابرجا هستند. شرط جدید اضافی و محدودکننده است، نه bypass یا حذف شرط موجود. تغییر مدل restricted-member از فرد به تیم نیازمند تصمیم مالک؛ نقش‌های فعلی بدون تصویب تغییر نکنند. POC با نقش‌های آزمایشی native و داده مصنوعی.

### ۳.۳. مثال کسب‌وکار

| نقش native | مجوز مشترک مشتری | Anchor فروش تهران | Anchor فروش اصفهان | نتیجه |
|---|---|---|---|---|
| فروش تهران | read/update | read/update | explicit deny | فقط تهران |
| فروش اصفهان | read/update | explicit deny | read/update | فقط اصفهان |
| ناظر فروش | read | read | read | مشاهده هر دو، بدون ویرایش |
| مدیر فروش | read/update | read/update | read/update | هر دو با عملیات مجاز |
| فاقد مجوز مشتری | deny | read/update | read/update | هیچ مشتری، حتی با مجوز Anchor |

علی و رضا با Role فروش تهران روی همان مشتری با scope تهران کار می‌کنند؛ مسئول فردی مشتری همچنان علی است. تغییر مسئول انسانی به‌تنهایی scope را عوض نمی‌کند. سلب حق Anchor از Role دسترسی همه اعضای آن Role به دامنه را حذف می‌کند بدون تغییر تک‌تک رکوردها.

**محدودیت:** کاربری که هر دو دامنه را می‌خواهد می‌تواند Role native با هر دو مجوز داشته باشد. اعضای یک Role مجموعه یکسان مجوز Anchor دارند. ترکیب‌های فراوان و اختصاصی کاربران می‌تواند تعداد Roleها را زیاد کند. عضویت دلخواه چندتیمی مستقل از نقش به‌طور کامل با این مدل تضمین نمی‌شود؛ نقش per-user یا عضویت/مجوز موازی مخفی ممنوع. تعداد ترکیب واقعی Role/Team پیش از توسعه عمومی ارزیابی شود.

## ۴. مدیریت، ایمنی و نحوه ادغام

- ساخت Anchor، تخصیص مجوز native و binding فقط از مسیر پشتیبانی‌شده metadata/role و مدیر مجاز. برای نقش‌های عادی Anchor جدید پیش‌فرض بسته یا explicit deny تا grant آگاهانه؛ default broad role منبع grant ناخواسته نباشد. اضافه کردن Anchor نباید سایر مجوزها را تغییر دهد.
- داشتن مجوز کار روی رکورد کافی نیست تا کاربر خود را مجاز کند. ساخت/تغییر Anchor/registry/Role و تغییر scope فقط با اختیار مدیریتی صریح. worker عادی نتواند رکورد را به scope خود منتقل، anchor ID جعل یا registry را تغییر دهد.
- create/update/reparent، old row و new row، منبع و مقصد با actor واقعی بررسی شوند؛ bulk/import/upsert/delete/merge/restore همین شرط. تغییر scope atomic، stale role/schema یا مقصد invalid باعث refusal. حذف Anchor یا scope پرکاربرد محافظت شود؛ نه cascading حذف رکوردهای کسب‌وکار، نه migration تخریبی.
- برای application/API-key/automation، auth context واقعی و computed permissions موجود به کار رود. App-on-behalf-user نمی‌تواند مجوز نقش کاربر را افزایش دهد. Server/system path فقط محدود، ممیزی‌شده و با purpose تعریف‌شده؛ API privileged عمومی به‌عنوان workaround ممنوع.
- اعمال policy در SQL، مستقل از فیلتر کلاینت، قبل از limit/count/aggregate؛ allowed Anchor IDs از مجوز native و binding معتبر resolve شود و از شرط پارامتری/semijoin یا معادل استفاده شود. دانلود همه رکوردها به مرورگر، list-of-record-IDs per user، N+1 و client-side filtering به‌عنوان security ممنوع. Index مناسب scope/registry و cache invalidation هم‌راستا با مجوز native؛ bounded work.
- نقطه اتصال پیشنهادی لایه عمومی query/repository و mutation validation است. هنوز extension point رسمی که تمام سطوح را پوشش دهد اثبات نشده. اثبات مسیر read، joins، nested relations و mutation، paths خارج از ORM مثل گزارش اختصاصی، search/export، file/timeline، background/automation و event/realtime الزامی؛ عدم پوشش یک سطح مهم باید به denial صریح یا مانع POC ختم شود، نه PASS.
- کد دارای نشانه Enterprise را کپی یا فعال نکنیم؛ entitlement/feature flag تغییر نکند و predicate مستقیم در DB نوشته نشود. Custom Anchor Policy مستقل، در لایه عمومی و با رعایت مجوز کد؛ بدون استفاده غیرمجاز از قابلیت پولی. هر ابهام لایسنس و مرز جداگانه ماژول پیش از توسعه/انتشار تعیین تکلیف شود.

## ۵. رابطه با معماری‌های موجود

- [CRM-DEPARTMENT-TASKS-NATIVE-METADATA](CRM-DEPARTMENT-TASKS-NATIVE-METADATA.md) چهار Entity وظیفه مستقل دپارتمانی را به‌عنوان راه‌حل موقت ثبت کرده؛ طرح حاضر گزینه عمومی آینده برای **یک Entity مشترک با چند scope** است. سند قبلی، مرزهای امنیتی و release hold را خودکار لغو نمی‌کند. مهاجرت/ادغام چهار object در صورت ضرورت، تصمیم مستقل با حفظ ID/data/history می‌خواهد. مسئول فردی و کار تیمی دو مفهوم متفاوت‌اند.
- Record Access و CustomerOwnershipService موجود حفظ شوند. از تجربه assignment guard و وابستگی مشتری استفاده شود، ولی منطق hard-coded مشتری/triggerهای آن به همه Entityها تعمیم داده نشود. ارث‌بری scope فرزند (پیش‌فاکتور، تعامل، فایل...) تصمیم صریح per-object با metadata و رابطه معتبر است، نه inheritance کور هر relation. POC فقط scope مستقیم است؛ چندمرجعی/زنجیره‌های بازگشتی تعویق.
- برنامه ۲۰ مرحله‌ای حسابداری و T19/T20/R07/G0/G1/G2، مجوز اتصال آسان و Enterprise F05b بدون تغییر. این سند جایگزین هیچ گیت امنیتی/مالی یا پذیرش قبلی نیست.

## ۶. گزینه‌های مقایسه‌شده

| گزینه | مزیت | محدودیت / تصمیم |
|---|---|---|
| Team Entity + Viewهای فیلترشده | سریع و بومی | صرفاً UX، نه امنیت محرمانگی؛ رد به‌عنوان authorization. |
| یک Entity عملیاتی جدا به‌ازای هر تیم | Object Permission بومی؛ بدون row policy | مناسب تقسیم عملیاتی موقت؛ تکه‌تکه شدن داده و روابط و مشکل همکاری روی رکورد مشترک. |
| ACL/Role موازی یا per-user role | انعطاف بالا | دو منبع حقیقت، پیچیدگی و ریسک؛ ناسازگار با هدف مالک. رد در POC. |
| Enterprise RLS/record sharing با مجوز معتبر | قابلیت رسمی | راهکار معتبر با entitlement؛ بدون مجوز فعال نشود. خارج از هدف فعلی. |
| **Permission Anchor + native roles + policy مستقل** | Entity پویا، Role/field/operation و UI استاندارد | گزینه منتخب برای طراحی/POC؛ اثبات scope فراگیر و محدودیت یک Role اصلی/کاربر، نه production. |

## ۷. طرح POC و معیار پذیرش پیشنهادی (هنوز مجوز اجرا نیست)

**پیش‌شرط:** تسک نهایی حسابداری تحویل و ممیزی شود؛ مالک محدوده و زمان POC را تأیید کند. ابتدا ممیزی read-only extension points عمومی، مسیرهای bypass، relation/lifecycle، cache/realtime، role ترکیب‌ها و نگهداشت در upgrade. هیچ تغییر عملیاتی روی Person/Quotation واقعی، Roleهای موجود، اتصال آسان یا محیط intranet.

POC: دو Anchor داینامیک مصنوعی، یک Entity کسب‌وکار مصنوعی مشترک، scope registry در صورت انتخاب، Roleهای آزمایشی native (تهران، اصفهان، ناظر هر دو، مدیر، فاقد مجوز پایه) و کاربران non-admin ایزوله. فقط native table/form/record/API/view؛ نه custom page. محیط/fixture فقط با تأیید مالک و حفظ Dev :3001، بدون credential/داده واقعی. آزمون هدفمند و یک Fast Build متناسب با تغییر؛ این سند یک task اجرایی نیست.

| ID | مدرک پذیرش |
|---|---|
| EPI01 | Anchor و Entity با metadata بومی پایدار؛ مجوز Anchor در UI استاندارد نقش‌ها قابل مدیریت؛ نصب تکراری بدون duplicate؛ Anchor تازه برای نقش عادی fail-closed و نه open ناخواسته. |
| EPI02 | دو کاربر یک Role روی همان رکورد مجاز کار کنند؛ Roleهای تهران/اصفهان فقط دامنه خود، ناظر read هر دو و نه ویرایش، مدیر با grant صریح؛ فاقد مجوز base حتی با Anchor مجاز رد شود. |
| EPI03 | native list/table/record/board، direct URL/ID، relation picker/join، REST/GraphQL، search، count/aggregate/pagination و export نتیجه محدود یکسان؛ هیچ leak نام/ID/count. |
| EPI04 | create/update/bulk/import/upsert/delete/restore/merge و assignment old/new scope بر اساس base و anchor؛ عدم self-grant، stale/missing/foreign scope denied. semantics تعیین‌نشده صریحاً refuse. |
| EPI05 | revoke anchor و تغییر Role باعث سلب دسترسی بدون تغییر رکوردها شود؛ cache invalidation/restart/concurrency، actor واقعی، scope reassignment atomic/auditable؛ عدم دسترسی بعد از revocation. |
| EPI06 | automation/API-key/app-on-behalf-user، field restrictions و system actor کنترل‌شده؛ بدون مسیر privileged عمومی؛ هیچ grant پنهان از Role برنامه به شخص. |
| EPI07 | event/realtime/notification، relation child، files/timeline/reports و مسیرهای اختصاصیِ در محدوده بدون leak؛ مسیرهای اثبات‌نشده deny امن یا blocker، نه PASS. |
| EPI08 | Entity پویا دوم فقط با metadata/registration فعال شود، بدون کپی UI یا کد per-entity؛ تغییر label/name/invalid metadata fail closed؛ rules موجود assignee/RLS و Entityهای غیرمشمول حفظ شوند. |
| EPI09 | null/deleted/orphan scope و Role نامشخص منع دسترسی؛ lifecycle و rollback غیرتخریبی، default broad grants و concurrent metadata/role change پوشش داده شوند؛ بدون مداخله در لایسنس. |
| EPI10 | fixture چندصفحه‌ای، SQL predicate قبل از count/page، بدون N+1/full-load؛ ثبت query counts/p50/p95/index plan و مقایسه baseline، پاک‌سازی و حفظ digest داده/Role موجود. |

پس از POC فقط گزارش actual PASS/FAIL/BLOCKED/NOT_RUN و بازبینی مستقل. PASS محدود به محدوده اثبات‌شده است؛ همه Entityها/production بدون ممیزی قابل قبول نیستند. اگر مسیر عمومی امن بدون fork پرریسک یا مداخله در Enterprise ممکن نباشد، به‌صراحت دلیل و گزینه جایگزین ثبت شود.

## ۸. موارد باز برای پختگی طراحی

1. مدل انتخاب/تغییر accessScope چگونه با فرم و relation بومی نمایش یابد؟ registry با protected metadata ID بهتر است یا morph relation؟
2. تعداد واقعی Role/Team و ترکیب دسترسی کاربران چقدر است؟ آیا Anchor permissions native کفایت می‌کند یا membership مستقل لازم خواهد شد؟
3. مرز اختیار create/reassign/delete/restore و مدیریت صف unassigned دقیقاً چیست؟
4. Anchorها نباید منوی کاربر یا object list را بیهوده شلوغ کنند؛ نحوه مدیریت آن‌ها با UI بومی تعیین شود.
5. scope مستقیم/ارثی فرزندان و اشتراک چندمرجعی در آینده چگونه با assignee و تاریخچه سازگار شود؟
6. paths خارج از repository، raw SQL/custom services، indexing/search، events/automations قاطعانه ممیزی شوند. آیا توسعه ماژول مستقل عمومی با نقطه اتصال کوچک و upgrade-safe ممکن است؟
7. هزینه نگهداری، cache consistency، default grants، نصب/upgrade/rollback و سازگاری نقش‌های legacy ارزیابی شود.
8. مرز حقوقی/فنی مجوز کد عمومی و ماژول Enterprise پیش از انتشار بررسی شود.

**تصمیم فعلی:** ایده مالک از نظر native object-permission و metadata پویا با سورس سازگار و ارزشمند است؛ مشروط به اثبات وراثت امن بدون موتور موازی. تمام معیارهای POC در حال حاضر NOT_RUN هستند. هیچ توسعه، نقش، build، deployment، activation یا تسک جدید حسابداری از طریق ثبت این سند مجاز نشده است.

## ۹. ادامه ممیزی و handoff نمونه اولیه

در baseline `e661c189db00fec47a187b19c210c6b5068003cf` مسیرهای مشترک read/write، search/export، عامل اجرا، realtime و فایل مجدداً بررسی شدند. [سند اجرایی POC و ماتریس شواهد](CRM-ENTITY-PERMISSION-INHERITANCE-POC-HANDOFF.md) طرح محدود را دقیق می‌کند. وضعیت `SOURCE_REAUDITED / POC_DESIGN_READY / RUNTIME_NOT_RUN`؛ POC اجرا نشده است. ابتدا تحویل و راستی‌آزمایی A18 در Dev؛ سپس POC مصنوعی جداگانه بدون تغییری در رکوردها و نقش‌های واقعی یا Enterprise. هیچ گیت حسابداری بسته نشده است.

## ۱۰. مجوز آغاز نمونه اولیه

پس از ممیزی کامیت `7078820f7772a368daa0ed392ba9c95ed502d562`، گیت اصلاح A18 در محدوده Dev/Mock پذیرفته شد. به درخواست مالک، اجرای یک POC مصنوعی و ایزوله طبق [سند اجرایی](CRM-ENTITY-PERMISSION-INHERITANCE-POC-HANDOFF.md) مجاز است. وضعیت فعلی `READY_FOR_CURSOR_EPI_POC / RUNTIME_NOT_RUN`. فقط نقش‌ها/کاربران/Entityهای آزمایشی همین POC، بدون تغییر رکوردها و نقش‌های موجود، بدون اتصال آسان و بدون مداخله در Enterprise. پذیرش عمومی به گزارش و ممیزی مستقل پس از اجرای گیت‌ها وابسته است.


## 2026-12-22 — Independent POC review (supersedes initial POC_NOT_RUN status)

Native permission-anchor design is viable in the synthetic tested scope at `03095c05e590a04072c56512e65a98472bb0c7f3`; **CORRECTIONS_REQUIRED_BEFORE_ARCHITECT_EPI_POC_ACCEPTANCE**. The executed checks are preserved, but a protected fail-closed registration lifecycle, designated unique anchors, actual same-role team collaboration and secondary/concurrent path guarantees must be completed before accepting the POC. The concrete findings and single corrective task are in [EPI-ARCHITECT-REVIEW.md](goal-040/verification-epi-poc/EPI-ARCHITECT-REVIEW.md). No real business objects or production are approved for enrollment. This remains independent from accounting T01–T20.
