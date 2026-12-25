# ACCESS-01 | ممیزی متمرکز Source

مبنای سورس [a1faa2a](https://github.com/mrnikiemami-code/crm-platform/commit/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3) و پچ‌های محلی قبلی است. این بررسی جایگزین Jest یا سنجش محیط اصلی نیست.

## دامنه

در [Source](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/verify-protected-workspace-migration-source.util.ts) فهرست ۱۱ نوع محافظت‌شده مبنا قرار گرفت. جدول زیر از خواندن Mapperهای همین نسخه به دست آمد. هر نام در ستون دوم پیشوند دو ستون Ids و UniversalIdentifiers است. برای هر ۲۷ جفت، هر دو map از همان عضو Entity خوانده می‌شوند. این‌ها ارجاع معکوس‌اند. مقایسه به همین ستون‌ها در همان نوع محدود است. ترتیب واقعی UI، ترتیب شروط و sort، position و سایر مقادیر ردیف‌ها تغییر نمی‌کند. برای مجموعه‌های دارای ترتیب کاربردی، مقایسه‌گر عمومی معرفی نشده است.

| نوع و سورس | روابط معکوس | تعداد |
|---|---|---:|
| [objectMetadata](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-object-metadata/utils/from-object-metadata-entity-to-flat-object-metadata.util.ts) | view، indexMetadata، searchFieldMetadata، field، objectPermission، fieldPermission، pageLayout، commandMenuItem، navigationMenuItem | 9 |
| [fieldMetadata](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-field-metadata/utils/from-field-metadata-entity-to-flat-field-metadata.util.ts) | kanbanAggregateOperationView، calendarView، calendarEndView، mainGroupByFieldMetadataView، viewField، viewFilter، fieldPermission، viewSort، searchFieldMetadata | 9 |
| [objectPermission](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-object-permission/utils/from-object-permission-entity-to-flat-object-permission.util.ts) | ندارد | 0 |
| [fieldPermission](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-field-permission/utils/from-field-permission-entity-to-flat-field-permission.util.ts) | ندارد | 0 |
| [role](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-role/utils/from-role-entity-to-flat-role.util.ts) | roleTarget، objectPermission، rolePermissionFlag، fieldPermission، rowLevelPermissionPredicate، rowLevelPermissionPredicateGroup | 6 |
| [roleTarget](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-role-target/utils/from-role-target-entity-to-flat-role-target.util.ts) | ندارد | 0 |
| [permissionFlag](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-permission-flag/utils/from-permission-flag-entity-to-flat-permission-flag.util.ts) | rolePermissionFlag | 1 |
| [rolePermissionFlag](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-role-permission-flag/utils/from-role-permission-flag-entity-to-flat-role-permission-flag.util.ts) | ندارد | 0 |
| [rowLevelPermissionPredicate](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-row-level-permission-predicate-entity-to-flat-row-level-permission-predicate.util.ts) | ندارد | 0 |
| [rowLevelPermissionPredicateGroup](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-row-level-permission-predicate-group-entity-to-flat-row-level-permission-predicate-group.util.ts) | childRowLevelPermissionPredicateGroup، rowLevelPermissionPredicate | 2 |
| [agent](https://github.com/mrnikiemami-code/crm-platform/blob/a1faa2ae2d0c23284f81ce64b5a7c066b8c737b3/packages/twenty-server/src/engine/metadata-modules/flat-agent/utils/transform-agent-entity-to-flat-agent.util.ts) | ندارد | 0 |

در صورت تفاوت، فقط جابه‌جایی کامل جفت‌های یکتا و هم‌اندازه با دو ستون موجود قابل پذیرش است. تغییر عضو، جابه‌جایی یک ستون، تغییر زمان یا مقدار permission و تغییر آرایه‌های ناشناخته تابع مقایسه قبلی است. projection همان دامنه کلیدهای انتظار را دارد. مقایسه کامل caller همچنان کل ردیف را می‌سنجد. هیچ ترتیب ذخیره‌شده‌ای بازنویسی نمی‌شود. هزینه هر جفت متفاوت خطی است. اثر واقعی بر latency سنجیده نشده است.

## اجرای متمرکز قبل از Benchmark

۱. Worktree فعلی و diff محلی حفظ شوند. پیش از هر اعمال از ریشه مخزن git apply --check با مسیر فایل اجرا شود. هیچ reset یا اعمال اجباری انجام نشود.

۲. ابتدا فقط ACCESS01-trace.patch برای تشخیص روی نسخه پیش از اصلاح تجمیعی اعمال شود. این پچ برای وضعیت گزارش‌شده پس از P1 ساخته شده است. روی Runner دارای تغییر تایپ محلی ابتدا تطابق hunkها بررسی شود. trace با NODE_ENV=test و ACCESS01_TRACE=1 در پردازش سرور فعال می‌شود. خروجی P4_SOURCE و P4_RUNNER بدون فیلتر launcher به‌صورت محلی نگه داشته شود. از ثبت داده‌های ردیف، توکن و URL اتصال خودداری شود. در همان helper تست، هنگام dispatch و پایان، شماره صفرمبنا، شماره موج و workspaceId آزمایشی ثبت شود. با فرض یک تغییر هم‌زمان در هر Workspace تطبیق رویداد در بازه شروع و پایان ممکن است. setup باید مرحله جدا داشته باشد.

۳. فقط زیرمجموعه mutation با همان شروع و توزیع و ۳۰ درخواست هم‌زمانی ۸ اجرا شود. در صورت وابستگی به state مراحل قبلی، همان وضعیت اولیه از fixture بومی فراهم شود. شماره‌های ۲۴ تا ۲۹ را از روی dispatch واقعی تطبیق دهید. بدون داده زمان‌بندی، الگوی ۸+۸+۸+۶ فرض است. برای هر رد، stage، metadata، changed، missing و pairedPermutations ثبت شود. فهرست changed اختلاف خام است. وجود یک جفت جابه‌جاشده در کنار تغییر دیگر برای انتساب علت کافی نیست. stage=lock-timeout نیز مستقل بررسی شود. ابزار فقط اولین ردیف ردشده را گزارش می‌کند. اگر مورد بازتولید نشد، علت تاریخی همچنان نامعلوم است.

۴. فقط trace را با git apply -R --check و سپس git apply -R روی همان فایل پچ حذف کنید. متغیر تشخیصی حذف شود. در صورت نبود تطابق، تغییرات محلی را بازنویسی نکنید. مطابق وضعیت واقعی فقط یکی از ACCESS01-after-P1.patch یا ACCESS01-after-P2.patch را اعمال کنید. P1 یعنی فقط پچ Object قبلی و P2 یعنی هر دو پچ Object و Field. نسخه P1 شامل اصلاح Field هم هست. تست‌های قبلی حفظ می‌شوند.

۵. تست‌های Comparator و Source و Guard و typecheck واقعی را اجرا کنید. سپس فقط mutation با هم‌زمانی ۸، موفقیت ۳۰ از ۳۰ با شاهد PostgreSQL، صفر conflict، retry، timeout و no-op. تأیید کنید تغییر واقعی روابط در هر دو سناریوی رقابتی قبلی همچنان طبق قرارداد بررسی می‌شود. اگر رد باقی ماند از همان تست متمرکز و تشخیص استفاده شود. سری کامل تا رفع مانع و تأیید شمارنده‌ها تکرار نشود. پس از رفع، یک اجرای کامل Baseline با تنظیمات مصوب و بدون trace ثبت شود.

## حدود شواهد

در شش لاگ اصلی فقط کد عمومی و ترتیب ۲۵، ۲۴، ۲۸، ۲۷، ۲۶، ۲۹ وجود دارد. رویداد dependency:fieldMetadata مربوط به setup مستقل بوده است. ابزار جدید رویداد گذشته را بازیابی نمی‌کند. هیچ‌یک از ۱۸ دسته خام قبلی به عنوان مبنای معتبر استفاده نشود.

آزمون محلی با Node، حذف typeها، جایگزینی isEqual با isDeepStrictEqual و adapter تست اجرا شد. ۲۳ تست قبلی Object، ۹ تست Field در نسخه P2 و ۵۵ تست جدید، به علاوه ۱۲ مسیر با جابه‌جایی هم‌زمان چند رابطه بررسی شدند. این نتایج روی فایل‌های موقت مشتق از GitHub هستند. هیچ اجرای بومی، بررسی کامل مصرف‌کنندگان downstream، typecheck پروژه یا دسترسی به Worktree قبلی در این جلسه انجام نشد.

