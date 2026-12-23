# ممیزی معماری حداقلی دسترسی سطح رکورد (Minimal Native Record Access)

**FINAL STATUS: `STOP_FOR_ARCHITECT_MINIMAL_RECORD_ACCESS_REVIEW`**

| مورد | مقدار |
|---|---|
| Repository | `mrnikiemami-code/crm-platform` |
| Branch | `feat/crm129-g040-fast-dev` |
| Baseline | `35fea989176d7a398d06b3460070d38e1fdde8c6` |
| نوع کار | ممیزی فقط-خواندنی سورس، به‌علاوه چند کوئری فقط-خواندنی روی دیتابیس Dev |
| ممیزی‌های پایه | [EPI-FINAL-GAP-AUDIT](verification-epi-poc/EPI-FINAL-GAP-AUDIT.md)، [POSTGRES-NATIVE-RLS-FEASIBILITY-AUDIT](POSTGRES-NATIVE-RLS-FEASIBILITY-AUDIT.md) |

**محدوده:** هیچ تغییری در سورس، دیتابیس، EPI، نقش‌ها یا کاربران داده نشد. Build، نصب و تست هم انجام نشد. مسیر فایل‌های سرور نسبت به `packages/twenty-server/src/` است.

**برچسب شواهد:**
- **[قطعی]** در سورس یا دیتابیس دیده شده است.
- **[فرضیه]** نتیجه منطقی از سورس است، اما اجرا نشده.
- **[نیازمند تست]** فقط با آزمون زنده قابل تأیید است.
- **[تخمین]** برآورد زمان یا حجم است.

---

## ۰. خلاصه مدیریتی

1. **[قطعی] نقطه مرکزی AGPL است.** `buildRowAccessPolicy` شرط دسترسی را داخل همان SQL اصلی (WHERE و JOIN) تزریق می‌کند. این فایل، تایپ‌ها، `combineSqlConditions` و `workspace-repository` برچسب Enterprise ندارند. پس می‌توان یک گیت جدید را بدون موتور مستقل در همین اسلات گذاشت.
2. **[قطعی] پروژه همین امروز به Enterprise وابسته است.** «دسترسی به رکوردهای تخصیصی» (مسئول = من) با Predicateهای RLS خود Twenty پیاده شده است. ۵ Predicate روی `person`، `eventLead`، `eventRegistration`، `registrationPayment` و `salesInteraction` در دیتابیس Dev فعال‌اند، و فایل‌های ساخت و رندر آن‌ها `@license Enterprise` دارند. این وابستگی باید حذف شود، چه EPI بماند چه نماند.
3. **[قطعی] EPI فعلی برای هر «گروه» یک شیء سفارشی مستقل (Anchor) لازم دارد**، به‌علاوه یک Registry. این پرهزینه‌ترین بخش EPI است و قابل حذف است.
4. **[قطعی] Realtime، Webhook، تریگر Workflow و تریگر Logic Function** همه از `RecordAccessPolicyService.buildEventRecordAccessGate` استفاده می‌کنند که **Enterprise** است، و آن سرویس گیت‌های غیربومی را نمی‌شناسد. به همین دلیل EPI رویدادها را خاموش کرده است. راه حفظ این امکانات، افزودن یک فیلتر AGPL در ۴ مصرف‌کننده است، نه تغییر فایل Enterprise.
5. **پیشنهاد: گزینه B.** EPI ساده شود و روی همان اسلات `buildRowAccessPolicy` بنشیند، با چهار حالت ساده: همه، مسئول، گروه و ارثی (به‌علاوه «هیچ» از مجوز بومی). Registry و Anchorها حذف شوند و همه محدودیت‌های EPI برداشته شوند. برآورد کامل، شامل بازگرداندن همه امکانات مسدود: **حدود ۲۸ تا ۴۲ روز کاری** [تخمین]. جزئیات در بخش ۱۰ آمده است.

---

## ۱. نقطه مرکزی کنترل دسترسی

### ۱.۱ مسیر فعلی [قطعی]

`buildRowAccessPolicy` چهار مرحله را به ترتیب اجرا می‌کند:

1. مجوز سطح شیء (`isObjectOperationPermitted`)
2. گیت EPI
3. گیت Record Share
4. Predicate نقش

حاصل، شرط‌های AND‌شده‌ای است که به‌صورت `open`، `denied` یا `gated` برمی‌گردد.
- `packages/twenty-server/src/engine/twenty-orm/utils/build-row-access-policy.util.ts:15-68`
- اعمال روی alias اصلی و همه JOINها، هر alias فقط یک بار: `engine/twenty-orm/repository/workspace-repository.ts:2088-2170`
- ورودی‌های subject و environment: `workspace-repository.ts:2205-2241`؛ `engine/twenty-orm/types/row-access-policy.type.ts:15-51`

