# ACCESS-01 · Phase 4 | قرارداد اجرایی مدل

**نسخه اجرایی تحویل به مدل • ۲۵ دسامبر ۲۰۲۶ • آماده شروع، بدون ادعای قبولی**

مخزن [crm-platform](https://github.com/mrnikiemami-code/crm-platform) روی شاخه `feat/crm129-g040-fast-dev` و مبنای `3f03320a3deb440445d7776c9dc8f9861b031f98`.

این فایل مرجع اجرایی Phase 4 برای Issue #3 است. فایل والد را بازنویسی نکنید. در تعارض با §۹ و §۱۰ نسخه مبنا، این قرارداد برای Phase 4 مقدم است. ماتریس پذیرش خطوط ۱۰۵۷ تا ۱۰۷۰ فایل والد با استثنای سنجش محدود P4.10 پابرجاست. هیچ فاز دیگری تغییر نمی‌کند.

## دستور آغاز و حدود اختیار

با ارجاع مستقیم مالک برای اجرای Issue #3 طبق این نسخه، دامنه کار محلی شامل تغییرات کد و تست Phase 4، گزینه D با یک ستون و یک Migration در محیط ایزوله، یک خواندن primary در پذیرش گرم، قرارداد P4.06، قفل چرخه حذف P4.07 و بودجه P4.10 است. این استثنا فقط منع ستون و تصمیم Redis در خطوط ۱۰۸۸، ۱۱۸۶ و ۱۱۸۸ نسخه مبنا را در این دامنه جایگزین می‌کند. مدل راهکار یا آستانه دیگری انتخاب نکند. انتشار، استقرار، اعمال Migration روی DEV یا محیط عملیاتی و تغییر خارج از این دامنه مجاز نیست.

**اولین خروجی قابل تحویل** در همان Worktree اصلاح حداقلی سه محل خطای تایپ، خروجی typecheck و جدول مبنا را تولید کنید. در صورت نبود محیط پروژه، هیچ تغییر از راه GitHub API را جایگزین اجرای محلی نکنید. نبود DB یا Redis ایزوله فقط سنجش و بخش‌های وابسته را متوقف می‌کند. اگر ثبت baseline ممکن نیست قبل از تغییر رفتار توقف کنید و مستندسازی مسیرها و تست‌های مستقل را ادامه دهید.

- ابتدا `git branch --show-current`، `git rev-parse HEAD`، `git status --short` و `git diff --check` را ثبت کنید. در شروع، HEAD باید با SHA تحویل Issue #3 یکسان باشد. با مقایسه git diff --name-only از مبنای محصول تا SHA تحویل، تنها تغییر مجاز پیش از شروع همین فایل است. در ادامه کار diff محلی خود را با تغییرات اولیه کاربر اشتباه نگیرید. اختلاف دیگر با مبنا یا تغییر کاربر در فایل هدف را حفظ و همان بخش را متوقف کنید. هیچ reset، stash، checkout، commit یا push انجام نشود.
- فقط Worktree و وابستگی‌های نصب‌شده، PostgreSQL و Redis آزمایشی موجود. ساخت شاخه، پورت، دیتابیس، کانتینر، وابستگی، Cache مستقل، Full Build و مرورگر ممنوع. DEV روی localhost:3001 خارج از آزمایش است. Phase 5، ACCESS-02، تغییر ORM و بازنویسی تاریخچه Migration خارج از دامنه‌اند.
- پیش از هر تست نوشتنی، نام DB واقعی با `SELECT current_database()`، جداسازی Redis و مقصد اتصال harness تأیید شود. Native فقط روی `test` و fixture PostgreSQL فقط روی `access01_acceptance_test`. نبود شواهد جداسازی، مانع همان تست است. هیچ پاک‌سازی عمومی، seed دمو یا چاپ URL اتصال مجاز نیست.
- ترتیب قطعی اجرا از گام ۱ P4.01 شروع می‌شود. بلافاصله مبنای P4.10 را ثبت کنید. سپس گام‌های ۲ تا ۴ P4.01 و به ترتیب P4.02 تا P4.09 و در پایان مقایسه P4.10 را اجرا کنید. تست‌ها همراه تغییر نوشته و در P4.08 و P4.09 تجمیع شوند. برای بسته‌های مجاز منتظر تأیید مرحله‌ای نمانید.

## نقشه سورس

همه مسیرها نسبت به `packages/twenty-server/src/engine/` هستند. نام‌های کوتاه فقط ارجاع این سندند.

- **OP** — `metadata-modules/object-permission/object-permission.service.ts`
- **Role** — `metadata-modules/role/role.service.ts`
- **Cache** — `workspace-cache/services/workspace-cache.service.ts`
- **Orchestrator** — `workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service.ts`
- **Types** — `workspace-manager/workspace-migration/types/workspace-migration-orchestrator.type.ts`
- **GuardSpec** — `workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/__tests__/get-committed-record-access-dependency.util.spec.ts`
- **Guard** — `workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/get-committed-record-access-dependency.util.ts`
- **TargetHandler** — `workspace-manager/workspace-migration/workspace-migration-runner/action-handlers/role-target/services/update-role-target-action-handler.service.ts`
- **Refusal** — `workspace-manager/workspace-migration/workspace-migration-runner/exceptions/workspace-migration-refusal.exception.ts`
- **Runner** — `workspace-manager/workspace-migration/workspace-migration-runner/services/workspace-migration-runner.service.ts`
- **Lock** — `workspace-manager/workspace-migration/workspace-migration-runner/utils/acquire-workspace-metadata-write-lock.util.ts`
- **Footprint** — `workspace-manager/workspace-migration/workspace-migration-runner/utils/get-workspace-migration-record-access-dependency.util.ts`
- **Source** — `workspace-manager/workspace-migration/workspace-migration-runner/utils/verify-protected-workspace-migration-source.util.ts`
- **Workspace** — `core-modules/workspace/services/workspace.service.ts`
- **App** — `core-modules/application/application.service.ts`

برای تعیین مسیر نمادهای دیگر، از ریشه سرور اجرا کنید. نام فایل تولیدی Migration تابع قرارداد زمانی همان مخزن است.

```bash
rg -n 'class (WorkspaceEntity|WorkspaceORMManager|PermissionsService|UserWorkspaceService|ApiKeyService|ApplicationSyncService|CleanerWorkspaceService|WorkspaceDeletionApplicationUninstallJob|CustomDomainManagerService)' src
rg -n 'createNativeRecordAccessWorkspace|record-access-invalidation|ACCESS01_TEST_DATABASE_URL' test src
rg --files | rg 'jest.*config|record-access-acceptance.postgres|workspace-cache.*spec|flat-role-target-validator'
```

## P4.01 — تثبیت مبنا و قرارداد ورودی

**ورودی** مبنای بالا. **خروجی** قرارداد تایپ‌شده، جدول مسیرها و مبنای قابل اندازه‌گیری.

1. هفت خطای گزارش قبلی را با سورس تطبیق دهید. در OP حوالی ۲۵۲ و Role حوالی ۴۱۱ ابتدا `.filter(isDefined)` مستقل و سپس شرط دامنه اعمال کنید. در Runner مرجع application تأییدشده را پیش از dispatch ثابت نگه دارید و در جبران همان مرجع را مصرف کنید. از cast اجباری، non-null assertion و خاموش‌کردن خطا خودداری کنید. فایل موقت خارج از commit را تغییر ندهید.
2. پیش از این گام، مبنای عملکرد P4.10 را ثبت کنید. در Types، Orchestrator و Source برای مسیر محافظت‌شده منشأ را الزامی کنید. قبل از تغییر optimistic، هویت workspace و application، نوع فراخوان، شناسه actor یا منشأ سیستمی بومی، دامنه selected/application، رکوردهای اولیه، غیاب مورد انتظار، روابط ضمنی و فهرست کامل شناسه‌های دامنه مؤثر را کپی کنید. برای patch تفاوت omitted، null و مقدار صریح حفظ شود. دسترسی سیستمی جدید تعریف نشود.
3. در سند شواهد یک ردیف برای هر مسیر بنویسید. ستون‌ها شامل فایل و تابع، داده خوانده یا نوشته‌شده، مالک تراکنش، محل قفل، افزایش نسخه، مصرف‌کننده و تست باشند. از فراخوان‌های Runner، تغییر نقش، عضویت، کلید، Agent، تنظیمات، Application، ORM، Admin، Job و رویدادهای حذف شروع کنید. تغییر مستقیم، cascade و maintenance را به مسیر والد پیوند دهید. فرمان تاریخی فقط با شاهد عدم اجرای هم‌زمان مستثناست.
4. در Refusal و Orchestrator نوع واقعی metadata، عملیات، شناسه universal و کد ثابت حمل شود. همه خطاها به objectPermission نگاشت نشوند. کد dependency فعلی و `WORKSPACE_MIGRATION_SOURCE_CONFLICT` حفظ شوند. خطای مجوز همان قرارداد بومی بماند.

**پذیرش** هر مسیر دقیقاً یک مالک دارد، مسیر ناشناخته صفر، تست Source برای ردیف غایب، تغییر مجموعه، patch ناقص و no-op وجود دارد. خطاهای محیط از خطاهای محصول جدا ثبت شوند. قبل از تغییر رفتار، پروتکل P4.10 را روی مبنا اجرا کنید. اگر اصلاح تایپ لازم بود، فقط همان اصلاحات را با diff مستقل به‌عنوان baseline اصلاح‌شده ثبت کنید.

## P4.02 — یک تراکنش و یک مرجع معتبر

**وابسته به P4.01 و مبنای ثبت‌شده.** تصمیم نهایی طراحی این نسخه استفاده از PostgreSQL اصلی و Cache بومی Twenty است.

### نوشتن

- یک ستون `securityVersion bigint NOT NULL DEFAULT 0` در جدول متناظر WorkspaceEntity از طریق Migration استاندارد core اضافه کنید. در TypeScript نمایش رشته ده‌دهی حفظ شود. نسخه در DTO عمومی، payload تنظیمات و save کامل entity قابل نوشتن نباشد. فقط دستور افزایش اتمی با manager تراکنش مجاز است. `metadataVersion` تغییر نکند.
- در Runner.executeRun برای apply محافظت‌شده ابتدا پذیرش lifecycle در P4.07، سپس تراکنش READ COMMITTED، همان timeout هشت ثانیه و Lock.acquireWorkspaceMetadataWriteLock اجرا شود. همه خواندن‌های معتبر بعد از قفل با همان manager باشند. dry-run فقط advisory است. no-op واقعی تا پایان تأیید منشأ و actor ادامه یابد.
- Cache.readCommittedMaps و WorkspaceCacheRowsBatchLoader را یک بار برای کلیدهای لازم فراخوانید. داده resolve و dispatch، شناسه‌های preallocated، owner و روابط باید با snapshot تأییدشده سازگار باشند. اختلاف با منشأ، فقدان آن یا تغییر actor بعد از انتظار، قبل از اولین Handler رد شود. در حالت رد اولیه هیچ compensation اجرا نشود.
- پس از موفقیت هر تغییر مؤثر بر تصمیم دسترسی و قبل از commit، در همان تراکنش نسخه همان Workspace را یک بار افزایش دهید. تعداد ردیف برگشتی باید یک باشد. cascade زیرمجموعه همان تغییر است. تغییر صرفاً نمایشی، no-op، dry-run و rollback اختلاف نسخه صفر دارند. اثر ناشناخته مسیر محافظت‌شده پیش از نوشتن رد شود. حذف نهایی Workspace با نبود سطر به معنی عدم پذیرش است.
- در خطا rollback و release در finally، جبران فقط برای عملیات واقعاً اجراشده طبق قرارداد native. شکست انتشار پس از commit ثبت شود و پاسخ rollback جعلی ایجاد نکند. انتشار و event بومی باقی بمانند.

### خواندن

1. در PermissionsService یک مسیر مشترک پذیرش بسازید و WorkspaceORMManager، Admin، user/API/application و شروع هر job محافظت‌شده را از آن عبور دهید. اعتبار هویت و زمان انقضا را در هر پذیرش لحاظ کنید. actor برای write پس از انتظار دوباره با manager ارزیابی شود. مجوز قبلی برای درخواست جدید قابل استفاده نیست.
2. نقطه پذیرش گرم، خواندن نسخه و وضعیت معتبر Workspace از primary است. برای هر عملیات مستقل یک بار بخوانید و نتیجه immutable را در همان context نگه دارید. تکرار خواندن برای هر رکورد، relation یا resolver ممنوع است. نبود سطر، تعلیق مؤثر یا عدم دسترسی به primary طبق خطای native دسترسی را رد کند. عملیات قبلاً پذیرفته‌شده با تغییر بعدی لغو نشود.
3. در Cache فقط کلیدهای مؤثر بر مجوز را با workspace، نام کلید و نسخه namespace کنید. از storage، TTL، provider و eviction موجود استفاده شود. داده قدیمی بی‌نسخه miss است. Binding، role، permissions و metadata مؤثر همه باید نسخه یکسان داشته باشند. به مجموعه ناهم‌نسل برچسب نسخه جدید نزنید. hash و داده در یک envelope اتمی قرار گیرند. انتشار conditional در همان کلید نسخه‌دار با primitive اتمی موجود Redis انجام شود. داده محلی فقط پس از موفقیت انتشار یا خواندن برنده معتبر ثبت شود.
4. در miss با یک تراکنش read-only REPEATABLE READ روی primary ابتدا نسخه و سپس تمامی ورودی‌های لازم از همان manager خوانده شوند. provider دارای خواندن مستقل باید ورودی را از loader بگیرد. پیش از انتشار نسخه primary را دوباره مقایسه کنید. نتیجه ردشده یا تغییر نسخه فقط یک بار از ابتدا تکرار شود. پس از آن درخواست محافظت‌شده رد شود. در قطعی Redis فقط snapshot کامل و معتبر همان عملیات بدون ذخیره محلی قابل مصرف است. خرابی primary هرگز با Redis جبران نشود.
5. در بازگردانی backup پایگاه اصلی، قبل از بازگشایی پذیرش، فضای کلیدهای امنیتی و memo همه پردازش‌ها طبق رویه نگهداری موجود تعویض یا تخلیه شود. تغییر خودکار زیرساخت مجاز نیست.

**پذیرش** مقادیر تغییر نسخه برای commit مؤثر، rollback و no-op به‌ترتیب ۱، ۰ و ۰ باشند. تست cache گرم، miss، داده بدون نسخه، انتشار ردشده و snapshot یکپارچه لازم است. نتیجه نهایی منوط به تمامی نویسندگان P4.06 و P4.07 است.

## P4.03 — Guard مستقل

**وابستگی** قرارداد P4.01 و اتصال به snapshot در P4.02. در Guard.getCommittedRecordAccessDependency فقط snapshot پیش از batch و footprint صریح ورودی باشند. فراخوانی Runner پس از تأیید Source و قبل از dispatch بماند. حذف publisher قبلاً انجام شده، آن را بازسازی نکنید. validatorهای Field، Object و ObjectPermission قواعد عادی Twenty را نگه دارند. اجرای Guard هیچ write، state سراسری یا بازخوانی Cache نداشته باشد.

**پذیرش** GuardSpec با دو Workspace و شناسه مشابه، ترتیب معکوس و تکرار یک ورودی پاسخ یکسان بدهد. dependency حداقل یک شناسه پایدار و نوع واقعی metadata برگرداند. تغییر نامرتبط مجاز باشد.

## P4.04 — اثر واقعی تغییر رابطه

**وابستگی** P4.03. در Footprint.getWorkspaceMigrationRecordAccessDependency وضعیت پس از patch را با merge بومی بسازید. برای هر تغییر، فیلدهای ساختاری موجود در خطوط ۶۸ تا ۹۴ مبنا را با مقدار پیشین مقایسه کنید. تفاوت label یا ارسال مقدار برابر footprint مخرب نسازد. برای حذف و جابه‌جایی، دو سر رابطه، inverse، واسط و اعضای گروه MORPH قبلی و جدید با شاخص ساخته‌شده یک‌باره از maps لحاظ شوند. در Guard از resolveRecordAccessRelationStep و getRecordAccessPolicyRuleSets استفاده کنید. حذف Object شامل Fieldهای متعلق به آن است.

**پذیرش** برای Direct، Reverse، Junction، MORPH و WorkspaceMember هر کدام یک تغییر ساختاری مؤثر رد شود و کنترل نمایشی موفق باشد. تغییر مستقل در همان Workspace مجاز بماند. تعداد query در حلقه مسیرها صفر باشد.

## P4.05 — وراثت و چرخه Policy

**وابستگی** P4.03 و P4.04. در Guard از resolveRecordAccessPolicyLifecycle و resolveImplicitInheritedRecordAccessPolicy استفاده کنید. شاخص وابستگی ورودی بر اساس role و object بسازید. منبع وراثت permission با role دیگر مخلوط نشود. SQL NULL در projection با علامت استخراج‌شده توسط همان SELECT از JSONB null قابل تفکیک بماند. تصمیم lifecycle از helper بومی گرفته شود.

| وضعیت ثبت‌شده قبل از batch | نتیجه مورد انتظار |
|---|---|
| Active یا Damaged با وابستگی مؤثر | رد حذف مستقیم و cascade مرتبط |
| Clear یا detach در همان batch مخرب | رد، بدون تغییر جزئی |
| Clear معتبر در commit پیشین و بدون وابستگی دیگر | اجازه با حفظ اعتبارسنجی native |
| والد implicit یا منبع permission دارای مصرف‌کننده | رد حذف منبع |
| برگ صرفاً implicit بدون مصرف‌کننده و بدون policy محافظت‌شده | اجازه |
| ردیف مستقل در role دیگر | بدون منع اضافی |

**پذیرش** هر ردیف جدول با GuardSpec و موارد ذخیره‌شده حساس به NULL با fixture واقعی P4.09 پوشش داده شود. عملیات اصلاح مستقل policy خراب طبق مسیر بومی باقی بماند.

## P4.06 — نقش، عضویت و نویسندگان مستقیم

**وابستگی** P4.01 تا P4.05. قواعد جدول زیر برای اجرا الزام‌آورند.

| محل | عملیات قطعی |
|---|---|
| Role.deleteManyRoles | فقط intent بسازید. بعد از قفل مجموعه کامل Target را با منشأ مقایسه کنید. نقش مقصد باید متعلق به Workspace، موجود، خارج از مجموعه حذف و واجد شرایط نوع Principal باشد. آخرین admin، ممنوعیت حذف نقش پیش‌فرض و محدودیت actor حفظ شود. |
| User فعال، Agent موجود، API Key معتبر | انتقال به مقصد فقط با FlatRoleTargetValidatorService و قواعد native. یک مقصد نامعتبر کل batch را رد کند. |
| عضویت حذف‌شده یا غیرفعال، کلید revoked یا expired، Agent حذف‌شده | Rebind انجام نشود. Target وابسته فقط در حذف مجاز نقش با حذف بومی همان Target یا cascade قطعی حذف شود. وضعیت هویت و کلید دست‌نخورده بماند. ابهام هویت کل حذف را متوقف کند. فعال‌سازی مجدد نیازمند assignment معتبر است. |
| Runner و TargetHandler | فقط updateهای متناظر با intent تأییدشده را قبل از اولین حذف نقش مبدأ قرار دهید. بقیه ترتیب native را حفظ کنند. هر update دقیقاً یک ردیف و جمع updateها برابر شمار واجدان شرایط باشد. کنترل خاص rebind روی assignment عادی تحمیل نشود. |
| UserWorkspaceService.deleteUserWorkspace | تغییر مؤثر عضویت و حذف مستقیم Target با همان manager، fence و افزایش نسخه انجام شود. لغو دسترسی به موفقیت rebind وابسته نشود. |
| ApiKeyService.create/update/revoke | ایجاد و اتصال نقش با قرارداد native انجام شود. در شکست اتصال، جبران فقط برای کلید تازه همان عملیات باشد. تغییر liveness و حذف جبرانی با manager و نسخه معتبر انجام شوند. تاریخ انقضا در پذیرش نیز کنترل شود. |
| Workflow و Agent cleanup | زیر همان fence، نقش مختص Agent، نبود assignment و وابستگی احراز شود. حذف فقط در حالت قطعی و بدون rebind انجام شود. در ابهام نقش حفظ شود. خطای DB یا مجوز به موفقیت تبدیل نشود. |
| Workspace.updateWorkspaceById و CustomDomainManagerService | save مبتنی بر spread کامل را به patch فیلدهای صریح محدود کنید. defaultRoleId فقط در تغییر صریح، با کنترل مقصد و قفل به‌روز شود. ستون نسخه هرگز از entity قدیمی نوشته نشود. رفتار DNS و hooks حفظ شود. |

**پذیرش** برای هر سطر یک کنترل مجاز و یک کنترل رد یا عدم تغییر ثبت کنید. شکست میانی انتقال، تمام Targetها و نسخه را به مقدار اولیه برگرداند. تغییر تنظیمات نامرتبط نقش پیش‌فرض را تغییر ندهد. SQL مستقیم و FK فقط یک افزایش نسخه در تراکنش والد تولید کنند. مسیر محافظت‌شده طبقه‌بندی‌نشده مانع پایان است.

## P4.07 — حذف Application و Workspace

**وابستگی** P4.02 و P4.06. حذف بومی و ترتیب hookها حفظ شوند.

1. در ApplicationSyncService.uninstallApplication دامنه مالکیت کامل و وابستگی‌های خارج از Application وارد Source شوند. در App.delete پس از startTransaction و پیش از اولین update در خط ۷۱۶، قفل mutation را بگیرید و با manager هویت، مالکیت و cascade باقی‌مانده را مجدد بخوانید. در رد، file reference، File Row و Application تغییر نکنند. برای تراکنش قبلی uninstall ادعای rollback نکنید.
2. برای drain از PostgreSQL advisory lock بومی با کلید مجزای workspace و namespace ثابت `access01-lifecycle` استفاده کنید. هر mutation محافظت‌شده پیش از قفل تراکنش روی اتصال اختصاص‌یافته QueryRunner قفل session مشترک بگیرد و تا اتمام انتشار، جبران و کار الزامی همان عملیات نگه دارد. اتصال در finally پس از unlock آزاد شود. مسیر تو در تو context و مالک قفل بیرونی را به ارث ببرد. اتصال با unlock نامطمئن به pool سالم برنگردد.
3. مسیر حذف ترتیب ثابت دارد. ابتدا قفل session موجود application-uninstall در مرز بیرونی، سپس قفل lifecycle انحصاری پیش از حذف عضو یا purge، سپس قفل کوتاه تراکنشی فقط برای write داخلی. درخواست lifecycle با try-lock محدود به ۸ ثانیه و تعارض بومی پایان یابد. در شکست acquisition هیچ purge انجام نشود. قفل انحصاری تا پایان مرحله مخرب یا ثبت soft delete باقی بماند. پس از کسب shared وضعیت زنده Workspace از primary دوباره خوانده شود.
4. Workspace.deleteWorkspace، hardDeleteWorkspaceWithApplicationUninstallLock، CleanerWorkspaceService و WorkspaceDeletionApplicationUninstallJob از یک مالک بیرونی برای هر عملیات استفاده کنند. در مسیر دارای قفل uninstall دوباره آن را نگیرید. عملیات داخلی حذف فقط از پارامتر خصوصی context همان فراخوان، با شناسه Workspace منطبق و دامنه پاک‌سازی محدود عبور کند. هیچ مجوزی از ورودی درخواست دریافت نشود. hook خارجی خارج از تراکنش اجرا شود. هنگام pending فقط پاک‌سازی بومی مالک حذف مجاز است. فراخوان معکوس از mutation به قفل uninstall، callback منتظر همان قفل یا مصرف اتصال اضافه بدون ظرفیت اثبات‌شده، مانع ادغام است.
5. قبل از اجرای این تغییر، مسیرهای دارای session lock را با تست آزادسازی اتصال و ظرفیت pool موجود تطبیق دهید. اگر API موجود نگهداری امن اتصال تا پایان side effect را پشتیبانی نمی‌کند، همان بخش BLOCKED است. زیرساخت یا pool جدید نسازید.

**پذیرش** هنگام باز بودن عملیات قبلی purge آغاز نشود. پس از بسته شدن پذیرش هیچ mutation عادی جدید وارد نشود. کنترل حذف مجاز، حذف نرم و سخت، توقف hook، خطای انتشار و آزادسازی اتصال تست شوند. تعداد قفل و اتصال امانت‌گرفته پس از پایان به مبنا برگردد. Workspace دوم مستقل پیش برود.

## P4.08 — اثبات یکپارچگی بومی

**وابستگی** P4.03 تا P4.07. کنار `test/integration/graphql/suites/role/record-access-invalidation.integration-spec.ts` یک suite متمرکز `record-access-phase4.integration-spec.ts` بسازید. setup و teardown از createNativeRecordAccessWorkspace، subject و control مستقل، درخواست native و helperهای فعلی manifest استفاده کنند. مجموعه قبلی را کامل تکرار نکنید.

- برای Object، Field، Role، ObjectPermission و uninstall دارای وابستگی بین دو Application، پیش و پس از رد شناسه‌ و مقدار metadata، DDL، ردیف‌های مرتبط، Target، نسخه و مجموعه شناسه رکوردهای قابل مشاهده را مقایسه کنید. نتیجه باید برابر باشد. در حذف نهایی App فقط محدوده تراکنش همان مرحله مبناست.
- کنترل‌های موفق شامل تغییر label، حذف مستقل، clear ثبت‌شده در تراکنش قبلی، rebind مجاز، cleanup مجاز و حذف Workspace آزمایشی باشد. event و خطای native با نوع درست بررسی شوند.
- خواندن پس از تغییر از درخواست تازه با همان هویت و کنترل مستقل انجام شود. هیچ reload دستی، mock مجوز یا حذف داده خارج از fixture مجاز نیست. teardown حتی هنگام شکست اجرا و نتیجه آن ثبت شود.

## P4.09 — هم‌زمانی و سازگاری

**وابستگی** P4.02، P4.06 تا P4.08. از زیرساخت `src/engine/twenty-orm/record-access/__tests__/record-access-acceptance.postgres.spec.ts` در spec مجاور استفاده کنید. دو اتصال مستقل، barrier قطعی و timeout محدود لازم است. از sleep یا تکرار تا موفقیت استفاده نشود. اختلال‌ها فقط در مرز adapter آزمایشی و کلیدهای fixture اعمال شوند. سرویس مشترک متوقف نشود.

| شناسه | سناریو | شرط قبولی |
|---|---|---|
| C1 | دو مصرف‌کننده گرم و یک کنترل مستقل | نتیجه اولیه برابر با داده committed |
| C2 | تغییر محدودکننده role، policy و binding در سه مورد جدا | پذیرش بعدی مطابق primary و کنترل بدون تغییر |
| C3 | انتشار ناموفق و توقف worker آزمایشی بعد از commit | پذیرش جدید مطابق نسخه ثبت‌شده، بدون اتکا به انتشار |
| C4 | قطع و بازیابی Redis با داده سازگار قدیمی fixture | فقط snapshot معتبر یا رد، بدون تغییر داده سایر تست‌ها |
| C5 | تکمیل دو rebuild با ترتیب معکوس | فقط نسخه معتبر قابل مصرف باشد |
| C6 | رد انتشار conditional | نتیجه ردشده در memo و خروجی استفاده نشود |
| C7 | داده ورودی چند نسخه | بازسازی یکپارچه یا رد پس از یک retry |
| C8 | rollback و dry-run | نسخه، خروجی و تعداد انتشار مؤثر بدون تغییر |
| C9 | primary ناموجود برای پذیرش تازه | رد کنترل‌شده مطابق خطای بومی |
| T1 | هر دو ترتیب دو نویسنده، no-op، patch و app slice | نتیجه سریالی یا conflict، هیچ اثر جزئی |
| T2 | تغییر صلاحیت actor یا مقصد هنگام انتظار | مجوز و مقصد در نقطه اجرای قفل‌شده معتبر باشند |
| T3 | timeout، خطای Handler و رد پیش از dispatch | آزادسازی کامل، اجرای بعدی موفق و جبران پیش از dispatch صفر |
| T4 | SQL NULL، JSON null و داده ناسازگار fixture | نتیجه مطابق P4.05 و امکان اصلاح مجاز |
| T5 | حذف هم‌زمان، عملیات در حال انتشار و Workspace دوم | عدم هم‌پوشانی purge، حذف بومی موفق و پیشرفت مستقل |

تست دو نمونه در یک پردازش معادل دو پردازش نیست. آزمایش adapter معادل failover واقعی نیست. نوع شاهد جداگانه ثبت شود. اگر توقف واقعی worker مستقل یا بازگشت واقعی Redis در محیط ایزوله موجود قابل اثبات نیست، همان مورد باز بماند و نشان نهایی صادر نشود.

## P4.10 — سنجش، تحویل و بازگشت

**وابستگی** ثبت اولیه پس از اصلاح کامپایل و پیش از تغییر رفتاری، ثبت نهایی پس از P4.09. این حدود معیار پذیرش هستند. نتیجه واقعی باید ثبت شود.

1. از یک harness، fixture، عملیات، نسخه runtime و تنظیم pool یکسان استفاده کنید. تعداد واقعی نقش، هدف، object، field و permission ثبت شود. fixture باید حداقل دو نقش، دو هویت و policy فعال و permission غیرخالی داشته باشد. در صورت نبود داده نماینده، نتیجه فقط برای fixture معتبر است.
2. در هم‌زمانی ۱ و ۸ برای هر نسخه ۱۰۰ گرم‌سازی و سه دور ۵۰۰ پذیرش گرم، ۳۰ cold و ۳۰ تغییر مجاز اجرا کنید. cold با fixture تازه یا eviction محدود همان کلید آزمایشی ایجاد شود. زمان تا پاسخ برنامه، زمان rebuild، commit تا پایان انتشار، SQL اصلی و رفت‌وبرگشت Redis جدا ثبت شوند. p50 و p95 با رتبه نزدیک بالاتر روی نمونه‌های هر حالت گزارش شوند. خطاها و timeout جدا شمارش شوند.
3. با ۱، ۱۰ و ۱۰۰ رکورد و یک شکل query یکسان، تعداد SQL مربوط به مجوز ثابت باشد. بودجه گرم حداکثر یک خواندن اصلی اضافه در هر پذیرش مستقل، صفر rebuild روتین و صفر رفت‌وبرگشت Redis اضافه روی hit محلی معتبر است. برای هر سطح هم‌زمانی افزایش p95 گرم حداکثر بزرگ‌ترِ ۲ میلی‌ثانیه یا ۱۵٪ مبنا و رشد p95 سرد و تغییر مجوز حداکثر ۲۵٪ است. عبور از بودجه BLOCKED است. تغییر آستانه توسط مدل ممنوع است.
4. از `packages/twenty-server` با ابزار نصب‌شده اجرا کنید. `npx --no-install tsgo -p tsconfig.json --noEmit` و `npx --no-install jest --config "$CONFIG" --runInBand --runTestsByPath "$SPEC"` را به کار ببرید. CONFIG را از config همان suite در scripts مخزن و SPEC را از مسیر دقیق spec بالا تنظیم کنید. برای هر خانواده ابتدا با `--listTests` تطابق مسیر را تأیید کنید. در محیط فاقد runner، بسته نصب نشود. برای fixture PostgreSQL فقط متغیر موجود ACCESS01_TEST_DATABASE_URL مجاز است. صفر تست کشف‌شده شکست است.
5. فقط در ACCEPTANCE.md و CORRECTION-PROGRESS.md همان پوشه، SHA، diff، مسیر و تابع، دستور، exit code، شمار تست، مدت، داده خام سنجش، نتیجه هر شناسه، وضعیت cleanup و موارد اثبات‌نشده ثبت شود. خروجی غیرصفر typecheck حتی با خطای فایل موقت PASS نیست. در پایان `git diff --check` و `git status --short` را با ابتدا تطبیق دهید.

### استقرار و بازگشت، فقط برای مرحله مجاز بعدی

هیچ استقرار یا Migration عملیاتی در این مأموریت انجام نشود. در آزمایش، up روی داده موجود و پیش‌فرض رکورد تازه اثبات شود. برای انتشار بعدی، قبل از فعال‌سازی قرارداد جدید همه نویسندگان و مصرف‌کنندگان قدیمی تخلیه شوند. فعال‌سازی مختلط مجاز نیست. ابتدا Migration افزایشی و سپس نسخه هماهنگ همه سرویس‌ها و workerها، کنترل سلامت و در آخر بازگشایی پذیرش. در شکست، پذیرش محافظت‌شده بسته بماند، ستون حفظ شود و فقط نسخه سازگار با قرارداد معتبر بازگردد. حذف ستون روی داده عملیاتی یا بازگشت خودکار به پذیرش قدیمی ممنوع است.

### قاعده پایان مدل

برای هر مورد PASS فقط با شاهد، FAIL برای نتیجه خلاف انتظار و BLOCKED برای نبود مجوز، محیط یا تضمین لازم ثبت شود. وابسته به مورد ناموفق را اجراشده محسوب نکنید. کار مستقل مجاز را ادامه دهید. در پایان فقط یک گزارش تجمیعی بدهید.

- همه معیارها و مجوزها کامل، صفر خطای محصول و صفر مورد اثبات‌نشده — `ACCESS_01_PHASE_4_READY_FOR_ARCHITECT_REVIEW`
- هر وضعیت دیگر — `ACCESS_01_PHASE_4_BLOCKED` همراه شناسه بسته، مسیر، انتظار، مشاهده و مانع دقیق.

هیچ‌یک از این نشان‌ها مجوز شروع Phase 5 نیست.

