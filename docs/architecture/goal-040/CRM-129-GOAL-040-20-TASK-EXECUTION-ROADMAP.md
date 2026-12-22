# CRM-129 / Goal 040 — نقشه راه اجرایی ۲۰ تسک تکمیل اتصال آسان

- تاریخ تصویب برنامه توسط مالک: 2026-12-06
- شاخه واحد اجرا: `feat/crm129-g040-fast-dev`
- خط مبنای ممیزی: `48c74dbefbd3ed9005261b16dfcfc5b89d8d9328`
- وضعیت اولیه: **PLANNED — 0/20 accepted; 0/7 owner reviews; G1/G2 NOT_AUTHORIZED**
- مالک تصمیم معماری: Architect؛ اجرا و اثبات اجرایی: Cursor؛ پذیرش نقاط بازبینی: مالک محصول.
- این سند ترتیب اجرایی Goal 040 را تثبیت می‌کند؛ Goal جدید، بازطراحی کامل یا حذف الزامات قبلی نیست. الزام‌های مالی، امنیت، دامنه و شواهد در اسناد مرجع زیر همچنان معتبرند. در تعارض قیمت‌گذاری، تصمیم صریح مالک در U02/U04 مورخ 2026-11-28 درباره قیمت پایه مستقل و عدم انتخاب خودکار فهرست حاکم است.

## ۱. دامنه نهایی و خط مبنا

هدف: چرخه کامل و کنترل‌شده کالا، قیمت، مشتری، پیش‌فاکتور و گزارش‌های مرتبط بین CRM و آسان (LinqToAsan)، با ثبت واقعی پیش‌فاکتور در **شرکت آزمایشی مجاز** و تطبیق مستقل مالی. فروش/خرید/برگشت/دریافت/پرداخت/بانک، انبارداری مستقل CRM، تغییر وضعیت فاکتور فروش و فعال‌سازی چندارزی عملیات مالی خارج از دامنه فعلی‌اند. راه‌اندازی شرکت عملیاتی پس از تسک ۲۰ تصمیم و مجوز جداگانه مالک است، نه یک PASS ضمنی. تکمیل ۱۸ تسک داخلی مستقل از در دسترس بودن وب‌سرویس واقعی است؛ ۱۹ و ۲۰ وابسته به تأمین مجوز، مقصد، داده و شواهد خارجی هستند. قابلیت نامستند یا پشتیبانی‌نشده فقط با محدودیت شفاف و تصمیم صریح مالک/مسئول مالی پذیرفته می‌شود، نه با نتیجه ساختگی.

### مستندات و شواهد الزام‌آور (همگی نسبت به خط مبنا)

- [برنامه اصلی Goal 040](CRM-129-GOAL-040-ASAN-INTEGRATION-PLAN.md) — F01–F07، U01–U05، P01–P15 و G1/G2.
- [قرارداد اصلاحات مالک UAT 092](USER-UAT-092-CORRECTIONS.md) — قیمت پایه، فهرست قیمت، واحد، صادرکننده، فروشنده و تاریخ.
- [گزارش Phase 1](PHASE1-CLOSURE-HANDOFF.md) — موارد FAIL/NOT_RUN و BLOCKED_EXTERNAL.
- [قرارداد دامنه و API آسان](../goal-038/ASAN-DOMAIN-AND-WIRE-CONTRACT.md) — 47 مسیر و 17 مدل طبق PDF 32 صفحه‌ای؛ مستند بودن مسیر معادل فعال یا تأییدشده بودن نیست.
- [ممیزی آسان 087](../goal-038/CRM-129-ASAN-REAL-CONNECTION-AUDIT-087.md)، [گزارش 090](../goal-038/CRM-129-GOAL-038-G0-REPAIR-090.md)، [بازبینی 091](../goal-038/CRM-129-GOAL-038-G0-REVIEW-091.md) — A01–A20، امنیت، تأیید و استقرار.
- [سند بازیابی معمار](../CRM-ARCHITECT-RECOVERY.md)، [لاگ کالا 24/24](verification-fast-dev/closure-items.log)، [لاگ مشتری 29/29](verification-fast-dev/closure-customers.log).

### وضعیت تأییدشده و باز

| موضوع | شواهد موجود / نتیجه خط مبنا |
|---|---|
| انتقال Mock کالا و مشتری | 24/24 و 29/29 در 2026-11-29 با readback PostgreSQL؛ محدوده پذیرفته‌شده را تکرار نکن مگر وابستگی تغییر کند |
| پیش‌نیازهای مالی | 81/81 در هر یک از Edge/Chrome روی نسخه نصب‌شده قبلی؛ اثبات تاریخی، نه تأیید کل HEAD |
| فرم و نمایش قیمت/واحد/نوع کالا و منوها | تست‌های متمرکز :3001 ثبت شده؛ فارسی‌سازی reverse روی 48c74dbefbd؛ اختلاف نسخه Frontend :3002 با Vite :3001 شناخته‌شده |
| ذخیره فرم پیش‌فاکتور | گزارش 2026-12-03: PERMISSION_MISSING؛ علت نسخه قدیمی server/worker گزارش شده اما رفع واقعی اثبات نشده |
| صدور قطعی | مثبت HTTP قبلی UNIT_MAPPING_REQUIRED (fixture قدیمی)، اصلاح fixture و اثبات مسیر کامل باز؛ دو تغییر metadata در b2d7f71b0f روی snapshotJson/issuedAt نیازمند بررسی و رفع بدون آسیب به داده |
| قیمت پایه و فهرست | CatalogItem فاقد قیمت پایه مستقل؛ PriceList فاقد کد؛ catalog-picker.service.ts با null به پیش‌فرض مراجعه و قبل از انتخاب عضویت صفحه‌بندی می‌کند؛ نقص سورس قطعی |
| امنیت و ارسال آسان | buildAdapter در accounting-connection.service.ts دارای readOnly:true؛ واقعی OFF؛ G0 جزئی، G1/G2 غیرمجاز |
| شواهد باز | P04 بالای 100، P05 ORM واقعی، P06 رقابت claim/retire، P12 PDF تاریخی/فونت، P13 گردش کامل، چرخش اعتبارنامه Dev، هویت واقعی مقصد |
| تغییرات جانبی | نگاشت قیمت‌های چندسطحی، فروشنده/صادرکننده، انبار و مشاهده کالا، گزارش محدود مالی و مغایرت‌گیری نیازمند تکمیل یا اثبات؛ UI قبلی پذیرفته‌شده حفظ شود |

## ۲. قواعد ثابت اجرا و پذیرش

1. فقط شاخه موجود؛ قبل از هر تسک fetch و بررسی HEAD و working tree، fast-forward بدون force/reset؛ تغییرات محلی دیگران محفوظ. هیچ branch/worktree/port/database جدید ایجاد نشود. استفاده از Dev موجود، Vite :3001 و API :3002؛ Intranet :6080 و داده تولید دست‌نخورده.
2. هر تسک یک محدوده قطعی، یک شناسه T01–T20، commit مستقل (چند commit فنی در صورت ضرورت، یک tip مشخص)، push و به‌روزرسانی همین ledger و recovery. تصمیم معماری قبل از اجرای تغییر؛ Cursor مجاز به تغییر قرارداد مالی/امنیتی، scope یا پذیرش خودسرانه نیست.
3. ترتیب تسک‌ها سریالی است. پایان هر تسک باید build/typecheck متناسب، تست متمرکز و مسیر قابل مشاهده یا سناریوی قابل اجرا توسط مالک داشته باشد؛ گزارش SOURCE_ONLY یا screenshot کافی نیست. در R01–R07 توقف الزامی است؛ عبور فقط پس از ثبت پذیرش صریح مالک و قبول معماری. مالک می‌تواند هر تسک را مستقل ببیند؛ توقف رسمی پس از سه تسک و پس از دو تسک نهایی. شکست یک تسک را به بسته بعدی منتقل نکن مگر تصمیم صریح مالک و عدم تأثیر بر ایمنی/وابستگی. اصلاح همان تسک است، نه Goal یا تسک بیست‌ویکم.
4. Fast loop: Vite HMR + SDK محلی، apply --no-delete فقط برای تغییر metadata، plan بررسی شود؛ هیچ --force، reset، حذف یا ساخت محیط جدید. برای تغییر بک‌اند/worker لازم، از مسیر توسعه موجود یا یک refresh هماهنگ Dev با مجوز لازم و ثبت علت استفاده کن؛ T01 اگر لازم باشد نمی‌تواند تا T18 صبر کند. T18 یک build هماهنگ نهایی Server/Worker/Frontend/App از SHA ثابت است. تکرار بیلد کلی یا تست‌های پذیرفته‌شده ممنوع مگر وابستگی تغییر کند یا شواهد متناقض باشند. نسخه واقعی server/worker/host/app و checksum را مستقل ثبت کن.
5. حفظ معماری native Twenty/SDK، CQRS/authority و قراردادهای مشترک موجود طبق ساختار پروژه؛ عدم ساخت فرم/آداپتر/منبع قیمت/منبع واحد موازی. UI فارسی/RTL، ترجمه از مسیر استاندارد، حفظ شناسه فنی/UUID/enum/روابط و مجوزها؛ تغییر schema فقط برای نیاز مصوب همین تسک، با migration غیرتخریبی و readback. دقت مالی exact decimal شش رقم در ذخیره، نمایش متناسب با ارز؛ سند مالی فعلی طبق سیاست IRR، ریال/تومان صریح؛ تاریخ UI جلالی و wire/storage ISO/Gregorian؛ هیچ پیش‌فرض حدسی برای واحد/کد/قیمت/شناسه مقصد.
6. مجوز واقعی actor، جداسازی workspace/connection، کنترل دسترسی server-side، عدم دورزدن validation. مسیرهای G1/G2، outbound و document-export واقعی تا gate مربوطه بسته باقی بمانند؛ mock/fixture جدا و بدون تماس خارجی. طراحی transport نوشتن در T16 فقط با fixture ایزوله و OFF؛ فعال‌سازی تنها T20 با مجوز مستقل. نه کلید و توکن و session و اطلاعات مشتری واقعی در Git، نه log حاوی secret.
7. تست معتبر: عمل واقعی UI یا HTTP مربوطه، assertion روی رکورد/فیلد دقیق و نتیجه persisted پس از reload؛ برای خطا، عدم تغییر و حفظ تاریخچه؛ تست role محدود واقعی، بدون fallback بر متن کل صفحه یا GraphQL مستقیم به جای ذخیره UI. برای mock فقط fixture تحت مالکیت با ID مشخص؛ cleanup فقط همان ID و طبق سیاست؛ عدم حذف داده اپراتور. گزارش screenshots اختیاری و مکمل نه جایگزین شواهد؛ log/JSON پاک‌سازی‌شده و دستورات، exit code، SHA و محدودیت تست.
8. در پایان هر تسک status جداگانه ثبت شود: NOT_STARTED / IN_PROGRESS / SOURCE_COMMITTED / TECH_VERIFIED / OWNER_ACCEPTED / BLOCKED / FAIL / NOT_RUN_EXTERNAL. درصد فقط بر پایه تسک پذیرفته‌شده؛ ادعای PASS تجمعی با gate باز ممنوع. وضعیت تاریخی و شواهد قبلی حذف نشود. برای R01–R07 ثبت owner acceptance یا rejection، SHA و زمان الزامی است. قبل از پذیرش هر بسته، تمام تسک‌های آن TECH_VERIFIED و موارد وابسته gate همان بسته بسته باشند. موارد external به عنوان NOT_RUN_EXTERNAL باقی می‌مانند و هیچ مجوز خودکار ایجاد نمی‌کنند.