### ۱.۲ وضعیت مجوز فایل‌ها [قطعی]

| فایل | مجوز | قابل استفاده؟ |
|---|---|---|
| `engine/twenty-orm/utils/build-row-access-policy.util.ts` | AGPL | بله (اسلات گیت) |
| `engine/twenty-orm/types/row-access-policy.type.ts` | AGPL | بله |
| `engine/twenty-orm/utils/combine-sql-conditions.util.ts` | AGPL | بله |
| `engine/twenty-orm/repository/workspace-repository.ts` | AGPL | بله |
| `engine/twenty-orm/utils/compute-permission-intersection.util.ts` | AGPL | بله |
| `engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts` | AGPL | بله (کش نقش و ارث سطح شیء) |
| همه فایل‌های `engine/twenty-orm/entity-permission-scope/**` (EPI) | AGPL، کد خود پروژه | بله |
| `engine/twenty-orm/utils/{build-row-level-permission-record-filter, render-row-level-permission-filter-to-sql, resolve-row-level-permission-record-filter, validate-rls-predicates-for-records, is-record-matching-rls-row-level-permission-predicate, resolve-workspace-member-predicate-value}.util.ts` | **Enterprise** | خیر |
| همه `engine/core-modules/record-share/**`، شامل `services/record-access-policy.service.ts` (گیت رویداد) | **Enterprise** | خیر |
| همه `engine/metadata-modules/row-level-permission-predicate/**` | **Enterprise** | خیر |

تعریف مجوز در `LICENSE` ریشه آمده است: فایل‌های دارای `/* @license Enterprise */` تحت AGPL نیستند.

### ۱.۳ آیا سه قابلیت مستقیماً در SQL اصلی ممکن است؟

| قابلیت | SQL پیشنهادی (در همان WHERE یا JOIN) | کوئری اضافه؟ | وضعیت |
|---|---|---|---|
| شخصی (مسئول) | `alias."<owner>Id" = :currentWorkspaceMemberId` | خیر؛ شرط ستونی و قابل استفاده با ایندکس FK | [قطعی] شناسه عضو در `authContext.workspaceMemberId` هست (`engine/twenty-orm/utils/resolve-principal-ids-from-auth-context.util.ts:29-33`). |
| گروهی | `alias."<scope>Id" = ANY(:allowedGroupRecordIds)`، و در صورت نیاز `AND EXISTS(group زنده)` | خیر؛ لیست از کش نقش می‌آید. | [فرضیه] الگوی `= ANY(:param)` همین الان در EPI استفاده می‌شود (`build-entity-permission-scope-gate.util.ts:80,108`). |
| ارثی | `EXISTS (SELECT 1 FROM parent p WHERE p.id = alias."<fk>Id" AND <گیت والد>)` با فراخوانی بازگشتی همان `buildRowAccessPolicy` | خیر؛ زیرکوئری داخل همان SQL | [قطعی] EPI این بازگشت را برای referenceها دارد (`build-entity-permission-scope-gate.util.ts:117-179`، عمق ۳). |

### ۱.۴ چه مقدار از EPI لازم است؟ [قطعی برای وضعیت فعلی، فرضیه برای پیشنهاد]

| بخش EPI | وضعیت | فایل |
|---|---|---|
| ذخیره declaration (KV)، قفل تراکنش، Audit و invalidation | **نگه‌داشتن** | `engine/metadata-modules/entity-permission-scope/services/entity-permission-scope-declaration.service.ts:600-690` |
| parse و fail-closed (malformed یعنی deny) | **نگه‌داشتن** | `engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util.ts`؛ `get-entity-permission-scope-index.util.ts:284-307` |
| گیت بازگشتی reference (ارث) | **نگه‌داشتن و تعمیم** | `build-entity-permission-scope-gate.util.ts:117-179` |
| Registry، Anchor به شکل شیء، Admission با grant صریح روی شیء Anchor | **حذف** | `get-entity-permission-scope-index.util.ts:94-145,397-439`؛ `resolve-admitted-anchor-universal-identifiers.util.ts:40-76` |
| فهرست ممنوعیت نوشتن (delete، restore، upsert، تغییر scope، پیوند) | **حذف** و جایگزینی با «شرط در WHERE به‌علاوه بررسی ردیف جدید» | `resolve-entity-permission-scope-write-refusal.util.ts:41-91` |
| سرکوب رویداد | **حذف** و جایگزینی با فیلتر AGPL رویداد | `workspace-repository.ts:1874-1885` |
| محدودیت «فقط اشیاء سفارشی» | **حذف** (پشتیبانی از استاندارد) | `get-entity-permission-scope-index.util.ts:55-64` |

حجم EPI: ۱۴ فایل منبع (حدود ۱۷۰۰ خط) و ۱۲ نقطه اتصال در فایل‌های دیگر [قطعی، شمارش git]. برآورد: حدود ۴۰ تا ۵۰ درصد آن قابل حذف است [تخمین].

