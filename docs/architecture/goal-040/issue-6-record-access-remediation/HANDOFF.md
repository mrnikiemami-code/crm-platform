# تحویل کار معمار | دسترسی رکورد، Issue #6

**وضعیت:** اصلاح کد و تست‌های متمرکز ثبت شده‌اند. پذیرش یکپارچه و Merge به درخواست مالک برای بعد مانده‌اند. [برنامهٔ اجرایی](./PLAN.md) و [Issue #6](https://github.com/mrnikiemami-code/crm-platform/issues/6) مرجع قواعد ثابت‌اند. این فایل وضعیت جاری و نقطهٔ ادامه است.

## شروع در جلسهٔ بعد

- فقط روی `audit/issue-6-record-access-7fb3f3b98e3` کار کن. پسوند نام شاخه، SHA قدیمی ممیزی است. روی HEAD فعلی ادامه بده. شاخهٔ کلاد `feat/crm129-g040-fast-dev` برای توسعهٔ موازی اوست. آن را تغییر نده. اصلاحات معمار را فقط روی شاخهٔ معمار ثبت کن.
- مبنای مشترک دو شاخه `e7e3e86b8bdefe81de00833467109471f25f092d` است. آخرین کامیت کد هنگام تحویل `2cdbe2352b62c4613ffd044bd1fc8ef99624cbbb` و آخرین کامیت آزمون `1e4bccce7778f265861b2bc548747fbe14756fbf` است. در صورت وجود کامیت‌های بعدی، ابتدا diff آن‌ها را بخوان. از روی نسخهٔ قدیمی فایل جایگزین نساز.
- در محیط دارای checkout معمار از دستورهای فقط‌خواندنی زیر استفاده کن. به Worktree مشغول کلاد دست نزن. در محیط GitHub، پیش از ثبت تغییر HEAD جاری را بخوان و با همان SHA و بدون force فقط ref معمار را جلو ببر.

```sh
git branch --show-current
git status --short --branch
git diff --stat
git diff --cached --stat
git log --oneline -6
git diff --stat e7e3e86b8bdefe81de00833467109471f25f092d...HEAD
```

## آنچه تغییر کرده است

| کامیت | تغییرات و مرز کار |
|---|---|
| [6019bb9](https://github.com/mrnikiemami-code/crm-platform/commit/6019bb973d68563359883d33002f4d73c973b2e9) | انتخاب resolver و validator مستقل در WorkspaceRepository و renderer اختصاصی همان subject. کنترل مجوز شیء و اشتراک قبل از اعمال شرط باقی است. سایر subjectها renderer قبلی را حفظ می‌کنند. پیش‌اعتبارسنجی تصویر نهایی دسته و استفاده از تراکنش برای قاعدهٔ ذخیره‌شده. اصلاح آزمون Company و eventLead و انتخابگر سنجش در Jest. |
| [c269749](https://github.com/mrnikiemami-code/crm-platform/commit/c2697498227b90548443c43ae02b901373b3318b) | در نبود متادیتای WorkspaceMember، مقدار پویا از عضو گرفته نمی‌شود. مسیرهای معتبر گروه در همان نقش دوباره پیمایش نمی‌شوند. تشخیص چرخه قبل از پذیرش مسیر مشترک انجام می‌شود. LIKE و ILIKE برای الگوهای ساده از مقایسهٔ رشته و برای الگوهای ترکیبی از یک آرایهٔ قابل استفادهٔ مجدد استفاده می‌کنند. |
| [2f4af51](https://github.com/mrnikiemami-code/crm-platform/commit/2f4af51c2befd029ab3a806fc8d3176642b2ab7c) | در `runMutation` و `runBatchUpdate` شرط تصویر نهایی به خود UPDATE اضافه شد. ستون‌های دست‌نخورده از ردیف جاری و تغییرات از پارامترهای SET خوانده می‌شوند. شرط قبلی ردیف و اعتبارسنجی پیش از نوشتن حفظ شدند. شرط‌های OR فراخواننده پیش از افزودن قید دسترسی گروه‌بندی می‌شوند. |
| [30168f0](https://github.com/mrnikiemami-code/crm-platform/commit/30168f0336481a64a9c63249867a069bc1028dfc) | در ارزیاب حافظه، مقایسهٔ NUMERIC رشته‌ای بدون تبدیل رقم‌ها به Number انجام می‌شود. DATE_TIME با دقت میکروثانیه و بازهٔ یک میلی‌ثانیه برای برابری و مقایسه‌های مرزی سنجیده می‌شود. IN تطابق دقیق می‌خواهد. |
| [790c03a](https://github.com/mrnikiemami-code/crm-platform/commit/790c03a8bd6a925c200f62ebaa73d0ce20b624ba) | مقایسهٔ ارزیاب با ۱۰ شرط SQL روی سه ورودی در یک SELECT با نوع‌های صریح اضافه شد. |
| [484e686](https://github.com/mrnikiemami-code/crm-platform/commit/484e68646f307835a9ff6c450651b4c30d3f3409) | سناریوی تغییر هم‌زمان ستون دوم و rollback دسته پس از اجرای اولین UPDATE، بدون نگاشت آزمایشی. انتخاب فیلد employees با isActive انجام می‌شود. |
| [ee854d3](https://github.com/mrnikiemami-code/crm-platform/commit/ee854d3b42ab1de9a191f191a19f6c04d8272211) | ارزیاب نوشتن مقدار undefined و شیء رابطهٔ فاقد شناسه را پیش از آزمون NULL رد می‌کند. مقدار null صریح همچنان مطابق شرط ارزیابی می‌شود. |
| [2cdbe23](https://github.com/mrnikiemami-code/crm-platform/commit/2cdbe2352b62c4613ffd044bd1fc8ef99624cbbb) | در هر دسته، متادیتای هر کلید فیلتر یک بار حل می‌شود. هر رکورد با مقادیر خودش سنجیده می‌شود. مسیر تک‌رکوردی نقشهٔ اضافی نمی‌سازد. |
| [1e4bccc](https://github.com/mrnikiemami-code/crm-platform/commit/1e4bccce7778f265861b2bc548747fbe14756fbf) | آزمون رد search در ارزیاب حافظه برای شرط مستقیم، NOT و OR با شاخهٔ مجاز. این آزمون پشتیبانی از جست‌وجوی برداری را ثابت نمی‌کند. |

دو تابع ذخیرهٔ `computePredicateGroupOperations` و `computePredicateOperations` از قبل در سرویس متصل بودند. کنترل‌های License، Billing، Entitlement و مالکیت، UI، Schema، Migration و DEV در اصلاحات معمار تغییر نکردند. هیچ موتور یا cache دیگری نساز.

## کار بعدی به ترتیب اولویت

۱. **پذیرش هم‌زمانی نوشتن** در suite زیر، سناریوی `rechecks a stored OR rule when another writer changes the other field` را پس از اجازهٔ اجرای نهایی اجرا کن. ابتدا نام بدون برچسب با employees برابر ۴۲ مجاز است. نویسندهٔ دوم پس از snapshot مقدار را به ۷ تغییر می‌دهد. UPDATE نام باید صفر ردیف را تغییر دهد. در بخش دسته‌ای باید دو UPDATE به‌ترتیب ۱ و ۰ ردیف برگردانند، خطای PERMISSION_DENIED صادر شود و اتصال مستقل هر دو نام اولیه و مقدار ۷ را ببیند. این بخش از تراکنش صریح مخزن استفاده می‌کند. آغاز خودکار تراکنش و رفتار یک UPDATE چندردیفی هنگام تعارض جزئی جداگانه نیاز به اثبات دارند.

۲. **پذیرش عملگرها** سناریوی `compares stored-rule write matching with PostgreSQL truth values` را اجرا کن. هر ۳۰ مقایسهٔ NUMERIC، DATE_TIME، IN، ILIKE، NOT، NULL، OR و فیلد مرکب باید با نتیجهٔ IS TRUE یکسان باشند. این آزمایش از ستون‌های نوع‌دار در SELECT استفاده می‌کند. افت دقت در دادهٔ از قبل تبدیل‌شده به Date یا Number را با مسیر واقعی خواندن ORM جداگانه بسنج. تبدیل ورودی با کسر غیرصفر کوچک‌تر از میکروثانیه فعلاً رد می‌شود. برای search در حافظه همچنان پوشش معادل PostgreSQL نداریم. تبدیل آن به جست‌وجوی رشته‌ای یا اجازهٔ پیش‌فرض مجاز نیست.

۳. **حذف بقایای آزمایشی** هنوز `getTestWorkspaceRecordAccessRules` و `RECORD_ACCESS_TEST_MAPPING` برای سناریوهای قدیمی OWN/NONE در تست وجود دارند. انتخاب شش تابع مستقل دیگر متکی به این متغیر نیست. ابتدا سناریوهای قدیمی را با قواعد ذخیره‌شدهٔ معادل از مسیر مجاز Role/Object پوشش بده. فقط پس از اثبات برابری، وابستگی آزمایشی را از کد محصول بردار. هیچ کنترل دسترسی را برای سبز شدن تست حذف نکن.

۴. **هماهنگی پیش از Merge** در مقایسهٔ `2cdbe2352b62` معمار و `a98ee939b13e` کلاد از مبنای مشترک، ۱۴ مسیر معمار و ۱۵ مسیر کلاد اشتراک نداشتند. قبل از ادغام مقایسه را تازه کن. در `packages/twenty-server/test/integration/twenty-orm/company-record-access.integration-spec.ts` احتمال تداخل با آزمون GraphQL محلی کلاد وجود دارد. هر دو تغییر را حفظ کن. برای اثبات مسیر برنامه به `traceRepository` اکتفا نکن. GraphQL واقعی و Repository خود برنامه را با همان قواعد و بدون متغیر نگاشت بسنج. نتیجهٔ فعال‌سازی بعد از restart روی شاخهٔ قبلی تأیید اجرای این اصلاحات نیست.

## آزمون‌های متمرکز قابل تکرار

در checkout معمار با وابستگی‌های موجود، از ریشهٔ مخزن در Bash اجرا کن. هیچ نصب جدید لازم نیست.

```sh
cd packages/twenty-server
unit=src/engine/twenty-orm/utils/__tests__
node ../../node_modules/jest/bin/jest.js --config ./jest.config.mjs --runInBand --runTestsByPath \
  "$unit/build-row-level-permission-record-filter.util.spec.ts" \
  "$unit/is-record-matching-rls-row-level-permission-predicate.util.spec.ts" \
  "$unit/render-row-level-permission-filter-to-sql.util.spec.ts" \
  "$unit/build-row-access-policy.util.spec.ts"
```

در محیط ممیزی Node 24، تبدیل نحوی فایل‌ها و بررسی whitespace انجام شد. با وابستگی‌های شبیه‌سازی‌شده، ۲۷۰۰ حالت ارزیاب متنی، انتخاب مسیر بدون نگاشت، دامنهٔ عضو، حفظ رد دسترسی و رد دسته پیش از نوشتن کنترل شد. در مثال ۱۰۰ شرط با دو گروه فرزند و یک والد مشترک، فراخوانی جست‌وجوی گروه از ۲۰۰ به ۳ رسید. برای مقایسهٔ تابع LIKE، همهٔ الگوهای طول صفر تا چهار با هفت نماد و ۱۴ رشته در دو حالت حساس و غیرحساس به حروف، مجموعاً ۷۸۴۲۸ مقایسه با نسخهٔ قبل، نتیجه یا خطای یکسان داشتند. این آزمایش‌های موقت، نتیجهٔ Jest، برابری PostgreSQL، typecheck یا p95 برنامه را اثبات نمی‌کنند.

در دور اصلاح SQL با Node 24، تبدیل نحوی هفت فایل TypeScript و بررسی whitespace انجام شد. با وابستگی‌های شبیه‌سازی‌شده، ۳۳ حالت پارامتری SQL، گروه‌بندی OR و فیلدهای مرکب کنترل شدند. ۳۲۰۰ مقایسهٔ عددی با مرجع اعداد صحیح مقیاس‌شده و ۴۴۰ مقایسهٔ زمان با اختلاف میکروثانیه، offset و IN موفق بودند. تولید SELECT شامل ۱۰ ستون نتیجه و ۱۲ پارامتر برای سه ردیف کنترل شد. اجرای واقعی این SELECT، رقابت نویسندگان، Jest، typecheck و سنجش کارایی این نسخه هنوز انجام نشده‌اند.

در دور اصلاح ارزیاب با Node 24 و وابستگی‌های شبیه‌سازی‌شده، چهار ورودی ناقص قبل از اصلاح شرط NULL را پذیرفتند و پس از اصلاح هر چهار مورد رد شدند. کنترل‌های null صریح پذیرفته شدند. در ۱۰۰ ردیف با دو فیلد، فراخوانی حل مشخصات فیلد از ۲۰۰ به ۲ رسید. این شمارنده مربوط به تابع در حافظه است و تعداد SQL یا زمان پاسخ را نشان نمی‌دهد. در ۷۲۰۰ مورد، پاسخ تک‌رکوردی و دسته‌ای با نسخهٔ پیش از بهینه‌سازی یکسان بود. سه حالت search پشتیبانی‌نشده خطا دادند. تبدیل نحوی و whitespace کنترل شد. Jest، lint، typecheck، PostgreSQL و مقایسهٔ p95 برای این نسخه بازند.

## آزمون نهایی فقط پس از اعلام مالک

- از launcher ایزولهٔ موجود استفاده کن. هر دو اتصال برنامه و rawDataSource باید به `crm_company_access_test` با حساب محدود تست و Redis ایزولهٔ تأییدشده برای cache، queue و Pub/Sub متصل باشند. پورت harness همان ۴۰۰۰ است. وضعیت jobهای باقیمانده را با شناسهٔ fixture تطبیق بده. صف را تخلیه نکن. تغییر موقت فایل محیط را در finally دقیقاً بازگردان. بدون reset، restore، تغییر DEV یا اجرای Full Build.
- از اجرای مستقیم target دارای database:reset خودداری کن. در launcher تأییدشده، config برابر `jest-integration.config.ts` و فایل محدود به `test/integration/twenty-orm/company-record-access.integration-spec.ts` باشد. ابتدا سناریوی `enforces stored Role/Object rules without a test mapping`، سپس معیارهای باقی‌ماندهٔ PLAN را اجرا کن. دادهٔ مجاز و نامجاز و rollback را از اتصال مستقل کنترل کن.
- مقایسهٔ Jest فقط زمان ORM و شمار دستورهای executor را می‌سنجد. تعداد Query کل درخواست را جداگانه ثبت کن. اجرای پیشین ۱۰۰ ردیفی با نوسان تا ۱۱٫۷٪ بالای مبنا شاهد پذیرش نیست. برای نسخهٔ نهایی مطابق PLAN، p50 و p95، خطاها، شمار SQL و سقف ۱۰٪ را کنترل کن.
- هنگام تحویل بعدی، همین فایل را با SHA کد، نتیجهٔ واقعی آزمون‌ها و نخستین کار باز به‌روز کن. بدون تأیید مالک شاخه‌ها را Merge نکن.
