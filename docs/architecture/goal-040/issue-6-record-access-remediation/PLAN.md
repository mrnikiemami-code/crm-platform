# Issue #6 | برنامهٔ اصلاح اتصال دسترسی رکورد

مبنای ممیزی [7fb3f3b98e3](https://github.com/mrnikiemami-code/crm-platform/commit/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569) است. این سند ادامهٔ [Issue #6](https://github.com/mrnikiemami-code/crm-platform/issues/6) است. آن را در GitHub بخوان و روی همان Worktree محلی شامل شش کامیت ممیزی اجرا کن. برای دریافت این سند شاخه را عوض نکن و merge یا pull انجام نده.

**هدف تحویل** در اجرای عادیِ مجاز، قواعد ذخیره‌شده از مسیر فعلی Role/Object روی خواندن و نوشتن Company و eventLead اعمال شوند. اجرای شش تابع مستقل ORM نباید به نگاشت تست وابسته باشد. دو تابع مستقل ذخیره از قبل متصل‌اند. هیچ قابلیت یا مجوزی را برای همه فعال نکن.

## وضعیت شروع

- [سرویس ذخیره](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service.ts#L230-L268) دو تابع محاسباتی را فراخوانی می‌کند. این مرحله انجام شده است. آن را تکرار نکن.
- [خواندن تنظیم تست](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/utils/apply-metadata-record-access.util.ts#L19-L39) خارج از محیط تست مقدار undefined می‌دهد. [تعیین وضعیت](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/utils/resolve-metadata-record-access.util.ts#L190-L215) در نبود نگاشت به off می‌رسد. off وضعیت نمونهٔ آزمایشی است و دربارهٔ وجود قاعدهٔ بومی تصمیم نمی‌گیرد.
- [آزمون فعلی](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/test/integration/twenty-orm/company-record-access.integration-spec.ts#L1261-L1276) پس از حذف نگاشت، فراخوانی نسخهٔ اصلی و صفر بودن فراخوانی نسخهٔ مستقل را انتظار دارد. این انتظار باید با اصلاح اتصال تغییر کند. تست‌های سبز قبلی این مسیر را اثبات نمی‌کنند.
- تغییرات محلی گزارش‌شده در `company-record-access.integration-spec.ts`، `setup-test.ts` و `jest.d.ts` در مرجع بالا نیستند. پیش از ویرایش، فقط diff همین فایل‌ها و مسیرهای متأثر را بخوان. کار نیمه‌تمام Entitlement و restart را حفظ و تکمیل کن.

## قواعد ثابت و لازم‌الاجرا

تنها مأموریت این Issue جایگزینی تابع‌به‌تابع منطق اختصاصی و ضروری Enterprise در دسترسی رکورد، با حداقل تغییر در مسیر فعلی Twenty است. مجری اجازهٔ لغو، تغییر یا استثناگذاری بر این قواعد را ندارد. قواعد ثابت Issue #6 در همهٔ مراحل برقرارند. فهرست قراردادها، گزارش‌های قبلی و هدف زمانی مجوز گسترش دامنه نیستند.

- تعریف تابع و فراخوانندهٔ واقعی را در Worktree بخوان. فقط بخش ضروریِ فاقد پوشش مستقل در فایل دارای نشان `/* @license Enterprise */` در دامنه است. برچسب فایل مجوز بازنویسی کل سرویس نیست. [فهرست قراردادها](https://github.com/mrnikiemami-code/crm-platform/blob/bf7fd266ebe124cec34eb23defb9a1b0632b5ff8/docs/architecture/goal-040/record-access-contracts/CONTRACTS.md) فقط برای یافتن مسیرهاست.
- نام، امضا، ورودی، خروجی، خطاها، رفتار Sync/Async و آثار تراکنشی را حفظ کن. منطق لازم را مستقل بنویس. تغییر فایل اصلی Enterprise فقط در حد import و اتصال ضروری توابع مستقل در فراخوانندهٔ موجود مجاز است. در `RowLevelPermissionPredicateService.upsertRowLevelPermissionPredicates` فقط دو فراخوانی محاسباتی `computePredicateGroupOperations` و `computePredicateOperations` را به پیاده‌سازی‌های مستقل هم‌نام وصل کن. ترتیب محاسبهٔ گروه‌ها و سپس شروط، انتقال نقشهٔ گروه‌های به‌روزشده به تابع دوم، `hasRowLevelPermissionFeatureOrThrow`، کنترل‌های License و Entitlement، اعتبارسنجی مالکیت، `runUpsertMigration`، بازخوانی Cache و سایر منطق سرویس را حفظ کن. کد Enterprise را کپی نکن و نمادهای اصلی را به old_ تغییر نام نده.
- کنترل‌های License، Billing، Entitlement، مجوزهای بومی و اعتبارسنجی‌های عمومی با همان ترتیب و اثر باقی بمانند. هیچ کنترل یا مسیر رد را حذف، شبیه‌سازی یا دور نزن.
- توابع سالم، رابط کاربری، Role و Object، GraphQL، ساختار دیتابیس، Core، ORM، Cache، Migration Runner و Lifecycle را حفظ کن. موتور دوم، مسیر ذخیره‌سازی موازی، UI جدید، wrapper بی‌مصرف یا بازطراحی ممنوع است.

### پنج اصل الزامی از لحظهٔ پیاده‌سازی هر تابع

1. **الگوریتم مناسب** برای یافتن نقش، فیلد، گروه و فرزندان، ابتدا از نقشه‌های آماده استفاده کن. اگر پیمایش تکراری وجود دارد، یک بار داده‌ها را بر اساس شناسه گروه‌بندی کن. ترتیب معنادار، منطق AND/OR و نتیجهٔ مجوز حفظ شود.
2. **حذف پردازش و Query تکراری** در دامنهٔ یک درخواست، فیلتر مشترک را برای هر زمینهٔ امنیتی یکسان فقط یک‌بار بساز و برای رکوردهای همان دسته استفاده کن. هنگام تغییر Workspace، هویت، نقش، عملیات یا Object نتیجهٔ قبلی را به کار نبر. SQL وابسته به alias و پارامترها را جداگانه تولید کن. داخل حلقهٔ رکوردها Query یا درخواست شبکه اضافه نکن.
3. **استفادهٔ مجدد از Twenty** قبل از نوشتن helper، ابزارهای عمومی سالم پروژه برای Metadata، تطبیق، پارامترها و SQL را با قرارداد موردنیاز تطبیق بده. اگر سازگارند همان‌ها را فراخوانی کن و منطقشان را تکرار نکن.
4. **حافظه** از کپی کامل Metadata، ساخت آرایه‌های واسط تکراری و تخصیص مجدد ساختارهای ثابت داخل حلقه خودداری کن. دادهٔ مشترک را تغییر نده و Cache سراسری جدید نساز.
5. **SQL و Index** شرط پارامتری را پیش از صفحه‌بندی در SQL اعمال کن. مقایسهٔ مستقیم ستون با مقدار هم‌نوع را در اولویت قرار بده. از cast یا تابع غیرضروری روی ستون ایندکس‌شده و JOIN تکراری بپرهیز. برای SELECT پرتکرار، Indexهای موجود و طرح اجرا را با EXPLAIN در دیتابیس ایزوله بررسی کن. استفاده از Index را بر جدول کوچک تحمیل نکن. بدون تغییر Schema یا ساخت Index.


## ترتیب اجرا

هر گام را با آزمون متمرکز همان تغییر ببند و بدون توقف برای تأیید مجدد به گام بعدی برو. وابستگی واقعی فقط همان گام را باز نگه می‌دارد. از افزودن تابع جایگزین جدید خارج از هشت قرارداد فعلی خودداری کن.

### ۱. آزمون مشخص‌کنندهٔ مسیر اجرا

- [ ] در [suite فعلی](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/test/integration/twenty-orm/company-record-access.integration-spec.ts#L988-L1005) با همان fixture و mutation موجود برای هر دو Object، قاعدهٔ ذخیره‌شده با شرط عضو جاری، یک رکورد مجاز و یک رکورد نامجاز بساز. قبل از راه‌اندازی harness متغیر `RECORD_ACCESS_TEST_MAPPING` را از محیط مؤثر برنامه و Jest حذف کن. در finally وضعیت قبلی را برگردان. کنترل‌های License، Entitlement و مجوز مدیر باید از مسیر واقعی عبور کنند.
- [ ] انتظار خطوط ۱۲۷۳ تا ۱۲۷۶ را برای مسیر هدف اصلاح کن. پیش از اصلاح محصول، شکست انتخاب تابع مستقل را جدا از شکست setup یا خطای داده ثبت کن. از [traceRepository](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/test/integration/twenty-orm/company-record-access.integration-spec.ts#L89-L100) فقط برای تشخیص استفاده کن. برای پذیرش، درخواست واقعی GraphQL و Repository تحویلی برنامه را بدون ساخت Repository جایگزین اجرا کن. شمارنده‌ها را در همان محیط بارگذاری ماژول برنامه و پیش از گرفتن ارجاع توابع نصب کن. رفتار و خروجی توابع را تغییر نده.
- **پذیرش** قبل از اصلاح، fixture و ذخیره معتبرند و آزمون دقیقاً در تشخیص مسیر قدیمی شکست می‌خورد. اگر Worktree جلوتر است، شاهد اجرای مستقل را ثبت کن و کد را عقب نبر.

### ۲. اتصال خواندن و SQL

- [ ] در [WorkspaceRepository.resolveRowAccessPolicySubject](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts#L2084-L2111) برای callback موجودِ حل فیلتر، مستقیماً `resolveRowLevelPermissionRecordFilter` از `utils/independent-record-access/` را با همان context فراخوانی کن. شرط انتخاب بر اساس `metadataAccess.kind` و فراخوانی دوم `resolveMetadataRecordAccess` برای انتخاب resolver را بردار. سازندهٔ فیلتر و حل مقدار عضو از قبل در زنجیرهٔ مستقل هستند.
- [ ] در [buildRowAccessPolicy و buildRolePredicate](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/utils/build-row-access-policy.util.ts#L33-L98) انتخاب renderer را از نگاشت جدا کن. اتصال renderer را به همان subject مربوط به WorkspaceRepository محدود کن. اگر میزبان مشترک است، تابع رندر مستقل را از طریق وابستگی داخلی اختیاری همان subject عبور بده و برای subjectهای دیگر رفتار قبلی را حفظ کن. امضای عمومی، کنترل Object، record sharing، وراثت، alias و پارامترهای مستقل هر JOIN را حفظ کن. خطای رندر نباید به حذف شرط یا اجرای مجدد با رندرر دیگر منجر شود.
- **پذیرش** بدون نگاشت، چهار تابع resolve، build، حل مقدار عضو و render در سناریوی متناسب فراخوانی شوند. همتایان قبلی در همان مسیر صفر بار اجرا شوند. شناسه‌ها، count، صفحه‌بندی، search و JOIN دقیقاً با مجموعهٔ مورد انتظار تطبیق کنند. نبود قاعده مجوز بومی را حفظ کند و شرط ناممکن هیچ ردیفی ندهد.

### ۳. اتصال نوشتن و اتمی بودن

- [ ] در [validateRLSPredicatesForWrittenRecords](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts#L1843-L1864) انتخاب validator و شکل داده را از وضعیت نگاشت جدا کن. در مسیر مشمول RLS از `validateRLSPredicatesForRecords` مستقل و ارزیاب مستقل آن استفاده کن. تصویر نهایی ستون‌ها را با حفظ NULL، فیلد ارسال‌نشده، کلید خارجی و مقدار پیش‌فرض واقعی بساز. مجوزهای بومی، ترتیب کنترل و خطای `RLS_VALIDATION_FAILED` را حفظ کن.
- [ ] مسیرهای [درج](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts#L965-L988)، [runBatchUpdate](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts#L1033-L1059)، [حلقهٔ تغییرات](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts#L1136-L1188) و [ویرایش عمومی](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts#L1600-L1630) را با هم پوشش بده. در batch، حفاظت تراکنشی فعلی به off نبودن نگاشت گره خورده است. برای دستهٔ دارای قاعدهٔ ذخیره‌شده از تراکنش موجود استفاده کن یا در نبود آن با همان `runAtomically` دسته را یک بار اجرا کن. تراکنش تو‌در‌تو نساز. قبل از اولین write، تصویر نهایی همهٔ ردیف‌های مشمول را اعتبارسنجی کن. خطای پس از شروع نوشتن باید کل دسته را برگرداند.
- **پذیرش** در اجرای بدون نگاشت، برای هر دو Object یک تغییر مجاز، انتقال مالکیت نامجاز و batch با عضو دوم نامجاز را اجرا کن. دو تابع مستقل نوشتن فراخوانی شوند و همتایان اصلی در همان مسیر صفر بار. با اتصال مستقل PostgreSQL، قبل و بعد از رد و خطای میانی، مقدار و شمار ردیف‌های همان fixture برابر باشند. مسیرهای insert، save، upsert، update، delete و restore را با معیارهای پایین تطبیق بده.

### ۴. حذف کار تکراری و وابستگی آزمایشی

- [ ] پس از سبز شدن مراحل ۲ و ۳، سناریوهای آزمایشی را به قواعد واقعی معادل منتقل کن. برای ALL، OWN و NONE انتظار نتیجه را حفظ کن. هیچ قاعدهٔ پیش‌فرض جدیدی وارد محصول نکن. تنها پس از اثبات برابری، وابستگی نمونهٔ آزمایشی را از مسیر محصول در Repository، policy و گزینه‌های داخلی DataSource جدا کن. تست‌های اختصاصی موتور آزمایشی را در محدودهٔ تست نگه دار. هیچ شرط حفاظتی را صرفاً با حذف mapping حذف نکن.
- [ ] در [validateRLSPredicatesForRecords](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/utils/independent-record-access/validate-rls-predicates-for-records.util.ts#L33-L49) و [isRecordMatchingRLSRowLevelPermissionPredicate](https://github.com/mrnikiemami-code/crm-platform/blob/7fb3f3b98e386aaf0d09e8fb161c1d46dc4eb569/packages/twenty-server/src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util.ts#L294-L316) نقشهٔ فیلدها را برای یک دستهٔ هم‌زمینه یک بار آماده کن. از helper داخلی مشترک برای ارزیابی آماده‌شده استفاده کن و امضای عمومی را ثابت نگه دار. در runBatchUpdate حل فیلتر یکسان را از حلقه بیرون ببر. نتیجه را میان درخواست‌ها یا زمینه‌های متفاوت نگه ندار.
- **پذیرش** برای دستهٔ ۱ و ۱۰۰ رکورد با یک زمینه و یک قاعده، در مرحلهٔ اعتبارسنجی یک بار ساخت فیلتر و یک بار آماده‌سازی نقشهٔ فیلدها ثبت شود. هیچ Query مجوزی به ازای هر ردیف اضافه نشود. جست‌وجوی `RECORD_ACCESS_TEST_MAPPING` در مسیر محصول وابستگی اجرایی نشان ندهد. در آزمون، وجود یا نبود مقدار آزمایشی نتیجهٔ قاعدهٔ ذخیره‌شده را تغییر ندهد.

### ۵. پذیرش ذخیره و جداسازی

- [ ] از شواهد معتبر موجود برای بخش‌های بدون تغییر استفاده کن. کنترل رد License را مستقل از رد Entitlement نگه دار. برای مورد دوم در تست متمرکز سرویس، با License معتبر و پاسخ منفی Billing برای RLS، رد قبل از محاسبه و migration را اثبات کن. اگر Billing واقعی harness غیرفعال است، نتیجهٔ شبیه‌سازی سرویس را جدا از Integration واقعی ثبت کن. هیچ تنظیم محصول یا اعتبارنامه‌ای را تغییر نده.
- [ ] در harness موجود، قاعده را از GraphQL ذخیره کن. برنامهٔ تست را بدون پاک‌سازی fixture متوقف کن، فرایند برنامه را با همان مقصد و بدون mapping دوباره بالا بیاور، قاعده را بازخوانی و اولین خواندن و نوشتن را کنترل کن. اجرای جداگانهٔ Client دیتابیس این معیار را پوشش نمی‌دهد. پس از ویرایش و حذف قاعده، نتیجهٔ درخواست بعدی را نیز کنترل کن.
- [ ] در دو Workspace واقعی ایزوله و با دو هویت مجاز، برای Object مشابه قواعد متفاوت ذخیره کن. بعد از تغییر در A، قواعد و نتایج B باید ثابت بمانند. ارجاع متقاطع رد شود. fixture بومی موجود را به کار ببر. نبود Workspace دوم را به‌عنوان مورد باز گزارش کن و به DEV متصل نشو.
- **پذیرش** شواهد ذخیرهٔ مجاز از GraphQL اجرای هر دو تابع محاسباتی مستقل را نشان دهند. با مراحل ۲ و ۳، در مجموع هر هشت تابع از مسیر واقعی مربوط به خود اثبات شوند. رد مستقل مدیر، License و Entitlement هیچ تغییری در قواعد و گروه‌ها باقی نگذارد. نتیجهٔ اجرا، موارد شبیه‌سازی‌شده و موارد اثبات‌نشده را تفکیک کن.

### ۶. سنجش و تحویل

- [ ] آزمون موجود `company-record-access.integration-spec.ts` از خط ۱۷۰۸ را تطبیق بده. انتخاب مسیر با mode('ALL') و حذف متغیر محیطی پس از اصلاح دیگر مقایسهٔ معتبر نیست. پیش از تغییر اتصال، مبنای بومی بدون نگاشت را روی همان Worktree و harness ثبت کن یا از نمونه‌های هم‌شرایط معتبر قبلی استفاده کن. پس از تغییر، همان درخواست بدون نگاشت را اجرا کن. در هیچ نسخه‌ای برای Benchmark انتخابگر جدید به محصول اضافه نکن.
- [ ] برای هر اندازه، همان داده، قاعده، ترتیب نتایج، ۴ موج گرم‌سازی و ۴۸ موج ۸تایی اندازه‌گیری را به کار ببر. زمان و شمارندهٔ SQL را از آغاز تا پایان درخواست ثبت کن. زمان resolver و تعداد دستورهای executor را جدا نگه دار. نتیجهٔ ORM را به HTTP تعمیم نده. اگر نمونه‌های قبلی فقط executor را پوشش می‌دهند، برای کل درخواست مقایسهٔ هم‌دامنه تهیه کن. نتایج خطادار را پنهان نکن.
- **پذیرش** در هر اندازه ۳۸۴ پاسخ صحیح، صفر خطا، شمار ثابت Query نسبت به تعداد رکورد و p95 حداکثر ۱٫۱۰ برابر مبنای هم‌شرایط. به دلیل نوسان قبلی، فقط اندازهٔ ۱۰۰ را یک نوبت مستقل دیگر با همان شرایط مقایسه کن و هر دو نتیجه را نگه دار. عبور از سقف را با میانگین‌گیری مخفی نکن. در صورت نبود مبنای معتبر، ادعای بهبود نکن.

## معیارهای مشترک Issue #6

۱. تابع و فراخواننده را بخوان، قرارداد را مشخص کن، فقط منطق لازم را با پنج اصل بالا جایگزین کن، تست مرتبط را اجرا کن و به تابع بعدی برو. برای هر تابع PLAN، گزارش معماری یا Benchmark جداگانه نساز.

۲. در پایان هر بخش، از فراخوانندهٔ واقعی با spy بدون تغییر خروجی، اجرای جایگزین و صفر بودن فراخوانی منطق تجاری جایگزین‌شده را ثابت کن. کنترل‌های محفوظ باید همچنان اجرا شوند. Typecheck برای قراردادهای ساده، Unit Test برای تبدیل داده و Integration واقعی برای نوشتن و ذخیره لازم است.

۳. معیار پذیرش ذخیره، ایجاد، ویرایش، بازخوانی و حذف قاعده از مسیر فعلی Role/Object، ماندگاری پس از شروع مجدد فرایند تست و اعمال تغییر در درخواست بعدی است. رد مجوز مدیر، رد هر یک از دو کنترل قابلیت، دامنهٔ Workspace و Role و Object، حفظ قواعد سایر Objectها، هم‌زمانی و rollback بدون اثر جزئی را با PostgreSQL ایزوله بسنج.

۴. برای بخش‌های متأثر، رفتار شیء استاندارد و سفارشی را از تنظیم قاعده تا خواندن و نوشتن واقعی کنترل کن. Company و eventLead نمونهٔ آزمون‌اند. هیچ نام، نقش یا شناسه‌ای را در محصول ثابت نکن. حالت خاموش و نبود قاعده رفتار بومی را حفظ کنند. ALL مجوز بومی را افزایش ندهد. OWN، NONE، شروط ثابت و عضو جاری، AND/OR، تقاطع نقش‌ها، قاعدهٔ خراب و عضو غایب را پوشش بده. برابری عملگرهای SQL و ارزیابی تصویر نهایی، از جمله وضعیت جست‌وجوی برداری، باید روشن باشد. فیلتر شناسه، search، count، صفحه‌بندی، JOIN، insert، save، upsert، update، انتقال مالکیت، حذف و restore را حفظ کن. رد عملیات گروهی را با اتصال مستقل کنترل کن. مسیرهای API Key، Application، Agent، اشتراک و رخدادها نباید دسترسی بیشتری بگیرند.

۵. فقط مسیرهای پرتکرار متأثر را تجمیعی بسنج. قبل و بعد را با داده، نقش و شکل درخواست یکسان بسنج. p50 و p95، خطا و تعداد SQL را برای ۱، ۱۰ و ۱۰۰ رکورد و خواندن هم‌زمان ۸ درخواست مقایسه کن. مبنای #5 برای ۱ و ۱۰ رکورد یک Query داده بوده است. هزینهٔ دریافت سیاست را جدا نشان بده. تعداد Query نباید با تعداد رکورد رشد کند. هدف خواندن گرم حداکثر ۱۰٪ افزایش p95 نسبت به مبنای هم‌شرایط است. بهبود را فقط با عدد واقعی اعلام کن.

## حفاظت از محیط و تحویل

- Worktree، فایل‌های محلی و Stageهای قبلی را حفظ کن. بدون reset، clean، stash، Restore، DDL، Migration عملیاتی، زیرساخت یا وابستگی جدید، Full Build و Push. به DEV، Quotation و #3 دست نزن. قابلیت را سراسری فعال نکن.
- پیش از نوشتن، مقصد واقعی هر دو اتصال برنامه و rawDataSource، حساب محدود و Redis ایزوله را تأیید کن. فقط `crm_company_access_test` و harness موجود پورت ۴۰۰۰ با launcher موفق قبلی مجازند. اصلاح Realm در Fixture را حفظ کن. اسرار را ثبت نکن و در صورت تغییر موقت، `.env.test` را در finally بایت‌به‌بایت بازگردان.
- پس از موفقیت هر بخش، lint و typecheck متمرکز و `git diff --check` را اجرا و فقط تغییرات مرتبط را محلی commit کن. در پایان SHA، نتیجهٔ آزمون‌ها، اعداد واقعی و موارد باز را کوتاه گزارش کن. پذیرش نهایی مستلزم اثبات مسیر واقعی استاندارد و سفارشی است.

## گزارش نهایی

یک گزارش کوتاه شامل SHAهای محلی، وضعیت شش گام، تعداد فراخوانی هشت تابع در سناریوهای مربوط، نتایج آزمون و جدول قبل و بعد بده. خطاهای typecheck و استثناهای پیکربندی را صریح ذکر کن. فقط با اثبات مسیر واقعی بدون نگاشت و تمام معیارها، آمادگی بررسی معمار را اعلام کن. این برنامه مجوز استقرار، فعال‌سازی در DEV یا بستن Issue نیست.