---

## ۲. دسترسی شخصی (مسئول فروش)

**وضعیت فعلی [قطعی]:**
- نقش «دسترسی محدود به رکوردهای تخصیصی» در اپ `record-access` با Predicate Enterprise به شکل `IS me` تعریف شده است (`packages/twenty-apps/internal/record-access/src/roles/assigned-records.role.ts:51-213`).
- این ۵ Predicate در دیتابیس Dev فعال‌اند (کوئری روی `core."rowLevelPermissionPredicate"`).
- این Predicateها از مسیر manifest اپ نصب شده‌اند، که از چک «Enterprise plan + entitlement» در API عبور نمی‌کند. آن چک فقط در `row-level-permission-predicate.service.ts:559-571` است.
- مسیر خواندن، Predicateها را بدون چک مجوز اعمال می‌کند (`workspace-repository.ts:2218-2223`).
- سرویس پروژه، «محدود بودن» نقش را از وجود `rowLevelPermissionPredicates` تشخیص می‌دهد (`modules/record-access/services/customer-ownership.service.ts:181-190`).
- چهار شیء وابسته به‌صورت hardcoded تعریف شده‌اند و یک trigger دیتابیس دارند (همان فایل `:36-63`). این مخالف اصل «بدون کد اختصاصی برای هر موجودیت» است.
- **ریسک [فرضیه]:** در استقرار دارای billing، لغو entitlement با `RLS`، Predicate groupها را پاک می‌کند (`engine/core-modules/billing-webhook/services/billing-entitlement-sync.service.ts:118-122`). در نتیجه محدودیت نقش برداشته می‌شود و دسترسی باز می‌شود (fail-open). در self-host بدون billing این مسیر اجرا نمی‌شود.
- **سالم [قطعی]:** در ترکیب نقش کاربر و اپ، خواندن همچنان محدود است. فیلتر هر نقش جدا ساخته و AND می‌شود (`resolve-row-level-permission-record-filter.util.ts:22-39`). اشتراک Predicateها در intersection فقط برای insert guard است (`compute-permission-intersection.util.ts:10-29,143-145`).

**طرح جایگزین بدون Enterprise:**

| پرسش | پاسخ |
|---|---|
| رابطه مستقیم با WorkspaceMember | بله. فیلد MANY_TO_ONE به `workspaceMember` (مثل `assignee` یا `assignedTo`) را در تنظیم نقش انتخاب کنید. |
| مشاهده | `"<owner>Id" = :me` در WHERE |
| ایجاد، ویرایش و حذف | مجوز بومی نقش روی شیء، به‌علاوه همان شرط در WHERE برای update، softDelete و destroy. **[فرضیه]** چون `applyRowLevelPermissionPredicates` نوع عملیات را می‌گیرد (`workspace-repository.ts:2088-2101`). |
| انتقال مسئولیت | با **Field Permission بومی** (AGPL) روی فیلد مسئول: `canUpdateFieldValue=false` یعنی عضو محدود نمی‌تواند منتقل کند، و نقش مدیر می‌تواند. این الگو همین امروز روی `person.assignee` استفاده شده است (`assigned-records.role.ts:206-212`). |
| رکورد بدون مسئول | برای نقش «مسئول» دیده نمی‌شود (fail-closed). برای نقش «همه» دیده می‌شود. |
| هر موجودیت استاندارد یا سفارشی | بله؛ فقط وجود فیلد relation به `workspaceMember` لازم است. |
| بدون Registry، جدول واسط یا کوئری اضافه؟ | **بله** [فرضیه قوی]. شرط کاملاً ستونی است. Insert هم در حافظه روی payload بررسی می‌شود و کوئری ندارد. |

---

## ۳. دسترسی گروهی

**وضعیت EPI [قطعی]:** هر گروه یک **شیء سفارشی** Anchor است. Registry ردیف‌های گروه را به شناسه آن شیء نگاشت می‌کند، و نقش باید grant صریح روی خود شیء Anchor داشته باشد (`get-entity-permission-scope-index.util.ts:397-425`؛ `build-entity-permission-scope-gate.util.ts:101-110`). یعنی تعریف یک تیم جدید با ساخت یک شیء جدید همراه است.

**طرح ساده‌شده [فرضیه]:**
- **گروه = یک رکورد** از هر موجودیت تعیین‌کننده دامنه، مثلاً `تیم فروش` یا `شعبه`.
- رکوردهای کسب‌وکار با یک فیلد MANY_TO_ONE به آن وصل‌اند.
- **عضویت = نقش بومی:** تنظیم نقش برای هر شیء می‌گوید «گروه‌های مجاز = {رکوردهای A و B}».
- **SQL:** `alias."teamId" = ANY(:allowedIds)`