## ۳. تسک‌های اجرایی (ترتیب ثابت)

### بسته ۱ — تثبیت پیش‌فاکتور و سلامت مالی

#### T01 — ذخیره واقعی پیش‌فاکتور و همگامی runtime
- وابستگی: خط مبنا. مسیر: فرم native موجود → save-draft → اصل actor → QuotationPermissionService → persistence.
- کار: تشخیص دقیق PERMISSION_MISSING و هویت نسخه server/worker؛ رفع علت، نه دورزدن مجوز؛ همگام‌سازی حداقلی runtime موجود. حفظ واحد مرجع معتبر، نوع کالا، فرم، تاریخ جلالی/ISO و دقت مبلغ.
- پذیرش فنی: ایجاد و ویرایش واقعی از UI با Person و Company و کالا/واحد فعال؛ دریافت پاسخ موفق business و readback همان draft و خطوط/تاریخ/مبالغ؛ role فاقد مجوز رد شود و write نداشته باشد؛ مستقل از GraphQL fixture.
- تست مالک: از شخص یا شرکت پیش‌فاکتور ایجاد، دو تاریخ و کالا انتخاب، ذخیره، reload و ویرایش کند. UI واقعی روی :3001؛ بدون اتصال آسان.
- خروجی: ثبت علت، SHA و نسخه runtime، شواهد UI/HTTP/DB، rollback plan. P01 پیش‌نیاز.

#### T02 — قرارداد صدور و نسخه قطعی سند
- وابستگی: T01. کار: بررسی snapshotJson={} و issuedAt nullable در b2d7f71b0f؛ حفظ رکوردهای تاریخی و hash؛ رفع ناسازگاری metadata با روش معتبر SDK/authority و migration غیرتخریبی در صورت ضرورت؛ اگر محدودیت SDK مانع NOT NULL است، هر مسیر ایجاد/تغییر نسخه را fail-closed و invariant معادل را اثبات کن و تأیید معمار بگیر. اصلاح fixture مثبت با unitRecordId معتبر، نه حذف الزام واحد.
- پذیرش: صدور واقعی از Nest، نسخه canonical دارای timestamp و snapshot کامل، hash/version/هویت مشتری و کالا و کد واحد؛ خطای داده ناقص/دستکاری/نسخه مبهم؛ codec صحیح micros/decimal، عدم بازنویسی seal قدیمی. generic mutation نباید نسخه ناقص ایجاد کند.
- تست مالک: صدور سند، مشاهده شماره/زمان/تاریخچه؛ تغییر نام کالا یا مشتری در رکورد آزمایشی نباید نسخه صادرشده را عوض کند.
- شواهد: P01/P03، HTTP مثبت و منفی، DB و hash مستقل.

#### T03 — مبالغ قطعی و PDF تاریخی
- وابستگی: T02. کار: محاسبه canonical تخفیف ردیف/سند، مالیات/عوارض مستقل، گردکردن، حفظ دقیق هویت و مقادیر snapshot در PDF و نمایش مشتری؛ اصلاح packaging فونت در صورت نقص واقعی.
- پذیرش: بردار مستقل 53273 IRR و سناریو بدون تخفیف/ترکیبی، صفر/ناشناخته، scale و مبالغ غیرقابل نمایش؛ اختلاف واحد پول یا policy نامعتبر رد شود؛ PDF واقعی تولید شده در محیط نصب‌شده، فونت فارسی تعبیه‌شده و متن/مبلغ/هویت از seal، نه live data؛ شواهد تاریخی باقی بماند.
- تست مالک: پیش‌فاکتور با تخفیف، مالیات، عوارض و گردکردن را با PDF و نسخه قطعی مقایسه کند.
- شواهد: P01/P02/P03/P12 (بخش مستقل از آسان).

**R01 / STOP_FOR_OWNER_REVIEW — پایان T03:** ایجاد → ذخیره → ویرایش → صدور → PDF → مشاهده تاریخچه. عدم تطبیق مبلغ، صدور ناقص یا ذخیره ناموفق مانع بسته بعدی است.

### بسته ۲ — موتور قیمت‌گذاری

#### T04 — قیمت پایه مستقل کالا و خدمت
- وابستگی: R01. کار: انتخاب یک authority قطعی برای قیمت پایه مستقل و ارز (بر روی CatalogItem یا مدل متمایز BASE فقط با تأیید معمار، بدون نسخه موازی). Native create/edit/grid، نمایش IRR بدون اعشار و سایر ارزها با دقت ارز، حفظ exact storage. عدم backfill حدسی؛ missing با zero متمایز.
- پذیرش: ثبت/ویرایش/بازیابی قیمت پایه کالا و خدمت در دو حالت صفر و مقدار معتبر؛ مقدار منفی/نامعتبر و currency غیرمجاز رد؛ داده و قیمت فهرست موجود تغییر نکند؛ permissions.
- تست مالک: قیمت پایه دو رکورد کالا/خدمت را تعیین و پس از reload بررسی کند.

#### T05 — مدیریت فهرست قیمت
- وابستگی: T04. کار: reuse PriceList/Price، کد متنی یکتای workspace، نام، ارز، lifecycle/validity؛ انتخاب و حذف عضویت با جستجو و صفحه‌بندی server-side؛ جلوگیری از قیمت هم‌پوشان مبهم و حفظ داده تاریخی؛ مدیریت native استاندارد. برای کدهای قدیمی migration/تکمیل صریح غیرتخریبی، عدم نگاشت فرضی به آسان.
- پذیرش: کد تکراری رد؛ یک کالا در صفر یا چند فهرست با قیمت مستقل؛ جستجو/حذف عضویت بدون حذف کالای مرجع و بدون تأثیر بر سند صادرشده؛ ارز معتبر/نامعتبر و مجوزها بررسی.
- تست مالک: ساخت فهرست عمده و نمایندگان و تعیین دو قیمت متفاوت برای یک کالا.

#### T06 — انتخاب قیمت در پیش‌فاکتور
- وابستگی: T04/T05. کار: پیش‌فرض «بدون فهرست قیمت»، همه کالاهای فعال و واجد شرایط با قیمت پایه؛ در فهرست انتخابی فقط اعضای دارای قیمت معتبر همان فهرست با فیلتر **قبل از صفحه‌بندی**؛ بدون fallback. تغییر فهرست با خطوط موجود نیازمند پیش‌نمایش، تصمیم صریح و حفظ خطوط؛ server قیمت/ارز/تاریخ/عضویت و provenance را اعتبارسنجی و seal کند، override مجاز جداگانه.
- پذیرش: چند صفحه با اعضای غیرمتوالی، قیمت missing/zero، قیمت منقضی، فهرست اشتباه و currency mismatch، دستکاری client priceId؛ تغییر لیست بدون repricing خاموش؛ حفظ پیش‌فاکتور قدیمی.
- تست مالک: همان کالا با قیمت پایه ۱٬۰۰۰٬۰۰۰، عمده ۸۰۰٬۰۰۰ و نمایندگان ۷۰۰٬۰۰۰؛ در سه سند؛ تغییر لیست بعد از انتخاب و تأیید تغییرات.
- شواهد: U02/U04/P11.

**R02 / STOP_FOR_OWNER_REVIEW — پایان T06:** سه حالت قیمت، ایجاد فهرست، عضویت، جستجو، تغییر لیست و بررسی مبلغ؛ نبود قیمت باید واضح باشد.

### بسته ۳ — کالا و قیمت حسابداری

