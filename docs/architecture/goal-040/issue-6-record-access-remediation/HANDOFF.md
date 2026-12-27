# تحویل کار معمار | دسترسی رکورد، Issue #6

**وضعیت:** اصلاح کد و تست‌های متمرکز ثبت شده‌اند. پذیرش یکپارچه و Merge به درخواست مالک برای بعد مانده‌اند. [برنامهٔ اجرایی](./PLAN.md) و [Issue #6](https://github.com/mrnikiemami-code/crm-platform/issues/6) مرجع قواعد ثابت‌اند. این فایل وضعیت جاری و نقطهٔ ادامه است.

## شروع در جلسهٔ بعد

- فقط روی `audit/issue-6-record-access-7fb3f3b98e3` کار کن. پسوند نام شاخه، SHA قدیمی ممیزی است. روی HEAD فعلی ادامه بده. شاخهٔ کلاد `feat/crm129-g040-fast-dev` برای توسعهٔ موازی اوست. آن را تغییر نده. اصلاحات معمار را فقط روی شاخهٔ معمار ثبت کن.
- مبنای مشترک دو شاخه `e7e3e86b8bdefe81de00833467109471f25f092d` است. آخرین کامیت کد هنگام تحویل `c2697498227b90548443c43ae02b901373b3318b` است. در صورت وجود کامیت‌های بعدی، ابتدا diff آن‌ها را بخوان. از روی نسخهٔ قدیمی فایل جایگزین نساز.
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

دو تابع ذخیرهٔ `computePredicateGroupOperations` و `computePredicateOperations` از قبل در سرویس متصل بودند. کنترل‌های License، Billing، Entitlement و مالکیت، UI، Schema، Migration و DEV در اصلاحات معمار تغییر نکردند. هیچ موتور یا cache دیگری نساز.

## کار بعدی به ترتیب اولویت

۱. **رفع ریسک هم‌زمانی نوشتن** در `packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts`، مسیرهای `runBatchUpdate` و `runMutation` را دنبال کن. اعتبارسنجی فعلی تصویر نهایی از روی snapshot پیش از تغییر انجام می‌شود. اتمی بودن دسته به تنهایی برابری snapshot با مقدار لحظهٔ UPDATE را ثابت نمی‌کند. با دو اتصال ایزوله، قاعدهٔ OR روی دو فیلد بساز. ابتدا هر دو شرط درست باشند، سپس هر نویسنده یکی را نادرست کند. پایان کار نباید هیچ ردیفی با هر دو شرط نادرست باقی بگذارد. تا بازتولید، آن را ریسک باز ثبت کن. در صورت اثبات از مسیر تراکنش و شرط‌گذاری موجود استفاده کن. از افزودن Query به ازای رکورد بپرهیز.

۲. **تطبیق عملگرها** در `packages/twenty-server/src/engine/twenty-orm/utils/independent-record-access/` ورودی یکسان را به `renderRowLevelPermissionFilterToSql` و `createRecordMatcher` بده. اولویت با NUMERIC اعشاری با دقت بالا، DATE_TIME با کسری ثانیه، NULL و NOT، ILIKE در collation واقعی، فیلد مرکب و عملگر search است. پیاده‌سازی SQL در `src/engine/api/graphql/graphql-query-runner/utils/compute-where-condition-parts.ts` است. search فعلاً در ارزیاب حافظه پوشش ندارد. شرط پشتیبانی‌نشده نباید به مجوز باز تبدیل شود. از تقریب جست‌وجوی PostgreSQL با جست‌وجوی رشته‌ای خودداری کن.

۳. **حذف بقایای آزمایشی** هنوز `getTestWorkspaceRecordAccessRules` و `RECORD_ACCESS_TEST_MAPPING` برای سناریوهای قدیمی OWN/NONE در تست وجود دارند. انتخاب شش تابع مستقل دیگر متکی به این متغیر نیست. ابتدا سناریوهای قدیمی را با قواعد ذخیره‌شدهٔ معادل از مسیر مجاز Role/Object پوشش بده. فقط پس از اثبات برابری، وابستگی آزمایشی را از کد محصول بردار. هیچ کنترل دسترسی را برای سبز شدن تست حذف نکن.

۴. **هماهنگی پیش از Merge** در `packages/twenty-server/test/integration/twenty-orm/company-record-access.integration-spec.ts` احتمال تداخل با آزمون GraphQL ثبت‌نشدهٔ کلاد وجود دارد. هر دو تغییر را حفظ کن. برای اثبات مسیر برنامه به `traceRepository` اکتفا نکن. GraphQL واقعی و Repository خود برنامه را با همان قواعد و بدون متغیر نگاشت بسنج. نتیجهٔ فعال‌سازی بعد از restart روی شاخهٔ قبلی تأیید اجرای این اصلاحات نیست.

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

## آزمون نهایی فقط پس از اعلام مالک

- از launcher ایزولهٔ موجود استفاده کن. هر دو اتصال برنامه و rawDataSource باید به `crm_company_access_test` با حساب محدود تست و Redis ایزولهٔ تأییدشده برای cache، queue و Pub/Sub متصل باشند. پورت harness همان ۴۰۰۰ است. وضعیت jobهای باقیمانده را با شناسهٔ fixture تطبیق بده. صف را تخلیه نکن. تغییر موقت فایل محیط را در finally دقیقاً بازگردان. بدون reset، restore، تغییر DEV یا اجرای Full Build.
- از اجرای مستقیم target دارای database:reset خودداری کن. در launcher تأییدشده، config برابر `jest-integration.config.ts` و فایل محدود به `test/integration/twenty-orm/company-record-access.integration-spec.ts` باشد. ابتدا سناریوی `enforces stored Role/Object rules without a test mapping`، سپس معیارهای باقی‌ماندهٔ PLAN را اجرا کن. دادهٔ مجاز و نامجاز و rollback را از اتصال مستقل کنترل کن.
- مقایسهٔ Jest فقط زمان ORM و شمار دستورهای executor را می‌سنجد. تعداد Query کل درخواست را جداگانه ثبت کن. اجرای پیشین ۱۰۰ ردیفی با نوسان تا ۱۱٫۷٪ بالای مبنا شاهد پذیرش نیست. برای نسخهٔ نهایی مطابق PLAN، p50 و p95، خطاها، شمار SQL و سقف ۱۰٪ را کنترل کن.
- هنگام تحویل بعدی، همین فایل را با SHA کد، نتیجهٔ واقعی آزمون‌ها و نخستین کار باز به‌روز کن. بدون تأیید مالک شاخه‌ها را Merge نکن.