| پرسش | پاسخ |
|---|---|
| حذف Registry و Anchorها | بله؛ جدول یا شیء واسط لازم نیست. |
| چند کاربر روی رکوردهای مشترک | همه کاربرانِ نقش‌هایی که آن گروه را دارند. |
| کاربر در چند گروه | یک نقش با چند گروه (هر کاربر یک نقش دارد). مدیر چندتیمی یعنی یک نقش برای هر ترکیب، مثل امروز. |
| تغییر عضویت و لغو فوری | تغییر نقش کاربر یا گروه‌های نقش، سپس invalidation کش نقش (`invalidateAndRecompute`). مدل لغو مانند EPI است که پیش‌تر زنده اثبات شده. **[نیازمند تست]** برای مدل جدید. |
| بدون سیستم نقش یا کاربر موازی | بله؛ نگاشت فقط در تنظیمات نقش است. |
| حذف رکورد گروه | Hard delete با FK به `SET NULL` یعنی رکوردها بدون گروه و پنهان می‌شوند (fail-closed). Soft delete: با شرط `EXISTS(group live)` بسته می‌شود؛ یک lookup روی کلید اصلی. |
| جایگزین رد شده | عضویت داده‌محور (جدول واسط کاربر و گروه). انعطاف بیشتری دارد، اما در عمل «مدیریت کاربر موازی» است و یک زیرکوئری اضافه هم می‌خواهد. |

---

## ۴. ارث‌بری دسترسی

### ۴الف) ارث‌بری مجوز سطح موجودیت

- مثال: اگر نقش مجوز «اقلام فاکتور» را ندارد، به «فاکتور» هم دسترسی نداشته باشد.
- **محل [قطعی]:** کش نقش‌ها مقدار `canRead` و بقیه را برای هر نقش و شیء یک بار محاسبه می‌کند (`workspace-roles-permissions-cache.service.ts:118-200`).
- **طرح [فرضیه]:** یک گذر دوم بعد از حلقه، به شکل `canRead(invoice) &&= canRead(invoiceItem)` برای وابستگی‌های تعریف‌شده. نتیجه در کش ذخیره می‌شود و **هزینه برای هر رکورد صفر است**.
- جلوگیری از چرخه با validator گراف (DAG) هنگام ذخیره.

### ۴ب) ارث‌بری سطح رکورد

مثال: فاکتورها فقط اگر شرکتشان قابل‌دیدن باشد.

| موضوع | پاسخ |
|---|---|
| یک‌طرفه (فرزند از والد) | `EXISTS` روی والد با گیت والد [قطعی، الگوی EPI] |
| دوطرفه (والد از فرزند) | ممکن است (`EXISTS` روی فرزند)، اما با یک‌طرفه روی همان یال **چرخه** می‌سازد. فقط یکی از دو جهت برای هر یال مجاز باشد (validator). |
| چندسطحی | با بازگشت `buildRowAccessPolicy`: شرکت، فاکتور، اقلام، جزئیات یعنی ۳ زیرکوئری تودرتو روی PK. |
| انواع رابطه در Twenty | MANY_TO_ONE (ستون FK روی همین جدول)، ONE_TO_MANY (سمت معکوس همان)، MORPH (چند ستون FK، که با `OR` چند `EXISTS` بیان می‌شود). چندبه‌چند فقط با شیء واسط ممکن است، یعنی دو هاپ. |
| مستقیم، معکوس و واسط | مستقیم: MVP. معکوس: فاز دوم. واسط (مثل `noteTarget`، `taskTarget`، `attachment`): MORPH با `OR`. |
| محدودیت ۳ سطح | **الزامی نیست** وقتی گراف DAG اعتبارسنجی شود. یک سقف ایمنی (مثلاً ۵) برای جلوگیری از SQL بسیار عمیق کافی است. EPI و Twenty عدد ۳ را به‌صورت ثابت دارند (`build-entity-permission-scope-gate.util.ts:26-27`). |
| هزینه SQL | هر سطح یک semi-join روی PK والد، به‌علاوه ایندکس FK فرزند. در Dev، ۵۱۸ از ۵۷۷ FK ایندکس دارند [قطعی، ممیزی قبلی]. **[نیازمند تست]** بنچمارک در ۱۰۰ هزار و ۱ میلیون رکورد. |
| JOIN در برابر EXISTS | EXISTS بهتر است، چون ردیف تکراری تولید نمی‌کند و صفحه‌بندی را خراب نمی‌کند. وقتی کوئری از قبل از طریق همان relation به والد JOIN کرده باشد، می‌توان شرط تکراری را حذف کرد. |
| حذف یا تغییر رابطه | حذف فیلد relation باید با validator رد شود، چون وابستگی امنیتی فعال است (G1 ممیزی قبلی). اگر تنظیمات خراب باشد، deny. با FK به `SET NULL`، فرزند بی‌والد پنهان می‌شود (fail-closed). |