#### T07 — نگاشت سطوح قیمت آسان
- وابستگی: R02. کار: نگاشت صریح connection/dataset/version-specific بین SellPrice، SalesPrice/SalesPrice10 و مقصد قیمت پایه یا PriceList؛ حفظ zero/missing، تاریخ و ارز، بدون فرض معنای سطح؛ قیمت‌های نگاشت‌نشده در وضعیت review-required. ایجاد/ویرایش UI mapping و preview؛ استفاده از fixture طبق wire guide.
- پذیرش: نگاشت پایدار، دو اتصال ایزوله، چند سطح و تکراری/نامعلوم، پیش‌نمایش بدون write، no implicit defaults؛ حفظ قیمت‌های قبلی و عدم overwrite منبع CRM بدون مجوز.
- تست مالک: دو سطح نمونه آسان را به فهرست‌های مختلف وصل و پیش‌نمایش را بررسی کند. معنای واقعی سطح در T19 تعیین می‌شود.

#### T08 — نسخه‌بندی فهرست قیمت + مشاهده اطلاعات کالا/انبار
- وابستگی: T07، پذیرش صریح مالک R02 و مجوز معمار. تصمیم مالک 2026-12-14: [AD-G040-001](ARCHITECTURE-DEBT.md) باید در همین ۲۰ تسک اجرا شود؛ بدون T21. دو زیرمحدوده داخلی T08-A و T08-B در یک تسک، بدون تغییر شماره‌گذاری.
- **T08-A (اول، الزامی):** اصلاح قراردادهای T05/T06/T07 در محدوده بدهی AD-G040-001: هویت دائمی فهرست، نسخه دارای اعتبار، حذف اعتبار مستقل قیمت، حفظ روابط مشتری و حسابداری، کپی/ویرایش پیش‌نویس، انتشار اتمیک و مهاجرت غیرتخریبی. معمار ابتدا تعارض‌های داده قدیمی و طراحی migration را تعیین تکلیف کند. همه ۷ gate سند بدهی، UI واقعی، DB، همزمانی، حفظ اسناد صادرشده و رگرسیون انتخاب/ذخیره/صدور و نگاشت الزامی است. هیچ نسخه منتشرشده بازنویسی نشود.
- **T08-B (دامنه اصلی، پس از تثبیت A):** کار: مشاهده typed و versioned داده مبدأ بر روی link موجود: واحد اصلی/دوم و ضریب دقیق، سریال، گروه، کارتن، اندازه، TaxID، انبار و موجودی خواندنی با source/time/freshness؛ کد واحد و UUID متفاوت، انبار از فهرست معتبر نه index فرضی. در صورت عدم پشتیبانی vendor، منع انتخاب غیرقابل تبدیل و پیام روشن؛ موجودی CRM ledger ندارد؛ قیمت خرید/سریال حساس با policy مناسب.
- پذیرش: fixture کالا و خدمت، دو انبار، stale/unavailable، zero vs unknown، واحد ناسازگار و ضریب غیرقابل نمایش؛ هیچ ثبت موجودی محلی به عنوان مرجع، بدون حدس store ID.
- تست مالک: کارت کالای نگاشت‌شده و وضعیت موجودی هر انبار را از Mock ببیند.
- شواهد: U01/U02/U05، P08/P09؛ حفظ تست‌های معتبر قبلی واحد.

#### T09 — گردش دوطرفه کالا و تراکنش
- وابستگی: T07/T08؛ T08-A و همه gateهای AD-G040-001 باید بسته باشند. مقصد نگاشت شناسه ثابت فهرست است؛ انتقال قیمت فقط در نسخه پیش‌نویس صریح و قابل‌نوشتن، نه نسخه منتشرشده؛ انتشار طبق قرارداد T08-A. کار: reuse Nest authority و Adapter، ثبت اتمیک کالا/چند قیمت/نگاشت/مشاهده در bounded batch؛ outbound create و price-only update مطابق guide؛ جلوگیری از overwrite نام/کد/واحد، version و binding stale، duplicate/reverse conflict؛ حفظ tombstone و rollback.
- پذیرش: UI و DB واقعی روی fixture Mock؛ ایجاد/نگاشت موجود/تغییر قیمت/لغو/خطا؛ شکست عمدی وسط transaction و دو writer همزمان روی Workspace ORM (نه فقط جدول disposable)، هیچ orphan/partial/duplicate؛ preserve unrelated records. شواهد تغییر فقط وابستگی‌های T04–T09 را تکرار کند.
- تست مالک: انتقال انتخابی و گروهی، رفع نگاشت واحد/قیمت، لغو و مشاهده گزارش موفق/ناموفق؛ ارسال قیمت مجاز به Mock.
- شواهد: P05/P08/P09 و A15/A16.

**R03 / STOP_FOR_OWNER_REVIEW — پایان T09:** کالا، قیمت‌های چندسطحی، نسخه‌بندی فهرست و انتشار بدون قطع روابط مشتری/حسابداری، حفظ تاریخچه، واحد، انبار و گردش انتقال در Mock؛ هیچ تماس با آسان واقعی.

### بسته ۴ — مشتری و اطلاعات تجاری

#### T10 — گردش دوطرفه اشخاص حقیقی/حقوقی
- وابستگی: R03. کار: حفظ native Person/Company و mapping، outbound create/update/link با preview، actor و dedup، حفاظت از فیلدهای CRM و فیلدهای remote-only؛ readback هویت واقعی fixture، عدم تعبیر نتیجه موفقیت به عنوان کد مشتری؛ fixture مقصد ماندگار یا ایزوله‌ای که میان workerها قابل خواندن باشد، بدون مدل موازی.
- پذیرش: مشتری جدید و موجود، تعارض کد/ملی/موبایل و نوع نامعلوم، full replacement بدون حذف فیلد ناشناخته، retry امن، role محدود؛ حفظ 29/29 تاریخی با تست فقط وابستگی تغییرکرده.
- تست مالک: دریافت و ارسال مشتری حقیقی و حقوقی به Mock، اتصال به رکورد موجود بدون تکرار.
- شواهد: U03/P10.

#### T11 — فروشنده و صادرکننده
- وابستگی: T10. کار: انتخاب workspaceMember فعال و مجاز با search/paging، نگاشت صریح و destination-specific به VisitorID آسان (شناسه حدسی ممنوع). پروفایل حقوقی workspace مرجع اطلاعات صادرکننده؛ تکمیل فیلدهای لازم در همان authority و snapshot هنگام صدور؛ نه env مشترک یا ورودی آزاد تکراری. شرایط تحویل، توضیحات، تاریخ اعتبار و تسویه حفظ و فقط فیلدهای مستند به adapter منتقل شوند.
- پذیرش: عضو فعال/غیرفعال/فضای کاری دیگر، پروفایل کامل/ناقص، تغییر پروفایل پس از صدور؛ عدم تأثیر روی PDF/seal تاریخی، mapping missing مانع export لازم.
- تست مالک: انتخاب فروشنده، تکمیل خودکار مشخصات شرکت، صدور و مشاهده اطلاعات ثابت سند.
- شواهد: U04/P03/P12.

#### T12 — اطلاعات تجاری و مالی مشتری
- وابستگی: T06/T10/T11. کار: گروه مشتری→پیشنهاد لیست (نه انتخاب خودکار)، شرایط تسویه و due date مستقل از expiry؛ گزارش مالی فقط خواندنی شامل مانده/اعتبار/کاردکس/پیش‌فاکتورهای اخیر با role مصوب، audit append-only و scope اتصال/مشتری؛ زمان/واحد و عدم قطعیت گزارش نمایش یابد.
- پذیرش: actor مجاز/غیرمجاز، customer از workspace دیگر، فیلد مبدأ محدود و bounded range/count، audit قبل از افشا و fail closed؛ منع نشت اطلاعات مالی در ordinary profile؛ عدم تغییر قیمت یا تسویه موجود بدون تأیید.
- تست مالک: مشاهده گروه، پیشنهاد قیمت، شرایط تسویه و گزارش Mock با نقش مالی؛ نقش عادی اطلاعات حساس نبیند.
- شواهد: U03/U05/P10/P11.

**R04 / STOP_FOR_OWNER_REVIEW — پایان T12:** دریافت/ارسال مشتری، انتخاب فروشنده، هویت صادرکننده، گروه/شرایط تسویه و گزارش محدود مالی؛ ایجاد سند برای مشتری.

### بسته ۵ — ارسال سند به حسابداری

#### T13 — ساخت payload قطعی و تطبیق مبلغ
- وابستگی: R04 و T03/T06. کار: mapper از seal معتبر با mapping هویت مشتری/کالا/واحد/انبار/فروشنده و currency unit، exact decimal؛ preview و dispatch یک payload/fingerprint؛ تخفیف فقط یک بار، مالیات/عوارض طبق special row مستند و تایید مقصد؛ مبلغ خط و گردکردن قابل بازنمایی؛ بدون ردیف ساختگی یا تبدیل حدسی.
- پذیرش: reconstruction مستقل vendor payable با بردارها (از جمله 53273 IRR)، ترکیب تخفیف و tax/duty و rounding، stale/missing binding، نامعتبر یا غیرقابل بازنمایی fail closed؛ شناسه و money unit صحیح، عدم خواندن داده live جای seal؛ سند قدیمی مبهم به صورت امن رد شود.
- تست مالک: مشاهده پیش‌نمایش اقلام و مبلغ نهایی ارسال با مقایسه نسخه قطعی.
- شواهد: F01/F02/P01/P02/P03.

#### T14 — گردش ارسال و ثبت Mock
- وابستگی: T13. کار: action مجاز فقط روی سند قطعی/شرایط lifecycle مصوب؛ انتخاب مقصد فعال، کنترل flags و capability؛ durable operation claim و fingerprint پیش از remote call، ثبت شماره سند و history با تفکیک ACK از تأیید واقعی؛ عدم write هنگام ذخیره draft.
- پذیرش: اجرای کامل UI→Nest→worker→Mock durable→readback؛ یک عملیات و یک شماره مقصد، payload تطبیق‌پذیر، عدم ثبت با flags OFF/role نامجاز/مقصد نامعتبر؛ هیچ اتصال واقعی.
- تست مالک: صدور و ارسال یک پیش‌فاکتور به Mock و مشاهده شماره/وضعیت/تاریخچه.
- شواهد: P13، F02/F06.

