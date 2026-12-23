# ممیزی امکان‌سنجی اتصال مستقیم Cerbos به Twenty

**تصمیم: `NO-GO`**: سه معیار از هشت معیار GO برقرار نیست (بخش ۱۱).

| مورد | مقدار |
|---|---|
| Repository | `mrnikiemami-code/crm-platform` |
| Branch | `feat/crm129-g040-fast-dev` |
| Baseline | `78d85669fe4fb57933e99434609e447835a02a63` |
| روش | ممیزی خواندنی سورس. سه مخزن Cerbos با `git clone --depth 1` در پوشه موقت بیرون از پروژه خوانده شدند. چیزی نصب، Build یا اجرا نشد و Cerbos هم اجرا نشد. |
| ممیزی‌های پایه | [MINIMAL-NATIVE-RECORD-ACCESS-AUDIT](MINIMAL-NATIVE-RECORD-ACCESS-AUDIT.md) (گزینه B)، [POSTGRES-NATIVE-RLS-FEASIBILITY-AUDIT](POSTGRES-NATIVE-RLS-FEASIBILITY-AUDIT.md)، [EPI-FINAL-GAP-AUDIT](verification-epi-poc/EPI-FINAL-GAP-AUDIT.md) |

**برچسب شواهد:**
- **[قطعی]** در سورس دیده شده است.
- **[فرضیه]** نتیجه منطقی از سورس است، بدون اجرا.
- **[نیازمند تست]** فقط با اجرا قابل تأیید است.
- **[تخمین]** برآورد زمان یا حجم است.

> هیچ Query Plan یا SQL این گزارش خروجی اجرای واقعی Cerbos نیست. همه **استنباط از سورس** هستند.

---

## ۰. منابع، نسخه، SHA و مجوز [قطعی]