---

## ۵. حفظ امکانات بومی

| قابلیت | علت مسدود بودن در EPI [قطعی] | مسیر ساده‌تر [فرضیه، مگر ذکر شود] |
|---|---|---|
| ایجاد، مشاهده و ویرایش | سالم (اثبات زنده EPI) | همان |
| حذف و بازیابی | فهرست ممنوعیت در `resolve-entity-permission-scope-write-refusal.util.ts:41-44` | گیت در WHERE برای softDelete و destroy و restore. Repository نوع عملیات را دارد (`workspace-repository.ts:2088-2101`). |
| انتقال مسئولیت | EPI مدل مسئول ندارد | Field Permission بومی روی فیلد مسئول |
| انتقال دامنه (گروه) | هر update روی scope رد می‌شود (`:46-51`) | مجاز وقتی گروه مقصد در `allowedIds` نقش باشد؛ بررسی payload در حافظه، بدون کوئری. |
| عملیات گروهی | batch-update و upsert رجیستری رد می‌شوند. update با فیلتر relation رد می‌شود (`workspace-repository.ts:2012-2044`). | گیت در WHERE همان UPDATE؛ بررسی ردیف جدید در حافظه برای حالت‌های مسئول و گروه. |
| Merge | رد شده | اگر همه رکوردها خواندنی و قابل ویرایش باشند. **[نیازمند تست]** چون merge روابط اشیاء دیگر را هم جابه‌جا می‌کند. |
| Import | upsert رد شده | upsert با گیت. رکورد مخفی با کلید یکتای تکراری خطای یکتایی می‌دهد که افشای جزئی است. **[نیازمند تست]** |
| Export | خروجی غیرهمزمان صریحاً رد شده (`engine/core-modules/record-export/services/record-export.workspace-service.ts:545-577`) | حذف رد؛ صفحه‌ها با context کاربر خوانده می‌شوند. **[نیازمند تست]** |
| فایل و پیوست | پیوند به رکورد EPI رد شده و فیلد FILES کل شیء را deny می‌کند. | `attachment` به‌صورت ارثی MORPH از هدف |
| یادداشت و وظیفه | پیوند رد شده | `noteTarget` و `taskTarget` به‌صورت ارثی MORPH. خود note و task از طریق targetها (معکوس). |
| جستجوی سراسری | سالم با لیست شیء | همان؛ گیت داخل SQL جستجو بدون محدودیت security barrier |
| داشبورد و گزارش | سالم در سورس | همان |
| Timeline | سرکوب رویداد | `timelineActivity` ارثی از target، و حذف سرکوب. |
| Favorites | نشت S3 | ارسال auth context مالک به enrichment |
| Calendar و Messaging | نشت S4 | بررسی ریشه با نقش کاربر؛ participantها ارثی |
| Realtime و Webhook | **گیت رویداد Enterprise است** و گیت‌های غیربومی را نمی‌شناسد (`record-access-policy.service.ts:70-166`)، پس EPI رویداد را خاموش کرده است. | فیلتر AGPL در ۴ مصرف‌کننده: `engine/subscriptions/object-record-event/object-record-event-publisher.ts:109`، `engine/metadata-modules/webhook/jobs/call-webhook-jobs.job.ts:77`، `modules/workflow/workflow-trigger/automated-trigger/listeners/workflow-database-event-trigger.listener.ts:439`، `engine/core-modules/logic-function/logic-function-trigger/triggers/database-event/call-database-event-trigger-jobs.job.ts:94`. برای حالت‌های مسئول و گروه، بررسی در حافظه روی snapshot. برای حالت ارثی، یک SELECT دسته‌ای `id = ANY(:ids) AND <گیت>` برای هر subscriber و batch. |
| Workflow | اجرای خودکار با Admin یا bypass | بخش ۷ |
| AI Chat | ابزار record-crud سالم است؛ `navigateApp` نشت S1 دارد. | اصلاح S1 |
| GraphQL، REST و MCP | سالم (اثبات زنده) | همان |
| نصب، حذف و ارتقای اپ | حذف وابستگی‌ها آزاد است (G1). | validator در pipeline migration. تنظیمات با universalIdentifier ذخیره می‌شوند. |

---

## ۶. ممیزی Bypass (۲۸۷ مورد در ۱۱۷ فایل)

توزیع بر اساس ناحیه [قطعی، شمارش `rg`]. طبقه‌بندی بر اساس نقش ناحیه و ممیزی‌های قبلی است؛ هر مورد دوباره بازخوانی نشد.