#### T15 — مغایرت‌گیری و عدم ارسال تکراری
- وابستگی: T14. کار: ledger/CAS و UI مغایرت‌گیری مجاز، حفظ ACK و وضعیت uncertain؛ گزارش bounded فقط مدرک هویت نه موفقیت مالی؛ timeout-after-commit، race، عملیات تکراری و تغییر مقصد؛ retry خودکار ممنوع، absence from recent report مدرک عدم ثبت نیست. سازوکار مجاز ثبت مشاهده/تصمیم با audit، بدون تغییر خام state یا ادعای ثبت مالی.
- پذیرش: سناریو قطع ارتباط قبل/بعد ثبت، پاسخ غیرمعتبر، دوبار کلیک، دو actor، تکرار و تغییر fingerprint؛ عدم duplicate و عدم false success، trace original actor و evidence؛ عدم replay uncertain. race DB/HTTP نهایی T17.
- تست مالک: دوبار ارسال و شبیه‌سازی خطا؛ مشاهده وضعیت نامشخص و مسیر بررسی بدون ثبت دوباره.
- شواهد: F06/P06/P13/A13.

**R05 / STOP_FOR_OWNER_REVIEW — پایان T15:** پیش‌فاکتور → صدور → preview → ثبت Mock → شماره سند → مغایرت؛ نمایش روشن ثبت قطعی/ACK/نامشخص، هیچ replay خودکار.

### بسته ۶ — امنیت، ظرفیت و تأیید داخلی

#### T16 — امنیت و آمادگی transport واقعی (OFF)
- وابستگی: R05. کار: بررسی F07، approved read exact connection/base URL/public IPv4/TLS/user/dataset/generation، revoke و secret rotation، cache scoping و عدم leakage؛ capability parity و contract version؛ طراحی/پیاده‌سازی transport نوشتن جداگانه، scoped allowlist دقیق method+route+body و user/dataset approval، durable claim؛ default OFF، فقط fixture ایزوله. هیچ استفاده عمومی از POST یا GET تغییردهنده؛ عدم بازکردن LAN/IPv6/cleartext در rollout فعلی بدون تصمیم امنیتی جداگانه.
- پذیرش: fixture TLS/SNI/pin/redirect/timeout/oversized/host mismatch و mutating GET، missing/rotated binding/old generation/rebind with history، role restricted، هیچ network در absence of approval، write allowlist فقط در fixture. Dev admin چرخش/ابطال credential قبلاً افشاشده و session/key را با شواهد redacted تأیید کند؛ اگر خارجی است BLOCKED، نه PASS. عملیات واقعی هنوز OFF.
- تست مالک: وضعیت تنظیم اتصال، رد مقصد نامعتبر/غیرفعال، قطع مجوز و مشاهده پیام روشن در محیط آزمایشی؛ تست امنیتی فنی مکمل.
- شواهد: P07/A11/A12/A19، F07.

#### T17 — ظرفیت، همزمانی و ممیزی 47 مسیر
- وابستگی: T16. کار: آزمون P04 >100 روابط/ردیف و bounded pages/queries؛ واقعی ORM rollback/race و lock order برای catalog/price، save/claim/dispatch/reconcile/retire، workspace/connection isolation، کنترل pool/timeouts. مرور 47 route/17 model با status/field mapping/owner به‌روز و محدودیت API؛ read routes بدون paging vendor با سقف پاسخ و failure روشن، عدم truncate خاموش یا loop نامحدود. معماری و guardهای generic mutation بررسی شوند. عدد SLA قراردادی نشده: baseline و نتیجه p50/p95، query/record counts و عدم N+1 را ثبت کن؛ حد پذیرش بعد از مشاهده با معمار و مالک.
- پذیرش: >100 fixture با exact identities و تعداد کامل یا refusal صریح؛ دو تراکنش concurrent در DB موجود با fixtures، بدون duplicate/partial/race؛ امنیت و ارتباطات مستقل. هیچ destructive test. ماتریس تمام مسیرها صریحاً implemented / fixture-tested / blocked / live pending / out-of-scope.
- تست مالک: انتقال حجیم Mock، pagination/جستجو/پیشرفت و نتیجه، مشاهده موارد ردشده و کنترل تکرار.
- شواهد: P04/P05/P06/P15، A15/A17.

#### T18 — تحویل داخلی یکپارچه
- وابستگی: T01–T17 TECH_VERIFIED و R01–R05 ACCEPTED. کار: ممیزی gap ledger P01–P15 و A/F/U؛ بازبینی plan/migrations غیرتخریبی، build هماهنگ یک SHA از server/worker/front/app/SDK لازم، apply --no-delete روی Dev، idempotent readback و health، preserve accepted workspaces/package-install evidence. بازتست فقط موارد باز/وابسته به تغییر و smoke کامل گردش اصلی. ثبت provenance و rollback بدون دست زدن به Intranet. Live-dependent gates NOT_RUN_EXTERNAL.
- پذیرش: تمام gate داخلی ضروری P01–P15 با شواهد واقعی؛ هیچ FAIL/NOT_RUN داخلی پنهان؛ حفظ محیط/داده و flags واقعی OFF؛ کاربران عادی و محدود، Mock end-to-end و PDF. چرخش اعتبارنامه و پیکربندی امنیتی داخلی اثبات شده یا توقف با blocker؛ package fresh/install historical evidence reuse فقط اگر وابستگی تغییر نکرده، در صورت نیاز به محیط تازه خارج از مجوز، توقف و تصمیم مالک، نه ساخت خودسرانه.
- تست مالک: نسخه یکپارچه Dev، سناریوی کامل پیش‌فاکتور، کالا/مشتری، انتقال Mock، گزارش و تاریخچه، قیمت و PDF. 
- شواهد: P01–P15 offline ledger + manifest SHA و gate board.

**R06 / STOP_FOR_OWNER_REVIEW — پایان T18:** تمام سناریوهای آفلاین پذیرفته شده؛ G0/internal readiness فقط با شواهد کامل پذیرفته می‌شود. این پذیرش به‌تنهایی اجازه اتصال واقعی نیست.

### بسته ۷ — اتصال واقعی

#### T19 — G1 خواندنی واقعی آسان
- وابستگی: R06 پذیرفته، مجوز جداگانه مالک، مقصد مشخص و در دسترس، تأیید امنیت و مسئول حسابداری. اگر هرکدام نیست BLOCKED_EXTERNAL. هیچ write در آسان یا import/persist داده عملیاتی CRM انجام نشود؛ فقط health/preview/observation محدود و شواهد redacted طبق policy. تنظیمات مجاز اتصال در Dev جدا از تغییر داده تجاری است.
- کار: تشخیص نسخه LinqToAsan، topology امن gateway، هویت واقعی شرکت/دیتاست، remote user و store IDs، واحد مبلغ ریال/تومان، نگاشت واحد/قیمت/گروه و special items، customer/product نمونه، read reports؛ count/duplicates/precision و سازگاری wire با accountant، بدون فرض اینکه GET همیشه خواندنی است.
- پذیرش: نمونه‌های شناخته‌شده و مقایسه مستقل با آسان، هیچ نوشتن/افزودن سند، no fallback به Mock، ثبت route/status/timestamp/شناسه غیرحساس و اختلاف‌ها؛ اختلاف هویت یا مبلغ توقف. هیچ اطلاعات حساس واقعی در Git.
- تست مالک: مشاهده اطلاعات خواندنی مشتری/کالا/قیمت/انبار واقعی و مقایسه با خود آسان. **G1_ACCEPTED با تأیید مستقل قبل از T20**؛ این زیرگیت ایمنی جزء R07 است، نه حذف آن و نه مجوز نوشتن.
- شواهد: G1، F07/A19، بخش‌های وابسته خارجی P07/P09/P10/P15.

#### T20 — G2 نوشتن آزمایشی و تحویل
- وابستگی: G1_ACCEPTED و مجوز مستقل صریح مالک برای **شرکت آزمایشی ایزوله**، هر مسیر write، داده مصنوعی، مالک مقصد و برنامه rollback/reconciliation توافق‌شده. ممنوع: شرکت عملیاتی، داده مشتری واقعی و فروش/خرید/دریافت/پرداخت. اگر شرکت آزمایشی یا API مناسب نیست BLOCKED_EXTERNAL.
- کار: فعال‌سازی محدود transport/flags مربوطه طبق T16 فقط برای مقصد و scope مصوب؛ انتقال کنترل‌شده مشتری create/update/link و کالا create/price-only update در حد wire supported؛ ثبت پیش‌فاکتور بدون تخفیف و نمونه ترکیبی تخفیف/مالیات/عوارض/گردکردن، شماره سند و readback مستقل؛ compare همه مبالغ/مشتری/کالا/تعداد/هویت، اثبات duplicate/timeout/uncertain بدون replay خودکار و مدیریت دستی مجاز؛ unsupported/refused به عنوان محدودیت صریح.
- پذیرش: مسئول حسابداری و مالک رکورد واقعی **آزمایشی** را در آسان مشاهده و مقایسه کنند؛ HTTP موفق یا positive number به تنهایی کافی نیست. دقیق بودن financial reconciliation و duplicate prevention اثبات شود؛ اگر عدم امکان مشاهده مالی کامل، blocked تا مدرک معتبر. flags/approval بعد از آزمایش طبق برنامه غیرفعال، ledger نهایی، runbook و rollback ثبت؛ تولید نیازمند تصمیم جداگانه.
- تست مالک: انتقال نمونه‌های آزمایشی، مشاهده پیش‌فاکتور در آسان، تطبیق ریال/تومان، ردیف‌ها و جمع دقیق و تاریخچه.
- شواهد: G2، F02/F04/F05/F06، P13 external، live-dependent A13.