| منبع | SHA بررسی‌شده (HEAD شاخه اصلی) | تاریخ کامیت | نسخه | مجوز |
|---|---|---|---|---|
| [cerbos/cerbos](https://github.com/cerbos/cerbos/tree/e4a7c3adfdb4db3bbe6b78c2113ba9e576dbf73f) | `e4a7c3adfdb4db3bbe6b78c2113ba9e576dbf73f` | 2026-12-22 | آخرین Release: `v0.58.0` (`21a4fa09d915`)؛ `go.mod` به `api/genpb v0.58.0` ارجاع می‌دهد. | Apache-2.0 (`LICENSE`) |
| [cerbos/query-plan-adapters](https://github.com/cerbos/query-plan-adapters/tree/fdd11c32e688bd4d393d4086a0b6bc41facd2973) | `fdd11c32e688bd4d393d4086a0b6bc41facd2973` | 2026-12-22 | `@cerbos/orm-drizzle@0.8.0`، `@cerbos/orm-prisma@8.0.0` | Apache-2.0 |
| [cerbos/cerbos-sdk-javascript](https://github.com/cerbos/cerbos-sdk-javascript/tree/d52a954c6677d33f587042a69cf1611ffd82a731) | `d52a954c6677d33f587042a69cf1611ffd82a731` | 2026-12-07 | `@cerbos/grpc@0.29.4`، `@cerbos/http@0.30.3`، `@cerbos/core@0.33.3`، `@cerbos/embedded-client@0.8.4`، `@cerbos/hub@0.6.5` | Apache-2.0 (`LICENSE.txt`) |
| docs.cerbos.dev | سورس Antora در `cerbos/docs/` همان SHA | — | — | — |
| crm-platform | `78d85669fe4` | — | — | AGPL و Enterprise (ممیزی قبلی) |

لینک‌ها در ادامه به این شکل خلاصه شده‌اند. پیشوند هر کدام `https://github.com/cerbos/<repo>/blob/<SHA>/` است:
- `C:` برای `cerbos`
- `Q:` برای `query-plan-adapters`
- `S:` برای `cerbos-sdk-javascript`

---

## ۱. موتور Cerbos

| قابلیت | وضعیت | شاهد |
|---|---|---|
| RBAC و ABAC | **آماده.** انواع سیاست: Resource، Principal، Role، DerivedRoles و Export Variables/Constants. شرط‌ها با CEL. | `C:api/public/cerbos/policy/v1/policy.proto:69,129,177,223,257,278` |
| `CheckResources` | **آماده** (gRPC و HTTP) | `C:api/public/cerbos/svc/v1/svc.proto:65`؛ `C:internal/svc/cerbos_svc.go:258` |
| `PlanResources` | **آماده.** خروجی یکی از سه حالت `ALWAYS_ALLOWED`، `ALWAYS_DENIED` یا `CONDITIONAL` به‌همراه درخت عبارت است. | `C:…/svc.proto:84`؛ `C:internal/engine/engine.go:146-174`؛ `C:internal/ruletable/plan.go:31,65,114` |
| ساختار Query Plan | `Expression{operator, operands[]}`؛ هر Operand یکی از `value`، `expression` یا `variable` (مثل `request.resource.attr.ownerId`) | `C:api/public/cerbos/engine/v1/engine.proto:85-114` |
| ورودی Plan | **یک resource kind در هر فراخوانی**، حداکثر ۲۰ action | `C:…/engine.proto:20-32`؛ `C:api/public/cerbos/request/v1/request.proto:41-53` |
| ترکیب سیاست‌ها | `not(pDeny) AND (pAllow OR (not(rDeny) AND rAllow))` | `C:internal/ruletable/plan.md:7-9` |
| عملگرهای Plan | حدود ۵۵ عملگر، از جمله `in`، `hasIntersection`، `exists`، `all`، `filter`، `lambda`، `ancestorOf` و `descendentOf` | `Q:drizzle/src/planner-operators.ts:3-10` |
| کاربر، نقش، گروه و ویژگی رکورد | **آماده** از طریق `principal.attr` (مثل لیست گروه‌ها) و `resource.attr`. شرط‌هایی مثل `R.attr.teamId in P.attr.teams` به‌صورت ثابت در Plan جایگزین می‌شوند. | پیش‌فرض [قطعی]؛ خروجی دقیق [نیازمند تست] |
| سیاست پویا و مدیریت از API | **فقط با Store قابل تغییر** (sqlite3، postgres، mysql). در غیر این صورت پاسخ `Unimplemented: Configured store is not mutable` است. | `C:internal/svc/admin_svc.go:74-82,116,252,290,327,405,424`؛ `C:docs/modules/api/pages/admin_api.adoc:78` |
| تغییر سیاست بدون Restart | **آماده:** `watchForChanges` برای disk و DB، و `ReloadStore` | `C:internal/storage/disk/conf.go:25-26`؛ `C:docs/modules/configuration/pages/storage.adoc:94,294-300`؛ `C:…/svc.proto:282` |
| کش | Rule Table درون حافظه، با `bitmap index`. در `engine.go` **کش تصمیم یا Plan دیده نشد**. | `C:internal/ruletable/index/*`؛ `rg cache internal/engine/engine.go` بدون نتیجه |
| اجرای محلی | **آماده:** باینری Go یا Docker (`Dockerfile.cerbos`) | ریشه مخزن |
| Embedded در Node (WASM) | **وابسته به Cerbos Hub.** باندل سیاست از Hub دانلود می‌شود. گزینه «باندل از‌پیش‌دانلودشده» هم باندل Hub است. | `S:packages/embedded-client/README.md:6-11`؛ `S:packages/embedded-client/src/options.ts:126-140` |
| Audit | Backendهای `file`، `local` (badger) و `kafka` رایگان‌اند؛ Backend `hub` تجاری است. | `C:docs/modules/configuration/pages/audit.adoc:19-75`؛ `C:internal/audit/{file,local,kafka,hub}` |
| وابستگی استقرار | یک سرویس Go جدا (PDP)، به‌علاوه Store سیاست. برای مدیریت از API، Postgres یا sqlite لازم است؛ در Postgres، جداول باید با اسکریپت ساخته شوند. | `C:…/storage.adoc:307-319` |

**نتیجه [قطعی]:** موتور تصمیم و Query Planner آماده، بالغ و Apache-2.0 هستند. اما **Embedded در Node بدون Hub ممکن نیست**، پس استفاده رایگان و محلی یعنی یک **سرویس شبکه‌ای جدا**.

---

## ۲. اتصال به ORM اختصاصی Twenty

### ۲.۱ مبدل‌های آماده [قطعی]

- مبدل‌های JS/TS موجود: **Prisma** (حدود ۸,۸۰۰ خط) و **Drizzle** (حدود ۱۰,۰۰۰ خط). بقیه برای زبان‌ها یا پایگاه‌های دیگرند (JPA، SQLAlchemy، EF Core، pgx، Mongo و …).
- **TypeORM رسماً خارج از محدوده است:** `Q:.out-of-scope/typeorm.md:1-28`. توصیه خود مخزن: *«خروجی Drizzle را استفاده کنید یا `PlanResources` را مستقیماً در برابر متادیتای خودتان ترجمه کنید و مسئولیت fail-closed را بپذیرید.»*
- Twenty اصلاً TypeORM استاندارد هم ندارد. یک Query Builder اختصاصی دارد (`engine/twenty-orm/query-builder/workspace-select-query-builder.ts`) با اشیای پویا.
- استفاده از Drizzle یعنی تعریف Schema Drizzle برای همه اشیای پویا در زمان اجرا. این عملاً یک **لایه متادیتای موازی** است.
- **قابلیت استفاده مجدد:** کد مبدل‌ها مستقیم قابل استفاده نیست. فقط **منطق مرجع** (مثلاً نگاشت relation به EXISTS در `Q:drizzle/src/relations.ts`) و **کورپوس Conformance** برای تست مبدل خودی به کار می‌آید.

### ۲.۲ نقطه اتصال در Twenty [قطعی]

| مسیر | همزمان یا ناهمزمان | شاهد |
|---|---|---|
| `buildRowAccessPolicy` | **همزمان**؛ مستقیماً `RowAccessPolicy` برمی‌گرداند. | `packages/twenty-server/src/engine/twenty-orm/utils/build-row-access-policy.util.ts:15-19` |
| `onBeforeExecute` به `applyRowLevelPermissionPredicates` | **همزمان** (`void`) | `engine/twenty-orm/repository/workspace-repository.ts:2047-2050,2088,2146`؛ قرارداد: `engine/twenty-orm/query-builder/workspace-select-query-builder.ts:72` |
| فراخوانی‌کنندگان Hook | `getCount` و `executeSelect` ناهمزمان‌اند، اما **`applyRowLevelPermissions()` عمومی و همزمان است**. | `workspace-select-query-builder.ts:635-647,1196-1200` |
| مصرف‌کنندگان همزمان | `group-by-with-records.service.ts`، `process-nested-relations.helper.ts`، `accounting-sync-history.service.ts`، به‌علاوه ۶ مورد `getQuery()` برای ترکیب زیرکوئری | `rg` در `src/` |
| `createQueryBuilder` | ۱۵۰ محل فراخوانی | `rg` |
| `combineSqlConditions` | همزمان؛ برای ترکیب شرط مبدل قابل استفاده است. | `engine/twenty-orm/utils/combine-sql-conditions.util.ts` |
| کش نقش‌ها | `WorkspaceRolesPermissionsCacheService` | `engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts:67` |

**پاسخ پرسش‌ها:**
- **آیا خروجی Plan به SQL پارامتری تبدیل می‌شود؟** بله، با یک مبدل خودی. ستون‌ها از `flatFieldMetadataMaps` و relationها از متادیتای relation به `EXISTS` نگاشت می‌شوند. باید fail-closed باشد: هر عملگر ناشناخته یعنی `denied`. [فرضیه، حدود ۱,۰۰۰ تا ۱,۸۰۰ خط به‌همراه تست؛ تخمین]
- **بدون تغییر ORM؟** بله؛ تعویض ORM لازم نیست.
- **آیا نقطه فعلی کافی است؟** از نظر محل SQL بله، **اما نه از نظر همزمانی.** فراخوانی شبکه‌ای در یک Hook همزمان ممکن نیست.
- **تغییر لازم در زنجیره:** دو راه وجود دارد.
  - (الف) Hook و ۳ مصرف‌کننده همزمان و مسیرهای `getQuery()` ناهمزمان شوند. این تغییر گسترده و پرریسک است.
  - (ب) **پیش‌بارگذاری ناهمزمان Plan** پیش از ساخت Repository، مثلاً در `WorkspaceDataSource.buildRepositoryForObjectMetadataId` یا Context Builder. Plan در `internalContext` نگه داشته می‌شود و Hook فقط از آن می‌خواند.
  - راه (ب) کوتاه‌تر است [فرضیه]. ولی چون JOINها و زیرکوئری‌ها اشیای دیگر را لمس می‌کنند، باید Plan **همه اشیاء قابل دسترس** پیش‌بارگذاری شود، نه فقط شیء اصلی.
- **آیا Plan یک بار در سطح درخواست یا نقش قابل تولید است؟** بله. Plan مستقل از رکورد است و فقط به principal، نقش‌ها، kind و action وابسته است. ولی چون principal attrها (شناسه عضو و گروه‌ها) در Plan جایگزین می‌شوند، **کلید کش در سطح کاربر است، نه نقش.**

---

## ۳. سناریوهای واقعی

ستون «وضعیت» یکی از این مقادیر است: آماده Cerbos / نیازمند Adapter / توسعه مستقل در Twenty / غیرقابل پشتیبانی.

| سناریو | سیاست Cerbos (استنباطی) | Plan مورد انتظار (استنباطی) | SQL نهایی Twenty | وضعیت |
|---|---|---|---|---|
| **A. شخصی** | Resource policy روی `opportunity` با `view` و شرط `R.attr.salesOwnerId == P.id` | `eq(request.resource.attr.salesOwnerId, "<memberId>")` | `t."salesOwnerId" = $1` | موتور: آماده؛ SQL: **نیازمند Adapter** |
| **B. گروهی** (چند شعبه، بدون نقش برای هر ترکیب) | `R.attr.branchId in P.attr.branchIds` | `in(request.resource.attr.branchId, [ids…])` | `t."branchId" = ANY($1)` | موتور: آماده. **منبع لیست گروه‌های کاربر** باید از Twenty تأمین شود، یعنی **توسعه مستقل** (جدول یا نقش عضویت). |
| **C. ارث رو به پایین** (شرکت، فاکتور، اقلام، جزئیات) | سیاست جزئیات باید **شرط شرکت را از مسیر relation تکرار کند**: `R.attr.item.invoice.company.ownerId == P.id` | `eq(request.resource.attr.item.invoice.company.ownerId, …)` | سه `EXISTS` تودرتو روی PK | موتور: بیان‌پذیر. **اما Cerbos سیاست والد را برای فرزند بازاستفاده نمی‌کند.** هیچ ارجاع بین‌kind در `policy.proto` نیست. پس باید **سیاست از متادیتا تولید شود**، یعنی **توسعه مستقل**. نگاشت مسیر relation **نیازمند Adapter** است. |
| **D. ارث معکوس** (فاکتور بر اساس اقلام) | `R.attr.items.exists(i, i.ownerId == P.id)` | `exists(request.resource.attr.items, lambda(...))` | `EXISTS (SELECT 1 FROM item i WHERE i."invoiceId" = t.id AND …)` | عملگر `exists` و `lambda` موجود است [قطعی]. ترجمه ONE_TO_MANY **نیازمند Adapter** است. |
| **E. ارث مجوز موجودیت** | ممکن است با سیاست تولیدی در سطح action، اما مجوز شیء امروز در کش نقش بومی است. | — | — | **توسعه مستقل** (همان پس‌پردازش کش نقش در گزینه B). Cerbos چیزی حذف نمی‌کند. |
| **F. ترکیب AND/OR** | CEL، شامل `&&` و `\|\|` و ترکیب چند Rule | `and(...)` و `or(...)` | `(... AND ...) OR ...` | **آماده** در موتور؛ ترجمه **نیازمند Adapter** |
| **G. کنترل نوشتن** (ایجاد، ویرایش، حذف و بازیابی، تغییر مسئول یا گروه، گروهی، Merge، Import/Upsert) | `create` و `update` با `CheckResources` روی **وضعیت قبل و بعد**؛ `delete`/`restore` با Plan در WHERE | Check: allow/deny برای هر منبع | WHERE گیت‌شده، به‌علاوه چک payload | موتور: آماده (`CheckResources` دسته‌ای). **اما** برای وضعیت قبل باید رکورد خوانده شود. ترکیب قبل و بعد، عملیات گروهی، Merge و Upsert در repository Twenty **توسعه مستقل** است، همان کار گزینه B. |

**جمع‌بندی:** Cerbos فقط **ارزیابی منطق** را آماده می‌دهد. نگاشت به SQL، منبع گروه، ارث بین‌موجودیتی، قبل و بعد نوشتن و پیش‌بارگذاری همه در Twenty باقی می‌مانند.

---

## ۴. عملکرد و سرعت

هیچ عددی ادعا نشده است. همه موارد زیر **[فرضیه]** یا **[نیازمند تست]** هستند.

| پرسش | پاسخ |
|---|---|
| تعداد فراخوانی Cerbos برای هر درخواست GraphQL | بدون کش: یک `PlanResources` برای هر (kind، action) لمس‌شده. یک Query با relationهای تودرتو و JOIN برابر **N kind، یعنی N فراخوانی** (هر فراخوانی فقط یک kind؛ `engine.proto:20-32`). |
| تعداد Plan برای هر موجودیت و JOIN | یک Plan برای هر kind و action. JOIN به همان kind می‌تواند همان Plan را استفاده کند. |
| شبکه در مسیر هر کوئری | **بله**، مگر با کش در Twenty. Embedded بدون Hub ممکن نیست (بخش ۱). |
| کش Plan | ممکن، اما **در Twenty**. Cerbos کش تصمیم یا Plan ندارد (بخش ۱). |
| کلید کش | `workspaceId + principalId + hash(principal.attr شامل گروه‌ها) + roles + kind + action + policyVersion/storeGeneration` |
| ابطال کش | تغییر نقش یا گروه: Twenty رویداد دارد (`invalidateAndRecompute`). تغییر سیاست: Cerbos رویداد Push به کلاینت ندارد، پس Twenty باید هنگام نوشتن سیاست شماره نسل را افزایش دهد. Twenty تنها نویسنده سیاست است. |
| نیاز به داده رکوردهای مرتبط | **خیر** برای Plan، چون مستقل از رکورد است. **بله** برای `CheckResources` نوشتن، چون وضعیت قبل لازم است. |
| تبدیل فیلتر relation به JOIN یا EXISTS | بله؛ کار Adapter، با الگوی `Q:drizzle/src/relations.ts`. |
| صفحه‌بندی، شمارش و Group By | چون Plan به WHERE ترجمه می‌شود، **قبل از صفحه‌بندی** اعمال می‌شود. شرط: مسیرهای همزمان (`group-by-with-records`، nested relations) هم Plan پیش‌بارگذاری‌شده داشته باشند. |
| ۱۰۰ هزار، ۵۰۰ هزار و ۱ میلیون رکورد | هزینه SQL **با گزینه B یکسان است**، چون SQL نهایی همان شرط ستونی یا EXISTS است. هزینه اضافه Cerbos ثابت است (رفت‌وبرگشت شبکه برای هر kind در cache-miss) و به تعداد رکورد بستگی ندارد. **[نیازمند تست]** بنچمارک هر دو. |

---

## ۵. رابط کاربری آماده

| ابزار | وضعیت | شاهد |
|---|---|---|
| UI مدیریت در Cerbos متن‌باز | **وجود ندارد.** سرور فقط API ارائه می‌دهد؛ هیچ `go:embed` یا UI در `internal/server` دیده نشد. | `rg go:embed internal/server` بدون نتیجه |
| `cerbosctl` | ابزار CLI توسعه‌دهنده (`put`، `get`، `del`، `disable`، `enable`، `inspect`، `audit`، `decisions`، `hub`) | `C:cmd/cerbosctl/*` |
| مدیریت سیاست، Playground، تاریخچه و Audit UI | **Cerbos Hub** (سرویس تجاری) | `C:docs/modules/ROOT/partials/try-cerbos-hub.adoc`؛ `C:…/storage.adoc:180-187` |
| `@cerbos/react` | فقط Hook سمت کلاینت برای تصمیم؛ UI مدیریتی نیست. | `S:packages/react` |

مدیریت نقش، انتخاب منبع، تعریف شرط، مدیریت گروه، دسترسی مؤثر، آزمایش سیاست و تاریخچه: **هیچ‌کدام UI آماده رایگان ندارند.**

**تنها مسیر:** همان فرم بومی نقش Twenty (طرح بخش ۸ گزارش گزینه B)، به‌علاوه یک **مولد سیاست** که انتخاب‌های فرم را به YAML یا JSON سیاست تبدیل کند و از Admin API بنویسد. کاربر هیچ YAML، CEL یا SQL نمی‌نویسد، اما این مولد **کار اضافه نسبت به B** است.

---

## ۶. موجودیت‌های پویا

| پرسش | پاسخ |
|---|---|
| معرفی موجودیت جدید | Cerbos متادیتا را نمی‌شناسد. هر kind یا یک Resource Policy دارد، یا هیچ (deny-by-default). Twenty باید سیاست را **تولید و همگام کند**. |
| فایل سیاست برای هر موجودیت | بله، یک Resource Policy برای هر kind، به‌علاوه یک Scope برای هر workspace (چندمستأجری). |
| سیاست عمومی | Role Policy یا DerivedRoles کمک می‌کنند، اما شرط‌ها نام فیلد مشخص دارند. پس **باز هم به ازای هر موجودیت** تولید می‌شوند. |
| تغییر نام یا حذف فیلد | سیاست به نام attr ارجاع می‌دهد. بعد از تغییر، سیاست کهنه یا بی‌اثر می‌شود؛ fail-open یا fail-closed بستگی به شرط دارد. **همگام‌سازی اجباری** و Validator لازم است. |
| نصب، حذف و ارتقای Application | باید در pipeline migration متادیتای Twenty، سیاست‌های Cerbos هم نوشته یا حذف شوند. این **تراکنش توزیع‌شده** بدون اتمی بودن است. |
| تولید از متادیتای بومی | ممکن، اما خود این مولد همان «سیستم متادیتای موازی» است که هدف این ممیزی جلوگیری از آن بود. |
| همگام‌سازی دائمی | **بله**: سیاست‌ها، principal attrها (گروه‌ها) و workspaceها. |

---

## ۷. Workflow، Bypass و مسیرهای جانبی

| مسیر | آیا Cerbos حل می‌کند؟ |
|---|---|
| Workflow دستی با هویت کاربر | خیر؛ موضوع هویت اجرا است (`workflow-execution-context.service.ts:40-133`). |
| نقش مستقل برای هر Workflow خودکار | خیر؛ ستون، Validator و UI همان گزینه B لازم است. |
| Worker و Background Job | خیر؛ Context بدون کاربر همان مشکل bypass را دارد. |
| API Key و Application | خیر؛ نقش API Key در Twenty است. Cerbos فقط principal دیگری دریافت می‌کند. |
| AI Chat (S1)، Favorites (S3)، Calendar و Messaging (S4)، فرم Workflow (S2) | **خیر.** این‌ها از `shouldBypassPermissionChecks` عبور می‌کنند و گیت هرگز فراخوانی نمی‌شود. |
| Realtime و Webhook | خیر. گیت رویداد Twenty Enterprise است و فیلتر AGPL در ۴ مصرف‌کننده همچنان لازم است. با Cerbos باید `CheckResources` دسته‌ای اضافه شود، یعنی شبکه در مسیر رویداد. |
| فایل و پیوست | فقط اگر سیاست ارث MORPH تولید و ترجمه شود. Adapter باید MORPH را پشتیبانی کند. |
| SQL خام (`executeRawQuery` در ۲۴ فایل) | **خیر**؛ از Repository عبور نمی‌کند. |
| ۲۸۷ مورد bypass | **خیر.** گارد متمرکز و بازبینی quotation همچنان لازم است. |
| خرابی، Timeout یا سیاست خراب | باید **در Twenty** fail-closed شود: هر خطا یا عدم دسترسی یعنی `denied`. SDK چنین پیش‌فرضی تحمیل نمی‌کند. همچنین Cerbos برای هر kind بدون سیاست deny می‌کند (`noMatchPlanOutput` در `C:internal/ruletable/plan.go:489`)، که خوب است. اما **قطع Cerbos یعنی قطع کل CRM** برای نقش‌های محدود. |

**نتیجه [قطعی]:** Cerbos هیچ‌کدام از اصلاحات bypass، Workflow و رویداد ممیزی‌های قبلی را حذف نمی‌کند.

---

## ۸. مجوز و هزینه

| جزء | متن‌باز و رایگان | بدون محدودیت تجاری | نیازمند Hub یا تجاری | کاملاً محلی و آفلاین |
|---|---|---|---|---|
| Cerbos PDP (سرور) | ✅ Apache-2.0 | ✅ | ❌ | ✅ |
| SDK (`@cerbos/grpc`، `@cerbos/http`، `@cerbos/core`) | ✅ | ✅ | ❌ | ✅ |
| Query Plan Adapters (Prisma و Drizzle) | ✅ | ✅ | ❌ | ✅، اما برای Twenty قابل استفاده نیستند. |
| Embedded PDP (WASM) | کد کلاینت Apache-2.0 | — | **✅ باندل از Hub** | ❌ |
| UI مدیریت، Playground و تاریخچه | ❌ | — | **✅ Hub** | ❌ |
| مدیریت و انتشار سیاست | ✅ Admin API با Store DB، یا disk/git | ✅ | Hub برای CI، Bundle و Deploy مدیریت‌شده | ✅ |
| Audit | ✅ file، local و kafka | ✅ | Backend `hub` | ✅ |
| کش و استقرار | ✅ Rule Table درون حافظه؛ Docker و Helm | ✅ | ❌ | ✅ |

**نتیجه:** مسیر کاملاً رایگان و محلی **وجود دارد**: PDP به‌علاوه Postgres store و SDK gRPC. اما بدون UI، بدون Embedded و بدون Adapter مناسب.

---

## ۹. مقایسه با گزینه B

| مورد | گزینه B (ممیزی قبلی) | با Cerbos: چه حذف می‌شود | چه باقی می‌ماند |
|---|---|---|---|
| موتور دسترسی شخصی | یک شرط ستونی (حدود ۵۰ خط) | ارزیابی شرط | Adapter SQL، پیش‌بارگذاری Plan و مولد سیاست |
| موتور دسترسی گروهی | `= ANY(:ids)` از تنظیم نقش | ارزیابی شرط | منبع گروه، principal attr و همگام‌سازی |
| ارث‌بری | `EXISTS` بازگشتی با گیت والد | **هیچ.** Cerbos سیاست والد را بازاستفاده نمی‌کند، پس مولد باید مسیر را باز کند. | Adapter relation، MORPH و ONE_TO_MANY؛ Validator چرخه |
| کنترل نوشتن | چک payload در حافظه، به‌علاوه WHERE | ارزیابی شرط روی قبل و بعد | خواندن وضعیت قبل، Repository و حذف ممنوعیت‌های EPI |
| مدیریت سیاست | Declaration KV موجود | ذخیره‌سازی سیاست | **اضافه:** مولد سیاست، همگام‌سازی و نسخه‌گذاری کش |
| رابط کاربری | فرم بومی نقش | هیچ | همان فرم |
| کنترل Bypass | گارد متمرکز، S1 تا S4 و quotation | هیچ | همه |
| Workflow | نقش برای هر Workflow | هیچ | همه |
| رویدادها | فیلتر AGPL در ۴ مصرف‌کننده | هیچ | همه، به‌علاوه شبکه در مسیر رویداد |
| مهاجرت Predicate Enterprise | به حالت «مسئول» | هیچ | همه، به‌علاوه تولید سیاست معادل |
| بازگرداندن امکانات EPI | حذف ممنوعیت‌ها | هیچ | همه |
| تست و استقرار | تست واحد و یکپارچه | — | **اضافه:** سرویس جدید (Docker، Store، Health، Secret Admin، HA)، تست Conformance Adapter و تست قطع Cerbos |

**حجم [تخمین]:**

| معیار | گزینه B | Cerbos |
|---|---|---|
| فایل جدید | ۱۰ تا ۱۴ | ۱۸ تا ۲۶ (Adapter، مولد سیاست، کلاینت، کش Plan، پیش‌بارگذاری، استقرار، تست Conformance) |
| فایل تغییر | ۲۵ تا ۳۵ | ۳۵ تا ۵۰ (به‌علاوه زنجیره پیش‌بارگذاری و مسیرهای همزمان) |
| حجم کد تقریبی | ۳,۵۰۰ تا ۵,۵۰۰ خط با تست | ۵,۰۰۰ تا ۸,۰۰۰ خط با تست |
| قابل حذف از EPI | Registry، Anchor، ممنوعیت‌ها، سرکوب رویداد | همان، به‌علاوه گیت EPI که جایگزین می‌شود. |

**وابستگی کارها در Cerbos:** استقرار PDP و Store، سپس کلاینت و fail-closed، سپس Adapter (مسیر بحرانی)، سپس پیش‌بارگذاری Plan در `WorkspaceDataSource`، سپس مولد سیاست از فرم نقش، سپس UI. bypass، Workflow و رویداد مستقل و موازی‌اند.

---

## ۱۰. کوتاه‌ترین مسیر تحویل

هر روز برابر ۸ نفرساعت است. همه اعداد **[تخمین]** هستند.

| برآورد | گزینه B | Cerbos |
|---|---|---|
| **۱. اولین نسخه قابل استفاده** (شخصی، گروهی، ارث ساده و UI) | **۸ تا ۱۲ روز** (۶۴ تا ۹۶ نفرساعت) | **۱۳ تا ۱۹ روز** (۱۰۴ تا ۱۵۲ نفرساعت) |
| مسیر بحرانی نسخه ۱ | گیت، سپس چک نوشتن، سپس UI | استقرار و کلاینت (۲ روز)، Adapter (۴ تا ۶)، پیش‌بارگذاری (۲ تا ۳)، مولد سیاست (۲ تا ۳)، UI (۳ تا ۵) |
| **۲. نسخه کامل و امن** (حفظ همه امکانات بومی) | **۲۸ تا ۴۲ روز** (۲۲۴ تا ۳۳۶ نفرساعت) | **۳۶ تا ۵۲ روز** (۲۸۸ تا ۴۱۶ نفرساعت) |
| اجرای موازی (۲ نفر) | نسخه ۲ حدود ۱۸ تا ۲۶ روز تقویمی | نسخه ۲ حدود ۲۲ تا ۳۲ روز تقویمی |

**صریح:** هدف «تحویل در چند روز» **با Cerbos واقع‌بینانه نیست**. با گزینه B هم فقط برای حالت «مسئول» در حدود ۴ تا ۶ روز ممکن است، نه برای کل دامنه.

---

## ۱۱. معیارهای تصمیم

| معیار GO | وضعیت | دلیل |
|---|---|---|
| تعویض ORM لازم نباشد | ✅ | Adapter خودی کافی است. |
| موتور آماده واقعاً قابل استفاده باشد | ⚠️ | موتور بله. اما TypeORM رسماً خارج از محدوده است (`Q:.out-of-scope/typeorm.md`) و Embedded در Node وابسته به Hub است. |
| فیلتر قبل از صفحه‌بندی | ✅ | Plan به WHERE ترجمه می‌شود. |
| بدون Enterprise یا سرویس پولی | ✅ | PDP، SDK و Store محلی رایگان‌اند (UI و Embedded استفاده نشوند). |
| افت عملکرد قابل کنترل | ⚠️ | SQL برابر B است. رفت‌وبرگشت شبکه و کش در سطح کاربر لازم است. **[نیازمند تست]** |
| **کاهش معنادار حجم نسبت به B** | ❌ | حجم **افزایش** می‌یابد: Adapter، مولد سیاست، همگام‌سازی و سرویس جدید. |
| **UI ساده** | ❌ | UI آماده رایگان وجود ندارد؛ همان فرم B به‌علاوه مولد سیاست لازم است. |
| **حفظ امکانات بومی** | ❌ | فقط با همه کارهای B (bypass، رویداد و Workflow)، به‌علاوه وابستگی دسترس‌پذیری CRM به سرویس خارجی |

**تصمیم نهایی: `NO-GO`.** Cerbos یک موتور تصمیم خوب و Apache-2.0 است. اما در Twenty، بخش گران کار ترجمه به SQL، ارث بین‌موجودیتی، نوشتن، bypass، رویداد و UI است و Cerbos هیچ‌کدام را حذف نمی‌کند. در عوض یک سرویس، یک Adapter و یک لایه همگام‌سازی سیاست اضافه می‌کند. **گزینه B ممیزی قبلی کوتاه‌ترین مسیر باقی می‌ماند.**

**موارد نیازمند تست، اگر معمار بخواهد Cerbos را دوباره بسنجد:**
1. خروجی واقعی `PlanResources` برای سناریوهای A تا D روی v0.58.0
2. تأخیر `PlanResources` روی شبکه محلی
3. رفتار Plan با `principal.attr` بزرگ (صدها گروه)