| دسته | نواحی (فایل/مورد) | جمع تقریبی |
|---|---|---|
| **عملیات سیستمی ضروری** | upgrade commandها (۱۱/۱۲)، billing (۳/۳)، messaging و calendar import و blocklist (حدود ۶/۷)، workflow runner، status و queue (۹/۱۶)، trash-cleanup (۱/۱)، record-position (۱/۴)، timeline repository و service (۳/۷)، emailing campaign (۶/۱۹)، match-participant (۲/۳)، dashboard-sync (۱/۱) | حدود ۷۰ |
| **مدیریتی مجاز** | user، user-workspace، user-role، workspace-invitation، approved-access-domain، auth، page-layout، view (حدود ۱۰/۲۰)؛ core workflow sync و mutation (۷/۲۴) | حدود ۴۵ |
| **به نمایندگی از کاربر (نیازمند بررسی موردی)** | `modules/quotation/**` (۲۶/۱۰۹)، `modules/record-access` (۱/۲)، query-hookهای note و task و workspace-member (۳/۵)، contact-creation (۳/۸)، workflow-common و workflow-builder (۴/۱۷)، AI (۳/۳)، dashboard (۱/۱) | حدود ۱۴۵ |
| **نقص امنیتی قطعی** | S1 `navigate-app-tool.ts:344-357`؛ S2 `workflow-version-step-operations.workspace-service.ts:759-768`؛ S3 `navigation-menu-item-record-identifier.service.ts:62-112`؛ S4 `related-person-ids.service.ts:85-89` | ۴ |
| **نیازمند بررسی بیشتر** | `engine/api/common` (۱)، `engine/twenty-orm/{utils,types}` (۳، تعریف)، `record-share` (۴، Enterprise) | حدود ۸ |

**آیا اصلاح متمرکز کافی است؟**
- **[فرضیه]** یک گارد متمرکز در `WorkspaceDataSource.buildRepositoryForObjectMetadataId` (`engine/twenty-orm/datasource/workspace-data-source.ts:186-250`) ممکن است:
  - اگر درخواست با هویت کاربر یا API Key باشد، repository با بایپس بخواهد، و شیء تحت دسترسی رکوردی باشد، رد شود؛ مگر call site یک دلیل مجاز صریح اعلام کند.
  - الگوی مشابه همین امروز در `engine/core-modules/record-crud/services/common-api-context-builder.service.ts:105-127` وجود دارد.
- **نتیجه:**
  - گارد متمرکز ۴ نقص قطعی و موارد ناشناخته آینده را **به‌صورت پیش‌فرض می‌بندد**.
  - اما حدود ۱۴۵ مورد «به نمایندگی از کاربر»، به‌ویژه ۱۰۹ مورد quotation، باید **برچسب دلیل** بگیرند یا به هویت کاربر منتقل شوند.
  - پس ترکیب «گارد متمرکز + بازبینی موردی ماژول‌های پروژه» لازم است. **[نیازمند تست]** رگرسیون quotation.

---

## ۷. Workflow

| نیاز | وضعیت [قطعی] | کوتاه‌ترین تغییر [فرضیه] |
|---|---|---|
| اجرای دستی با هویت کاربر | سالم: نقش آغازگر (`modules/workflow/workflow-executor/services/workflow-execution-context.service.ts:54-90`) | بدون تغییر |
| نقش مستقل برای هر Workflow خودکار | وجود ندارد؛ نقش مشترک اپ استاندارد، سپس Admin، سپس bypass (`:92-133`) | **مدل داده:** ستون `executionRoleId uuid null` روی `core.workflow` (`engine/core-modules/workflow/entities/workflow.entity.ts:34-91`)، با upgrade command در نسخه جاری. **Backend:** خواندن آن در `buildApplicationExecutionContext`. اگر خالی بود، **رد اجرا** به‌جای fallback. |
| انتخاب نقش مجاز | — | Validator: نقش وجود داشته باشد، به Agent و API Key اختصاص‌یافتنی نباشد، و کاربرِ تنظیم‌کننده خودش آن نقش یا مجوز ROLES داشته باشد. |
| نقش در حال استفاده | حذف نقش امروز اعضا را به نقش default منتقل می‌کند (`engine/metadata-modules/role/role.service.ts:395-448,508`). | پیش از حذف نقش، اگر Workflowی آن را استفاده می‌کند، **رد شود**. |
| UI | — | Select نقش در تنظیمات Workflow، با بازاستفاده از الگوی `packages/twenty-front/src/modules/settings/roles/components/SettingsRolesDefaultRole.tsx` |

---

## ۸. ساده‌ترین رابط کاربری

**کامپوننت‌های AGPL قابل استفاده [قطعی]:**
- `SettingsRolePermissionsObjectLevelObjectForm.tsx` (فرم هر شیء در نقش)
- `SettingsRolePermissionsObjectLevelObjectFormObjectLevel*.tsx` (جدول مجوز شیء)
- `SettingsRolePermissionsObjectLevelObjectFieldPermissionTable*.tsx` (جدول مجوز فیلد)
- `SettingsRolesDefaultRole.tsx` (Select نقش)
- `OverridableCheckbox.tsx`