**R07 / STOP_FOR_OWNER_FINAL_ACCEPTANCE — پایان T20:** G1 و G2 مجزا پذیرفته شده، مدارک مالی و امنیت، محدودیت‌های vendor، runbook، نسخه قابل استقرار و تصمیم مستقل درباره production. تنها در این نقطه Goal 040 در دامنه تعریف‌شده قابل اعلام COMPLETED است.

## ۴. پوشش اجباری gateهای اصلی

این جدول محل بستن gate را مشخص می‌کند؛ بسته‌شدن تنها با شواهد واقعی، نه صرف شماره تسک.

| Gate | تسک‌های مسئول | اثبات |
|---|---|---|
| P01 | T01,T02,T03,T13,T18 | صدور واقعی و scale/codec/payload parity |
| P02 | T03,T13,T18,T20 | تخفیف/مالیات/عوارض/گردکردن؛ vendor جدا |
| P03 | T02,T03,T11,T13,T18 | seal/identity/legacy/PDF |
| P04 | T17,T18 | >100 completeness |
| P05 | T09,T17,T18 | workspace ORM atomic rollback/races |
| P06 | T14,T15,T17,T18,T20 | claim/idempotency/reconcile/retire |
| P07 | T01,T16,T17,T18,T19,T20 | actor/security/TLS/rotation/scope/flags |
| P08 | T01,T08,T09,T18 | واحد مرجع فعال، کد lock، legacy mapping |
| P09 | T07,T08,T09,T18,T19 | catalog/tier/store observation |
| P10 | T10,T12,T18,T19,T20 | party/profile/dedup/restricted finance |
| P11 | T04,T05,T06,T12,T18 | base/list pricing & due date |
| P12 | T03,T11,T18 | PDF تاریخی و فونت واقعی |
| P13 | T13,T14,T15,T18,T20 | Mock e2e و live controlled |
| P14 | T01,T02,T04,T05,T18 | schema/apply/idempotency/provenance |
| P15 | T07,T08,T10,T12,T16,T17,T18,T19 | 47/17 coverage و flags OFF تا approval |
| F01–F07 | T02,T03,T09,T10,T13–T17,T19,T20 | الزامات مالی/هویت/امنیت اصلی |
| U01–U05 | T01,T04–T13,T16–T19 | قرارداد واحد/کاتالوگ/مشتری/سند/آداپتر |
| G0/G1/G2 | T18/T19/T20 | جداگانه و با تأیید لازم |

A01–A20 مطابق ledger 038 باقی می‌مانند؛ T17/T18 disposition تک‌تک موارد را به شواهد معتبر قبلی یا جاری ارجاع دهند؛ A18/A20 و عملیات خارج از دامنه فقط با defer روشن و قبول مالک، بدون ادعای اجرا. No new Goal. تسک‌های ۱۹ و ۲۰ با اجازه صرف تدوین این سند مجاز به اجرا نیستند.

## ۵. دفتر کنترل پیشرفت (مرجع بازیابی)

| ID | موضوع | وضعیت | Source tip | Evidence / acceptance |
|---|---|---|---|---|
| T01 | ذخیره واقعی | TECH_VERIFIED | 81e9a2213ca | verification-t01/ final gate 14/14; exact UI reopen; leaked cred ACTIVE (rotation deferred) |
| T02 | نسخه قطعی | ARCHITECT_ACCEPTED (internal scope) | d919b2d4469 | final-closure/ 14/14; qualified acceptance; generic REST/import/bulk proof at T17/T18; R01 pending |
| T03 | مالی/PDF | ARCHITECT_ACCEPTED (internal scope) | e811f30444c | 14/18 runtime + 4 independently reverified; preserved original report; see final-closure/ARCHITECT-ACCEPTANCE.md |
| T04 | قیمت پایه | ARCHITECT_ACCEPTED (internal functional scope) | 2e907d35bf7 | combined runtime evidence; full Price/PriceList row digest carried to T05; see final-closure/ARCHITECT-ACCEPTANCE.md |
| T05 | فهرست قیمت | ARCHITECT_ACCEPTED | ad9cc6cebe8 | functional runtime and targeted RTL closure; qualifications in verification-t05/ARCHITECT-ACCEPTANCE.md |
| T06 | انتخاب قیمت | ARCHITECT_DEVELOPMENT_ACCEPTED — R02_OWNER_PENDING | 0259ca7d006 | `verification-t06/T06-FINAL-ARCHITECT-ACCEPTANCE.md` (2026-12-13); debt item 6 closed by T18-08, item 7 closed at HTTP→DB→seal→PDF→export by T18-04/05; UI residuals 1–5 remain for R02 (row corrected in T18 ledger review); final internal closeout: UI residuals 1–5 technically proven on 0.1.140 and the missing T06-12 reverse/restore race orderings proven (`verification-t19/FINAL-INTERNAL-CLOSEOUT-REPORT.md`); R02 owner acceptance still required |
| T07 | نگاشت سطوح | DEVELOPMENT_COMPLETE_STOP_FOR_ARCHITECT; P09 TECH_VERIFIED | (see verification-t07) | evidence under verification-t07/; P09 tier mapping 7/7 in `verification-t18-closeout/`; not architect/owner accepted (R02) |
| T08 | نسخه‌بندی فهرست (AD-G040-001) + مشاهده کالا/انبار | TECH_VERIFIED_OWNER_UAT_OPEN | (see verification-t08-final/) | AD-G040-001 technical gates; owner visual acceptance open |
| T09 | انتقال کالا/تراکنش | READY_FOR_OWNER_R03_UAT | (tip after final-closure push) | final-closure pack in verification-t09/final-closure/; owner R03 pending |
| T10 | مشتری دوطرفه | READY_FOR_OWNER_T10_UAT | f5736d1f94d |  quotation 0.1.120; G01–G65 65/65 PASS; integration 28/28; browser W01–W15 both viewports; 29/29 dependencies preserved; owner T10 UAT pending (focused handoff, not a numbered review); T11 awaits architect |
| T11 | فروشنده/صادرکننده | READY_FOR_OWNER_T11_UAT | (see T11 commit) | quotation 0.1.127; Jest 181/181; Vitest 1004/1004; runtime+browser (:3001) 7/7 PASS (`verification-t11/T11-VERIFICATION-REPORT.md`); owner digests byte-identical; T12 next after T11 technical closure; R04 after T12 |
| T12 | تجاری/مالی مشتری | STOP_FOR_OWNER_R04_RETEST | (see R04 commit) | quotation 0.1.128 → R04 corrections on 0.1.129; Nest+PG+Mock+browser (:3001) 7/7 PASS (`verification-r04/R04-VERIFICATION-REPORT.md`); T12 evidence `verification-t12/T12-VERIFICATION-REPORT.md` retained; owner digests identical; T13 not started |
| T13 | payload قطعی | TECHNICALLY_CLOSED | (see T14 commit) | quotation 0.1.133; preview exposes exact totals + AMOUNT_RECONCILED; execute bound to the reviewed fingerprint (Nest + worker refuse missing/stale before claim); `verification-t14/T14-VERIFICATION-REPORT.md` |
| T14 | ارسال Mock | READY_FOR_OWNER_T14_UAT_DEFERRED | (see T14 commit) | quotation 0.1.133; reviewed single/bulk send to Mock; document number/status/history persisted; claim receipt fix (empty-text echo); browser (:3001) + ledger + refusals + owner preservation 4/4 PASS; Vitest 1026; T15 not started |
| T15 | مغایرت/تکرار | STOP_FOR_OWNER_R05_REVIEW | (see T15 commit) | quotation 0.1.134; server cross-destination guard before claim (retired/soft-deleted included), per-quotation lock, original-user send audit, ledger write hooks; runtime 9/9 PASS (`verification-t15/T15-VERIFICATION-REPORT.md`); T13/T14 owner UAT deferred into R05; T16 not started |
| T16 | امنیت/transport OFF | T16_TECH_VERIFIED_OWNER_UAT_OPEN | (see T16 verification commit) | quotation 0.1.135; kill switch OFF and workspace-scoped; scope checked before cache; rebind/history guard; TLS evidence via local test CA (pin, SNI, no redirect, stream deadline, byte ceiling); fixture writer route parity and no replay across generation/destination; R05 preflight/discounted-VAT patch included (1-rial example sent to Mock once, 1000-rial example refused with DOCUMENT_ROUNDING_NOT_TRANSFERABLE, never claimed); runtime 9/9 PASS, 0 sockets without approval (`verification-t16/T16-VERIFICATION-REPORT.md`); credential rotation BLOCKED_EXTERNAL / NOT_RUN_EXTERNAL (prerequisite for T18/T19); R05 deferred; T17 not started |
| T17 | ظرفیت/همزمانی/ممیزی | T17_TECH_VERIFIED_OWNER_UAT_OPEN | owner checkpoints `a7baf62d75a` + `1100849eb50` (see T17 verification commit) | quotation 0.1.136 + one server Fast Build (hash parity host/server/worker); fixed outbound link lookup past 100 links, unpaged reverse party links and connection-wide link reads per page (page-scoped, complete-or-refused); owner amendment verified in both modes: built-in «بدون رند کردن (تا ریال)» always offered next to named rules (8,764,000 → 8,764,800, tax/duty/discount unchanged, sent to Mock once), rounded document keeps pre-round/adjustment/payable and stays refused for transfer, reserved choice refused by the server with a larger step or a stored record; runtime 18/18 PASS: 130 items/customers, 121-line quotation sent once, 20,001-row snapshot INCOMPLETE, two-session races, rollback, limited/foreign destination, generic guards, grid paging/select-all; P15 per-route evidence matrix (`verification-t17/T17-VERIFICATION-REPORT.md`). Open: no server write guard on item/party link objects (server change, architect decision before T18); API-key guard NOT_RUN; rotation BLOCKED_EXTERNAL; R02/R05 open. T18 not started. |
| T18 | تحویل داخلی | T18_TECH_VERIFIED — R06 PENDING, G0 BLOCKED | baseline `28da908d81b` (see T18 verification commit) | quotation 0.1.136 unchanged (plan "No changes") + one server Fast Build (hash parity host/server/worker); item/party link write guards on the existing hook framework (application-only create/update, no delete/restore/merge for anyone; native party apply bound to its in-process record scope); runtime 11/11 PASS: transfer both ways, GraphQL/REST/batch/import/API-key refusals with unchanged digests, price list → discounted 10% tax draft (8,764,800) → issue → PDF → Mock export once → history, duplicate refused, representative and rounded documents refused for transfer, limited user refused, issue vs catalog change race, browser on :3001, owner preservation (`verification-t18/T18-VERIFICATION-REPORT.md`). Open at T18 delivery: credential rotation BLOCKED_EXTERNAL (P07), T07 not accepted (P09), R02/R05 open. Since then (T18 closeout): P07 Dev pilot rotation and P09 7/7 verified in their internal scope; vendor-side credential rotation remains EXTERNAL; A18 whole-result filter PASS in the final internal closeout. |
| T19 | G1 خواندنی واقعی | BLOCKED_T19_EXTERNAL | (see T19 and final closeout commits) | OFF-mode gate run valid at its scope (`verification-t19/T19-VERIFICATION-REPORT.md`); verifier abort/revalidation fix with stub tests 30/30 in the final internal closeout; zero real Asan requests; waits for G-1..G-9 (owner, accountant, operator, new read-only credential) |
| T20 | G2 نوشتن آزمایشی | NOT_STARTED — NOT_AUTHORIZED | — | — |