**Enterprise و غیرقابل استفاده [قطعی]:** ۱۸ فایل زیر `record-level-permissions/**` و fragmentها و mutationهای RLS. فرم AGPL شیء همین امروز بخش Enterprise را import می‌کند (`SettingsRolePermissionsObjectLevelObjectForm.tsx:59-66,183`)؛ این import باید با بخش جدید AGPL جایگزین شود.

**طرح:** در همان فرم شیء، زیر جدول مجوز شیء، بخش «دسترسی به رکوردها» با یک Select:

| گزینه | ورودی تکمیلی در همان فرم |
|---|---|
| همه رکوردها | — |
| رکوردهای تحت مسئولیت من | انتخاب فیلد مسئول (فقط relationهای به عضو workspace) |
| رکوردهای گروه‌های مجاز | انتخاب فیلد گروه و انتخاب چند رکورد گروه |
| براساس موجودیت مرتبط | انتخاب relation والد (فقط relationهای مجاز و بدون چرخه) |
| بدون دسترسی | همان `canRead=false` بومی |

- **ارث سطح شیء:** یک Checkbox با متن «بدون دسترسی به [اقلام فاکتور]، این موجودیت هم پنهان شود».
- **نمایش ارث رکورد:** متن خلاصه، مثلاً «فاکتورهایی که شرکتشان برای این نقش قابل‌دیدن است».
- **صفحه جداگانه لازم نیست.** همه تنظیمات در UI بومی نقش جا می‌شود [فرضیه].

---

## ۹. انطباق با اصول قطعی

| اصل | گزینه B |
|---|---|
| بدون نقش موازی، سرویس خارجی یا Enterprise | بله |
| بدون کوئری برای هر رکورد و بدون فیلتر پس از صفحه‌بندی | بله، گیت در WHERE. رویدادها: یک کوئری برای هر batch، نه برای هر رکورد. |
| نقش پیش‌فرض صفر و منع حذف نقش در حال استفاده | نیازمند تغییر (ممیزی قبلی R2 و R8، به‌علاوه بخش ۷) |
| منع حذف وابستگی فعال | validator در pipeline migration (G1) |
| Fail-closed | تنظیمات خراب یعنی deny (الگوی موجود EPI)؛ فیلد یا رابطه حذف‌شده یعنی deny. |
| حفظ امکانات بومی | با بخش ۵ |
| کمترین تغییر هسته | فایل‌های Enterprise دست نمی‌خورند؛ تغییر در اسلات AGPL موجود |

---

## ۱۰. مقایسه نهایی

همه اعداد **[تخمین]** هستند. زمان بر حسب روز کاری یک توسعه‌دهنده است و **شامل بازگرداندن همه امکانات مسدود**، تست رگرسیون و UI است.

| معیار | A. ادامه EPI | **B. ساده‌سازی EPI روی اسلات بومی** | C. پیاده‌سازی مستقل جدید |
|---|---|---|---|
| فایل جدید | ۸ تا ۱۲ | **۱۰ تا ۱۴** | ۱۵ تا ۲۰ |
| فایل نیازمند تغییر | ۳۰ تا ۴۰ | **۲۵ تا ۳۵** | ۲۵ تا ۳۵ |
| قابل استفاده مجدد | همه EPI | declaration، قفل و Audit، parse و fail-closed، گیت بازگشتی، تست‌های EPI | فقط اسلات `buildRowAccessPolicy` |
| قابل حذف | هیچ | Registry، Anchorها، فهرست ممنوعیت، سرکوب رویداد (حدود ۴۰ تا ۵۰ درصد EPI) | کل EPI |
| پیچیدگی | بالا: تیم به شکل شیء و Registry باید با همه امکانات سازگار شود. | **متوسط** | متوسط تا بالا (بازنویسی) |
| عملکرد | گیت EXISTS روی Registry | **شرط ستونی برای مسئول و گروه، EXISTS فقط برای ارث** | مشابه B |
| امنیت | سالم، به‌علاوه اصلاحات G و S | سالم، به‌علاوه گارد متمرکز بایپس | مشابه B، بدون اثبات‌های EPI |
| سازگاری بومی | نیازمند بازکردن تک‌تک ممنوعیت‌ها | **طراحی‌شده برای سازگاری** | طراحی‌شده |
| سادگی UI | پایین (تیم برابر شیء) | **بالا (یک Select)** | بالا |
| نگهداری | بالا | **متوسط** | متوسط |
| وابستگی Enterprise | «مسئول» همچنان Enterprise | حذف | حذف |
| **زمان تا تحویل قابل استفاده** | **۳۵ تا ۵۰** | **۲۸ تا ۴۲** | **۳۲ تا ۴۶** |

### تفکیک زمان گزینه B [تخمین]