| Review | پس از | وضعیت | SHA / تاریخ / تصمیم مالک |
|---|---|---|---|
| R01 | T03 | OWNER_ACCEPTED — CLOSED | 2026-12-07T22:56:15Z; owner confirmed manual scrollbar drag works after 1351682e01e; other UAT previously accepted; automation drag incomplete, not PASS |
| R02 | T06 | PENDING | — |
| R03 | T09 | OWNER_ACCEPTED — GAPS_CLOSED | 2026-12-18T04:41Z owner accepted R03; architect authorized T10 on 8b03762; owner/architect disposition: close T09 residual gaps (G04, G12, G16, G17, G18, G24, G29, G30, G31, G37, G39, G41, G45, G50) before T10 implementation. Closed on quotation 0.1.118 (G41/G45 outbound defects and Items-tab table collapse fixed); T09 matrix 52/52 PASS — `verification-t09/gap-closure/T09-GAP-CLOSURE-REPORT.md` |
| R04 | T12 | ACCEPTED | Owner R04 review returned six corrections (transfer grid, group price mapping, finance report, sales-representative directory, per-draft issuer, form overlays); delivered on quotation 0.1.129 from baseline `b9ef9add48e` — `verification-r04/R04-VERIFICATION-REPORT.md` |
| R05 | T15 | OWNER_UAT_DEFERRED — DEVELOPMENT_AUTHORIZED | Owner authorized starting T16; T13/T14/T15 owner acceptance is still open and required before T18. |
| R06 | T18 | PENDING | — |
| R07 | T20 | PENDING | — |

**Final internal closeout (2026-12-22, quotation 0.1.140):** every internal engineering gate is closed with evidence — `verification-t19/FINAL-INTERNAL-CLOSEOUT-REPORT.md`, ledger `verification-t19/final-closeout/final-internal-ledger.json`. Technical proof is not owner acceptance: R02, R05, R06/G0 remain PENDING for the owner; T19 G1, T20 G2, R07/A20, vendor credential rotation and F05b (BLOCKED_BY_ENTERPRISE_LICENSE) remain external. Status `INTERNAL_COMPLETE_WAITING_FOR_REAL_ASAN`.

**قالب گزارش پایان هر تسک** (در ledger و recovery، یا پیوند سند شواهد اختصاصی تحت همان goal):
- Task ID / baseline / candidate tip / commits / changed files / تصمیم‌های معماری.
- Source status / test command + exit code / artifact identity / UI–HTTP–DB evidence / negative & permission checks.
- شواهد پیشین معتبر و دلیل عدم تکرار؛ gate coverage؛ blocker و موارد NOT_RUN و سبب آن‌ها.
- URL Dev و دستور کوتاه آزمون دستی کاربر، fixture مشخص، expected output، rollback/cleanup امن.
- نتیجه معمار و مالک (مجزا)، commit/push و next allowed task؛ در مرز بسته STOP_FOR_OWNER_REVIEW و عدم ادامه خودکار.

**Architect technical acceptance — T01 CLOSED (2026-12-06).** Independently reviewed final evidence at `d0e9ec3368` against the agreed gate: 14/14 PASS on `81e9a2213ca`. No further T01 harness changes or reruns unless a demonstrated regression changes the dependency. Owner review remains R01 after T03. Separate security gate remains OPEN: published Dev credential confirmed ACTIVE; request immediate authorized rotation/revocation and session invalidation, no secret logging or history rewrite. Do not claim security closure or allow live integration.

**T02 TECH_VERIFIED — STOP_FOR_ARCHITECT_REVIEW (2026-12-06).** Baseline `84ce626a634`. Session issuance 14/14 PASS under `verification-t02/`. SDK rejects NOT NULL `snapshotJson`/`issuedAt` without non-null default — fail-closed Nest+GraphQL invariants proven; architect confirm required. No migration/Docker rebuild/T03. Owner acceptance 0/20.

**Architect T02 review — BLOCKED_REPROOF.** Historical runtime evidence preserved but not accepted. New issuer guard, generic merge guards and native-role revision history source, stricter issuance/rollback/history/money harness. Coherent Dev runtime verification required before T03; SDK placeholders retained only provisionally. No T03.

**T02 FINAL CLOSURE TECH_VERIFIED (2026-12-06).** Tip `d919b2d4469`; image match + SDK lifecycle apply; `verification-t02/final-closure/` 14/14 PASS. STOP_FOR_ARCHITECT_REVIEW. Do not start T03. Owner acceptance 0/20.


**Architect technical acceptance — T02 CLOSED for internal scope (2026-12-06).** Reviewed `ef9a05794671b2af6966bb06539d6cbb985e7a84` against runtime `d919b2d4469`. See [acceptance](verification-t02/final-closure/ARCHITECT-ACCEPTANCE.md). No repeated T02 runs. T03 is next when owner requests; R01 pending. T17/T18 must explicitly close outstanding generic write-surface runtime proofs, not assume them PASS. Credential rotation OPEN, T11 issuer configuration pending, live integration OFF.

**T03 TECH_VERIFIED — STOP_FOR_ARCHITECT_REVIEW (2026-12-06).** Baseline `aeb527173d1`; product tip `75feb7c73a1`; image `twenty-dev/crm129:75feb7c73a1…` id `sha256:cbee0ca09fb0…`. Gate 18/18 under `verification-t03/`. After architect acceptance: R01 owner review. Do not start T04 until explicit owner approval. Credential rotation OPEN; no live Asan.

**T03 architect correction (2026-12-06):** source/test corrections committed; previous evidence preserved and not accepted. Run corrected harness once on matching Fast Dev image and collect independently rendered Persian PDF pages, text/font reports, historical raster parity, actual UI issuance/download and isolated negative evidence. No T04; credential rotation remains OPEN.

**T03 architect acceptance (2026-12-06):** reviewed preserved runtime evidence `362b816fde8` against product `e811f30444c`. 14 runtime passes plus four independently reverified criteria, not a rerun. Matcher-only correction `4379858022e`; see [acceptance](verification-t03/final-closure/ARCHITECT-ACCEPTANCE.md). R01 owner review mandatory; no T04. Credential rotation OPEN.

**R01 owner UAT (2026-12-07):** source corrections for REST register invalidation, scroll geometry/pagination, issuer-required guidance, reload vocabulary. Financial screenshot reconciled against TOMAN and STEP_1000; no financial contract changes. Fast Dev runtime proof and owner review required; no T04.

**R01 owner UAT closure executor (2026-12-07):** HEAD `f685807d99d`; renderer rebuild + SDK apply; preview `:3001`; evidence `verification-r01/` **6 PASS / 2 FAIL**. STOP_FOR_OWNER_REVIEW. No T04.

**T04 architect implementation (2026-12-07):** `8d9df124de8` + `1ad20605d0e`, independent nullable CatalogItem price and validated currency. No price-list backfill, no T05/T06 changes. Source committed; integrated gate pending. Owner authorized progression despite R01 scrollbar residual; verify drag alone and deferred issuer label in same runtime refresh. See verification-t04/IMPLEMENTATION.md.

**R01 final owner acceptance (2026-12-07T22:56:15Z):** owner confirmed «درست شد» in response to manual drag-only check. All prior owner UAT items accepted. R01 closed; prior automated evidence retained unchanged, no automated drag PASS claimed. T04 evidence `5ef929f1485` remains subject to separate architect review; security gate unchanged.

**T04 architect audit (2026-12-08):** historical evidence preserved; T04 blocked pending one targeted evidence closure, not accepted 14/14. Harness fail-closed correction `f55355427c4`; no product change or rebuild. R01 stays closed; T05 gated.

**T04 architect acceptance / T05 start (2026-12-08):** T04 core functional acceptance `2e907d35bf7`; preserve original runs and limitations. T05 domain policy `804d4cca193`, tests `b1606955e94`; no runtime or metadata apply. T05 integration pending; no T06/R02 yet.

**T05 architect checkpoint (2026-12-08):** native source integrated through `4742bff7d0c`; see verification-t05/IMPLEMENTATION.md. No build/SDK apply/tests run. T05 not accepted, no T06/R02. Preserve T04 and full row comparison obligation.

**T05 membership source checkpoint (2026-12-08):** through `36c115382f8`; see verification-t05/IMPLEMENTATION.md. Integrated verification pending; no T06/R02.

**T05 RTL checkpoint (2026-12-08):** `d1c18775da7`, `551d0e20589`; see verification-t05/INTEGRATED-VERIFICATION.md. No runtime PASS claimed, no T06/R02.

**T05 preflight review (2026-12-08):** evidence `288bdcbdfd1`, source fixes `476a158993b`; see verification-t05/ARCHITECT-PREFLIGHT-REVIEW.md. Baseline only for T05-09. No T06/R02.

**T05 runtime architect review (2026-12-08):** evidence `0b62055cf8c`, UI fix `f0ebfd8e0c`; see verification-t05/ARCHITECT-RUNTIME-REVIEW.md. Core accepted in observed scope, full T05 not accepted. No T06/R02.

**T05 acceptance (2026-12-08):** functional scope accepted, T06 authorized, remaining exhaustive concurrency/rollback/RLS/fixture audit tracked T09/T17–T18; R02 after T06.


## Owner architecture amendment — 2026-12-14 (open debt)

[AD-G040-001 — Stable price-list identity and effective-dated versions](ARCHITECTURE-DEBT.md) records the owner decision that validity is a property of the price-list version only, not individual prices, and that publishing new prices must preserve all existing stable list references. P0 / OPEN / architect-owned; not implemented or accepted. Owner subsequently required completion within the original 20 tasks. Assigned to mandatory T08-A before original T08-B; T09 blocked until all debt gates close. R03 includes owner review of versioning. Current R02/T07 verification is not proof of this new contract. No T21, no renumbering, and no authorization to start T08 before owner R02 acceptance and architect authorization.


## Architect authorization — T11 (2026-12-19)

Baseline `c2a07e7eb0c359a21cb9e253f7db1b2f490e6b41` on the existing branch. Owner reported the catalog grid correction OK and requested continuation. This is authorization to start T11, not a claim that all T10 customer UAT or any real Asan operations passed. T10 technical evidence in verification-t10 is retained; remaining owner workflow checks belong to R04 and actual Asan acceptance to T19/T20. No G1/G2 authorization.

### Confirmed source findings and bounded architecture decision

- `quotation-draft-form.tsx` uses free-text `visitorName` and five manually editable issuer strings; `quotation.object.ts` stores a CRM-only visitor label, not an authoritative member identifier. Resolve the selected seller from the native active workspaceMember, not from a client name or another Person/Company object. Keep visitorName as a historical label; add only the necessary nullable stable member identifier using the existing SDK metadata conventions. No guessed legacy backfill. Preserve old draft readability and issued seals.
- `quotation-commercial-header.util.ts` invokes `mergeIssuerFieldsWithEnvDefaults` in `quotation-issuer-defaults.util.ts`, which reads process.env in Nest and prefers client-supplied text. `save-draft-quotation.ts` also merges the five issuer variables. `application.config.ts` already declares QUOTATION_ISSUER_* as workspace application variables. Reuse those persisted workspace-scoped values as the single legal-profile authority (with a native settings form / existing settings surface), not process-global env, registration variables or a second company model. The platform `ApplicationVariableEntityService.getPublicEnvVariables({workspaceId,applicationId})` and `update` are available; resolve the actual installed quotation application ID for the current workspace and allowlist only the five issuer keys. Never return a whole environment map. Settings changes require the existing settings authority and coherent validation; normal quotation users read the allowed legal profile, not edit it in every document. Do not auto-overwrite stored legacy draft identity silently: show an explicit refresh where necessary; new issue must use/verify the authoritative profile. Both LF and Nest converge at the existing atomic server save. No trust in client-supplied labels or issuer fields.
- `quotation-revision.service.ts` already rejects missing issuer legal name; `quotation-revision-snapshot.util.ts` builds issuerSnapshot and visitorName; `quotation-pdf.service.ts` reads sealed issuer identity. Extend only the new seal path with resolved member identity and frozen human-readable name; version-aware, backwards-compatible decoding and unchanged prior hashes/PDFs. Do not weaken issue checks or reissue old documents.
- Add bounded explicit destination-specific workspaceMember-to-VisitorID mapping in existing accounting connection authority/settings. Follow the settings-only, active connection, role-filtered read, advisory-lock and update pattern in `accounting-connection-authority.service.ts` (e.g. mapCustomerPriceGroup). Use a dedicated additive mapping entry/field in the existing connection model, not the customer price-group mapping. Bind to dataset identity and adapter version, validate supported wire representation, reject stale/cross-destination/ambiguous/missing mappings for export when required. Maintain separate CRM member ID vs vendor VisitorID; never infer from names or user IDs, never call real Asan. Historical seals immutable; T13 owns complete payload parity, so implement only the T11 seller mapping/preview prerequisite. Unavailable actual visitor directory is an external T19 check, not a reason to stop local fixture-backed implementation.

### One-assignment Cursor execution

1. Fetch/fast-forward existing branch, preserve baseline and unrelated local changes. Read AGENTS.md, CLAUDE.md and CRM_FEATURE_DELIVERY_PROTOCOL.md (Autonomous Task Closure Policy). Reuse the existing searchable shared combobox with server-side bounded search/paging and selected ID retention; show active role-visible workspace members only. Use native settings presentation, Persian labels and stable field layout. Preserve accepted catalog grid, pricing, customer flows, dates, due date, delivery terms and notes.
2. Implement the above server authority, UI, settings and compatible snapshot/adapter seam end-to-end. Verify the existing permissions and generic write guards on any added field, including direct REST/GraphQL/API-key attempts. Reuse existing repository/service boundaries; no unrelated schema changes. SDK metadata changes strictly additive, plan inspect and apply --no-delete only, never reset/rewrite issued data. New seller field and destination mapping are the only approved new scope; no new standalone seller object. Fix technical issues inside this task.
3. Focused acceptance (real UI :3001 + actual Nest/PostgreSQL readback where changed): profile save/read by authorized settings actor; complete/empty profile; two workspace isolation; normal user cannot change issuer settings; active member selection/search/paging; forged label, inactive/deleted member and foreign member refusal; selected ID/name after save/reload; issue/reload/PDF displays the frozen issuer and seller; changing profile/member after issue does not modify old seal/hash/PDF; legacy document without new member ID still readable; explicit Mock destination mapping, missing or stale mapping fails closed, two destinations do not cross-map; owner rows unchanged; no repeated T09/T10/combobox/Mock regression unrelated to changed code. Test only affected seal/PDF and authority paths; record compact evidence with SHA and commands, no massive evidence package.
4. Fast Build affected server/worker/app only, same Dev services, UI exactly http://localhost:3001. Same branch, no new worktree/port/database, no Docker image rebuild, no intranet, no real vendor calls or writes. If app artifact changes, use next monotonic version from actual current HEAD/installed state; SDK apply only as required. Verify artifacts and actual runtime, not merely build. Commit/push, update roadmap ledger and PROGRESS.md with true status, verify remote tip. Do not stop on routine typecheck/test errors; repair and rerun only affected checks. Stop only at genuine architect prohibition in delivery protocol.

Deliver `READY_FOR_OWNER_T11_UAT` only when affected gates and actual workflow pass; otherwise accurately name the remaining genuine blocker. Report concise results, link, final SHA, version, tests, preservation and any external gate. T12 next after T11 technical closure; R04 is the formal review after T12. No new numbered task.

## R04 owner corrections — revised architecture decisions (2026-12-20)

Baseline `b9ef9add48ebbc477284ea7163bab01f7a1dd505`. Evidence: [R04 verification report](verification-r04/R04-VERIFICATION-REPORT.md). Status `STOP_FOR_OWNER_R04_RETEST`; T13 not started.

- **Sales representative directory supersedes the T11 workspaceMember → VisitorID mapping.** Each accounting connection owns an independent directory in `financialSettings.salesRepresentatives` (`{connectionId, entries:[{id,name,code,isActive}], updatedAt}` plus `salesRepresentativeRevision`), edited only by the settings role under «حسابداری ← تنظیمات حسابداری ← مسئولان فروش». Codes are positive integers in the vendor range, unique per connection, Persian digits normalized; saves carry an optimistic revision (key-order independent hash); saved entries can be deactivated but not removed. Manual entry and Excel import (name/code columns, preview, validation, duplicate detection). No visitor-directory API integration; no CRM user account required; no mapping guessed from names.
- **Quotation identity.** The quotation stores `salesRepresentativeId`; the server resolves name and code from the workspace default connection's active directory (client labels are not trusted) and records `salesRepresentativeCode`/`salesRepresentativeConnectionId`. The seal freezes `salesRepresentativeSnapshot {id,name,accountingCode,connectionId}`. Export sends the sealed code as VisitorID and fails closed with `SALES_REP_CONNECTION_MISMATCH` for another connection. Historical seals, legacy `sellerWorkspaceMemberId`/`visitorName` and existing data are preserved and still readable. The UI never shows the raw VisitorID term.
- **Customer price groups.** A price-group → CRM price list map (`priceGroupMappings`) is kept once per connection inside the existing price-mapping dialog, replacing per-customer configuration. A missing group never blocks transfer or quotation creation; the draft shows a suggestion only.
- **Issuer.** Workspace legal profile remains the single default; a draft may carry its own issuer values (authorized editors), sealed at issue. Global settings are never written by a draft; seals/PDFs immutable.
- **Finance report eligibility.** The customer picker applies the finance read's identity rules (one live LINKED link with remote version, numeric accounting id, unique on both sides, role-visible), so it never offers a customer whose report would be refused. The 100-proforma bound is a CRM guard, not a vendor limit.