| کار | روز |
|---|---|
| مدل تنظیمات (چهار حالت برای هر نقش و شیء) روی ذخیره‌ساز declaration، به‌علاوه validatorها (چرخه، نوع فیلد، وابستگی فعال) | ۲ تا ۳ |
| گیت مسئول، گروه و ارث در `buildRowAccessPolicy`، و حذف Registry و Anchor | ۲ تا ۳ |
| بررسی نوشتن (insert و update در حافظه، EXISTS دسته‌ای برای ارث)، و حذف ممنوعیت‌ها برای حذف، بازیابی، انتقال، Merge، upsert و عملیات گروهی | ۳ تا ۴ |
| فیلتر AGPL رویداد در ۴ مصرف‌کننده و حذف سرکوب (Realtime، Webhook، تریگرها، Timeline) | ۲ تا ۳ |
| پیوست، یادداشت، وظیفه و Timeline به‌صورت ارثی MORPH؛ خروجی غیرهمزمان | ۲ تا ۳ |
| ارث سطح شیء در کش نقش | ۱ |
| اصلاح S1 تا S4، گارد متمرکز بایپس، و بازبینی بایپس‌های quotation | ۳ تا ۵ |
| نقش اجرایی برای هر Workflow (ستون، upgrade، اجرا، validator، منع حذف نقش، UI) | ۳ تا ۴ |
| نقش پیش‌فرض صفر و منع حذف نقش در حال استفاده | ۱ تا ۲ |
| مهاجرت نقش «رکوردهای تخصیصی» از Predicate Enterprise و بازنویسی `customer-ownership.service.ts` | ۱ تا ۲ |
| UI بخش «دسترسی به رکوردها» و Select نقش Workflow | ۴ تا ۶ |
| آزمون یکپارچه، رگرسیون همه امکانات بومی و بنچمارک ۱۰۰ هزار و ۱ میلیون | ۴ تا ۶ |
| **جمع** | **۲۸ تا ۴۲** |

> تفاوت با برآورد ممیزی RLS قبلی (۸ تا ۱۴ روز برای مسیر EPI): آن عدد فقط اصلاحات امنیتی، حالت مسئول، نقش Workflow و UI را شامل می‌شد و **بازگرداندن امکانات مسدود را شامل نمی‌شد**. این تسک صریحاً آن را خواسته است.

---

## ۱۱. موانع واقعی

1. **[قطعی]** گیت رویداد Twenty، که Realtime، Webhook و تریگرها از آن استفاده می‌کنند، Enterprise است و قابل تغییر نیست. حفظ این امکانات به افزودن فیلتر AGPL در ۴ فایل مصرف‌کننده نیاز دارد.
2. **[قطعی]** پروژه امروز به Predicate Enterprise برای «مسئول» وابسته است و ۵ Predicate فعال دارد. مهاجرت داده نقش و بازنویسی `customer-ownership.service.ts` لازم است.
3. **[قطعی]** حدود ۱۴۵ مورد بایپس «به نمایندگی از کاربر» در کد پروژه وجود دارد. گارد متمرکز بدون برچسب‌گذاری آن‌ها، quotation را می‌شکند.
4. **[فرضیه]** Merge و Import در Twenty روابط اشیاء دیگر را تغییر می‌دهند یا از کلید یکتا استفاده می‌کنند. رفتار با رکورد مخفی باید آزموده شود.
5. **[نیازمند تست]** عملکرد ارث چندسطحی و MORPH در ۱۰۰ هزار و ۱ میلیون رکورد. هیچ عددی در این ممیزی ادعا نشده است.

## ۱۲. تصمیم پیشنهادی

**گزینه B، به‌عنوان کوتاه‌ترین مسیر.** EPI ساده شود و روی اسلات AGPL `buildRowAccessPolicy` با چهار حالت همه، مسئول، گروه و ارثی بنشیند (به‌علاوه «هیچ» از مجوز بومی). همچنین:
- Registry و Anchorها حذف شوند؛
- وابستگی Enterprise «مسئول» حذف شود؛
- فیلتر رویداد در ۴ مصرف‌کننده افزوده شود؛
- گارد متمرکز بایپس اضافه شود؛
- برای هر Workflow نقش اجرایی تعیین شود؛
- UI داخل فرم بومی نقش قرار گیرد.

ترتیب پیشنهادی تحویل، هر مرحله قابل استفاده مستقل [تخمین]:
1. مسئول و گارد بایپس به‌همراه S1 تا S4 (حدود ۸ تا ۱۲ روز)
2. گروه و ارث به‌همراه بازگرداندن امکانات (حدود ۱۲ تا ۱۸ روز)
3. Workflow و UI و بنچمارک (حدود ۸ تا ۱۲ روز)

**FINAL STATUS: `STOP_FOR_ARCHITECT_MINIMAL_RECORD_ACCESS_REVIEW`**