## Owner continuation — R04 final matching filter; T13 → T14 (2026-12-21)

Owner accepted the R04 retest at quotation 0.1.131 (baseline `7ad237daa2dbdbc1bf7990b686da348aa7de2a8d`), conditioned on defaulting the matching dialog to actual identity candidates and requiring explicit search to see other CRM customers. The final filter source is included in 0.1.132; deployment and browser verification remain pending. Candidates reuse the already-targeted identity lookup for the current page, rank national/economic identity before mobile/name, exclude deleted and unrelated records, cap 50 per kind, and never authorize a link. Arbitrary CRM search requires explicit mode and a nonempty query (at least two characters); no empty-query global listing. Existing transfer authority remains unchanged.

Owner requested T14 after this fix. T13 is a hard dependency, so deliver T13 then T14 in one bounded task, no extra owner stop between them. Initial architecture review confirms existing `previewQuotationExport`, `executeQuotationExport`, document mapper, deterministic operation claim and Mock infrastructure must be reused. A concrete gap is that `accounting-documents-section.tsx` currently invokes execute directly after a generic count confirmation, while `accounting-outbound.ts` strips the claim and accepts execute without the fingerprint the operator saw. T13 must expose only the opaque expected fingerprint with the read-only preview, bind the confirmed operator selection to it at execute before claim/remote write, fail closed on stale/missing fingerprint, and show line/totals preview in the actual documents workflow. Keep raw claim snapshot private and no changes to sealed revision/history. T14 then proves single and selected document dispatch to durable Mock, flags/role/destination refusals, independent readback, explicit ACK vs confirmed vs unknown, and no writes from drafts. Preserve owner data, existing branch, :3001, apply --no-delete, one Fast Build after required source changes; only targeted verification. No live Asan or G1/G2 authorization; stop at READY_FOR_OWNER_T14_UAT. T15 not started until this delivery closes.


## T15 execution handoff — owner UAT deferred, development authorized (2026-12-21)

Baseline `ccb2601ba96a2d2e8b048c5260f91e1982171c18`, installed quotation `0.1.133`. Owner explicitly cannot perform manual UAT now and authorized starting T15. Do not mark T13/T14 owner UAT accepted; carry it into R05. R04 final matching filter was owner-conditionally accepted and verified in T14.

### Architect source checkpoint (not built or verified)
- Mock registration formerly only advanced a counter; retain the actual committed recent proforma observations with the counter in the same connection-scoped durable KV write. Support one-shot timeout before commit vs commit then timeout; existing state with no document observations is not proof of absence and must not be backfilled from CRM. Bound recent observations to 100.
- Use the exact operation marker in new Mock document payloads and existing sealed fingerprint contract; legacy unmarked claims fail closed.
- Reuse the existing original-user reconciliation/audit authority and bounded read-only report. Mock is permitted as a non-live destination; Asan requirements unchanged. Normalize the record API's empty-text ACK field to null. Never mark a report observation as fiscal confirmation or permission to replay.
- Documents queue separates pending, needs review, and sent. Review action uses the exact persisted operation, shows observed identity/detail/amount facts without changing the ledger, and never offers resend. Uncertain outcomes stop the remainder of a bulk dispatch. Added focused durable-fault and service tests; none executed yet.

### Cursor execution scope
1. Pull this checkpoint on the existing branch; no new worktree/ports/database. Review the actual diff, fix any compile/runtime blockers and reuse the existing audit/claim infrastructure, not a parallel workflow.
2. Finish the T15 gate: verify exact original actor attribution and append-only authorized observation/evidence. Close cross-destination bypass for the same issued revision with an uncertain prior attempt (including connection retirement/change; enforce server-side before claim, serialize on quotation/revision, do not permit switching destination to evade the no-replay guard). Do not rewrite historical state; no raw ledger mutation or forced success. Genuine independent destination policy decisions must be explicit, not inferred.
3. Run directly affected tests and one real browser/HTTP/KV/PG walkthrough with isolated Mock fixtures: before-commit, commit-then-timeout, malformed result, lost response, two actors/double click, stale fingerprint and changed destination; verify counter and document readback, exactly one claim and at most one vendor registration, audit request/completion, ACK retention and no auto replay even when a recent report omits the document.
4. Preserve owner data and existing sequence; increment quotation version once for final delivery, Fast Build once (only required changed projects), `apply --no-delete`; :3001 only. Do not run full regression unnecessarily, rebuild Docker images, change real bindings, call Asan or authorize G1/G2.
5. Stop at `STOP_FOR_OWNER_R05_REVIEW` with T13/T14 deferred owner UAT + T15 verification evidence. No T16 without fresh authorization.


## T16 source checkpoint — owner authorized development, R05 remains open

Baseline `e401d3d821abc6664922dff5bc804e1ea11a5f49` (T15, installed quotation 0.1.134). T16 only; no T17 or external G1/G2. Prior R05 owner acceptance is explicitly deferred rather than marked accepted.

### Source changes
- Real Asan read activation now requires the new non-secret workspace app variable `ASAN_APPROVED_READ_ENABLED=true`, active and transport-attested connection, exact approved HTTPS base/public IPv4, current contract, valid positive remote user, dataset binding and non-reused generation. Absence/revocation yields no fetch implementation and no authorized cache scope. The authorization hash is versioned to prevent reuse of old cache entries. Existing owner bindings are not edited. Legacy insecure-approval flag is not a write authorization and the UI no longer advertises insecure transfer.
- Read transport explicitly checks exact query parameter names/values (including duplicate/extra key refusal, positive identities and bounded count), canonical read-only POST, exact origin/path, and fixed headers. It snapshots the pin, rejects caller routing/framing headers, rejects unexpected response encoding, enforces a pinned TLS/SNI host and a deadline, and never follows redirects. The adapter response ceiling cannot be increased over its existing 64 MiB maximum.
- Asan adapter has separate injected read and write functions. A reader injection cannot activate writes; the production factory is always read-only, even if the generic outbound flags are enabled. The new fixture-only writer policy accepts the five existing implemented write routes (no sale, receive, pay, cancel, arbitrary POST or mutating GET), exact approved body hash and shape, actor/operation/workspace/connection/dataset/user/pin/generation/contract scope, and consumes a claim before invoking an injected fixture. It contains no real network writer, credential forwarding, environment switch or production factory wiring. The injected claim callback must be backed by atomic durable authority; in-memory unit evidence is not a DB concurrency proof. Existing adapter mapping tests use explicitly injected fake writers only.
- T15 layout: long status text and badges wrap inside the status column; document number stays in its own cell with truncation/title, no new grid. No change to ledger or export acceptance.
- Standalone Node smoke using actual policy sources (import alias adaptation only in scratch): exact allowlist/refusals, header rejection, default OFF, approved exact fixture payload, refusal after ambiguous result, refusal after recreated transport fails claim consumption. PASS without opening a socket. Syntax parsing of 10 changed TypeScript files passed; **not** full project typecheck, Vitest, real TLS, or browser verification.

### Cursor completion — one focused fast build
1. Pull the T16 source checkpoint. Preserve app version 0.1.134 until final build. Review existing read scope enforcement before cache load and DB binding history guard. Verify the exact approval tuple and explicit kill switch are workspace scoped and that a revoked or rotated generation never reads an older snapshot. The new read variable defaults OFF and must remain OFF in the owner workspace. Do not set vendor credentials or make external calls.
2. Finish isolated TLS/pinning evidence: local test CA/fixture through a test-only injection seam or mocked socket boundary; verify SNI/hostname certificate validation, pinned public IPv4 configuration, redirect refusal with no second request, timeout across response stream, byte ceiling, wrong host, disallowed headers/route/body. Never weaken the production public IPv4 or TLS policy to run a fixture. Confirm the five fixture write routes match wire inventory/adapter capability and that independent fixture actors/claims cannot replay across generation/destination; use existing durable ledger/CAS authority for fixture integration (do not invent a second production ledger). Actual Asan write transport remains unwired.
3. Explicitly test missing/disabled/retired binding, remote user and dataset mismatch, generation change/old snapshot, rebind with history, limited role and no network without approval. Review the connection setting messages. Confirm original-user audit and two independent authorized sessions when practical; the final DB race/capacity matrix remains T17. Test the status/number-column layout on :3001.
4. Credential/session rotation is a separate security gate. Dev administrator must revoke exposed credential/session/key and prove rotation using redacted evidence. Never expose credential material, revoke owner sessions or replace live secrets without their explicit authority. If evidence depends on external administration, mark `BLOCKED_EXTERNAL` / `NOT_RUN_EXTERNAL`, not PASS. Record exact outstanding prerequisite for T18/T19.
5. Run only affected focused tests and typechecks, not full historic suites. Bump quotation once to the next version (expected 0.1.135), apply `--no-delete`, verify plan and one Fast Build with changed projects on existing http://localhost:3001. Keep data and counters unchanged, no live G1/G2. Report original branch SHA, build, targeted evidence and limitations; stop at `T16_TECH_VERIFIED_OWNER_UAT_OPEN` only if local gates pass, otherwise explicit blocker. T17 requires separate authorization.

## T17 architect source checkpoint (2026-12-21)

Owner authorized T17 with prior send issue. Source audit and bounded corrections are recorded in [T17 architect handoff](verification-t17/T17-ARCHITECT-HANDOFF.md) and [47-route / 17-model audit](verification-t17/T17-ROUTE-MODEL-AUDIT.md). Runtime PG/browser, focused project tests, race/scale evidence remain pending. No T18, live traffic, credential change or owner acceptance.
