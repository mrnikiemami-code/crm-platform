# تحویل N02 برای ادامهٔ کار روی شاخهٔ معمار

**وضعیت در ۲۸ دسامبر ۲۰۲۶** — اصلاحات کد ثبت شده‌اند. پذیرش N01، N02 و انتشار باز است. [شواهد قبلی N01 و A01](./PROGRESS-2026-12-28.md) و [نقشهٔ اصلی](./PLAN.md) را کنار این سند بخوانید. روی شاخهٔ توسعه، DEV، زیرساخت و داده‌های مشتری کار نکنید.

## شروع در checkout موجود

از ریشهٔ مخزن با Node 24 اجرا کنید. اگر شاخه اشتباه است ادامه ندهید. این بررسی به نصب پکیج نیاز ندارد و دو پورت آزاد روی loopback می‌گیرد.

```bash
(
  set -eu
  test "$(git branch --show-current)" = audit/issue-6-record-access-7fb3f3b98e3
  git rev-parse HEAD
  git status --short
  git merge-base --is-ancestor 0e91a5d174b2339355fe9955cc26d1f927121868 HEAD
  node --version
  node scripts/check-reporting-privacy.mjs
)
```

نتیجهٔ مرجع روی فایل‌های خوانده‌شده از GitHub در `0e91a5d174` با Node 24.24.0 برابر ۱۹ موفق، صفر شکست و صفر ردشده است. این تعداد شامل آزمون‌های همین اسکریپت است. با تعدادهای اجرای قبلی جمع نشود. اگر شکست خورد، ابتدا شمارهٔ نسخه، مسیر فایل و نام آزمون را ثبت کنید. اجرای اسکریپت دادهٔ محیطی یا توکن نمی‌خواهد.

## تغییرات نسبت به 7b1a69784e

| کامیت | تغییر و محدودیت |
|---|---|
| [eeac96ba](https://github.com/mrnikiemami-code/crm-platform/commit/eeac96ba7af2159f596fba9a148d52f34886ddb9) | در SentryInitEffect ایمیل از setUser حذف شد. getLocalReportingOptions مبدأ دقیق رهگیری و گزینه‌های fetch را تعیین می‌کند. درخواست POST محلی موفق بود و در آزمایش ۳۰۷، سرور دوم صفر درخواست دریافت کرد. این آزمایش از fetch خود Node استفاده می‌کند. |
| [183c1e69](https://github.com/mrnikiemami-code/crm-platform/commit/183c1e69bcc78104b73dfd318726e903b1e87130) | applyWorkspaceSentryFields فقط برای کلاینت فعال با DSN محلی و tunnel مجاز شناسه ثبت می‌کند. فراخوانی‌ها با جایگزین آزمایشی SDK ثبت شدند. |
| [0e91a5d1](https://github.com/mrnikiemami-code/crm-platform/commit/0e91a5d174b2339355fe9955cc26d1f927121868) | getRegistryWebsiteUrl لینک‌های ممنوع، نامعتبر و دارای اطلاعات ورود را کنار می‌گذارد. خطای دریافت فهرست نشانی رجیستری یا متن خام خطای انتقال را ثبت نمی‌کند. مقصد نهایی پس از کلیک مرورگر بررسی نشده است. |

## آزمون واقعی SDK و رفع اشکال چرخهٔ عمر

در [fa503621](https://github.com/mrnikiemami-code/crm-platform/commit/fa50362173d56fd36c98cb26d7d92e485105b514) تست و اصلاح با هم ثبت شدند. قبل از اصلاح، پس از حذف DSN شمار درخواست‌های محلی از ۳ به ۴ رسید. اکنون هنگام تغییر تنظیمات یا خروج مؤلفه، مسیر ارسال قبلی بسته، هویت پاک و کلاینت متوقف می‌شود. ارسال رویداد به پروژهٔ محلی جدید دوباره ممکن است. برای جلوگیری از استفادهٔ مجدد از نشست قدیمی، Replay پس از توقف تا بارگذاری مجدد صفحه خاموش می‌ماند. این کنترل درخواست قبلاً تحویل‌شده به شبکه را پس نمی‌گیرد.

روی نسخهٔ دریافت‌شده از GitHub، دو تست با Node 24.24.0 و Chromium 143.0.7499.0 موفق شدند. نسخه‌های Sentry از yarn.lock گرفته شد. تست مرورگر خود SentryInitEffect را با React و SDK واقعی و state مصنوعی اجرا می‌کند. سرور تابع applyWorkspaceSentryFields را با SDK واقعی و بدون integrationهای پیش‌فرض می‌آزماید. گیرنده‌ها فقط روی 127.0.0.1 هستند. دریافت رویداد سرور با شناسه‌های آزمایشی، نبود ایمیل و کوکی در نمونهٔ مرورگر، تغییر کاربر، خروج، توقف پس از حذف یا رد DSN، تغییر پروژه، فعال‌سازی دوباره و عدم انتقال ۳۰۷ به گیرندهٔ دوم تأیید شدند. تست ۱۹‌تایی قبلی نیز موفق بود. typecheck محدود با تعریف آزمایشی نوع state و نوع واقعی SDK موفق شد.

برای تکرار از ریشهٔ مخزن در Linux با مسیر فایل اجرایی Chromium در CHROMIUM_PATH اجرا کنید. نصب بسته‌ها فقط در پوشهٔ موقت انجام می‌شود. از محیط آزمایشی بدون اسرار استفاده کنید.

```bash
(
  set -eu
  : "${CHROMIUM_PATH:?Set the absolute Chromium executable path}"
  export CHROMIUM_PATH
  repo="$PWD"
  test "$(git branch --show-current)" = audit/issue-6-record-access-7fb3f3b98e3
  git merge-base --is-ancestor fa50362173d56fd36c98cb26d7d92e485105b514 HEAD
  work=$(mktemp -d)
  cp scripts/check-sentry-sdk.mjs "$work/"
  cd "$work"
  npm install --ignore-scripts --no-audit --no-fund @sentry/node@10.73.0 @sentry/react@10.59.0 react@19.2.4 react-dom@19.2.4 esbuild@0.28.1 playwright-core@1.58.2
  node check-sentry-sdk.mjs "$repo"
)
```

## مهاجرت کلید جست‌وجوی کاتالوگ

مبنای این مرحله `76e99ded7c` است. بررسی درخت و ۲۸ فایل package.json در examples، fixtures، internal و public نشان داد ۲۱ فایل از کلید قدیمی استفاده می‌کنند (۳ نمونه، ۶ داخلی، ۱۲ عمومی). همهٔ ۲۱ ردیف همان کلید را با `crm-app` عوض کردند. مقایسهٔ JSON قبل و بعد برای هر ۲۱ فایل نشان داد نام، نسخه، وابستگی، engine، مجوز، شناسه و سایر فیلدهای manifest تغییری ندارند. هیچ بسته‌ای publish نشده و هیچ registry یا دادهٔ مشتری تغییر نکرده است.

پیش‌فرض جدید `APP_REGISTRY_SEARCH_KEYWORD=crm-app` فقط یک keyword معتبر در تنظیم محیط است. MarketplaceService آن را هنگام هر sync کاتالوگ می‌خواند؛ تابع buildRegistrySearchUrl مسیر رجیستری دارای prefix را حفظ، پارامترهای جست‌وجو را encode و URL دارای نام کاربری/رمز یا scheme غیر HTTP(S) را رد می‌کند. ارسال خودکار کلید قبلی یا جست‌وجوی دوم وجود ندارد. اگر رجیستری قدیمی هنوز مهاجرت نکرده باشد، مالک نصب می‌تواند **موقت و آگاهانه** `APP_REGISTRY_SEARCH_KEYWORD=twenty-app` را در محیط همان سرور تنظیم کند؛ این حالت COMPATIBILITY است، نه پذیرش حذف برند. مقصدهای APP_REGISTRY_URL و APP_REGISTRY_CDN_URL در این commit عوض نشده‌اند.

```bash
node --test scripts/check-registry-catalog.test.mjs
```

چهار آزمون روی Node 24.24.0 و سورس دریافت‌شده از GitHub موفق شدند. تست گیرندهٔ loopback با ۲۱ manifest واقعی و یک بستهٔ نامرتبط، برابری جفت نام/نسخه، پنج صفحه، نبود Authorization و عدم ورود بستهٔ نامرتبط را در مدل مهاجرت ایندکس تأیید کرد. آزمون اعتبارسنجی مسیر و URL نامجاز نیز موفق بود. تست جدید بدون نصب dependency اجرا می‌شود؛ سرویس کامل Nest، Zod، Axios و پراکسی واقعی در این چهار آزمون اجرا نشده است. اسکریپت check-registry-privacy.mjs نیز برای حالت پیش‌فرض و legacy صریح گسترش یافت؛ اجرای آن با وابستگی‌های واقعی باز است.

**شرط ادغام و انتشار:** پیش از قطع حالت سازگاری، از ایندکس رجیستری محلی مجاز، خروجی نام/نسخه و شناسهٔ manifest برنامه‌های مورد نیاز را در دو حالت مقایسه کنید. فقط بسته‌های مجاز نصب را با کلید جدید و طبق فرایند نسخه‌گذاری/ایندکس همان رجیستری عرضه کنید؛ metadata نسخهٔ منتشرشدهٔ دیگران را دستکاری نکنید. اختلاف کاتالوگ یا نبود رجیستری محلی مانع پذیرش است. هیچ تنظیمی روی شاخهٔ کلاد یا محیط استقرار توسط معمار تغییر نمی‌کند.

## کنترل پراکسی محیطی

مبنای این اصلاح `1a7b2544` است. کنترل قبلی SecureHttpClientService فقط proxy صریح و مقصد درخواست/redirect را می‌دید. در مسیرهایی که کتابخانه از متغیرهای محیطی استفاده می‌کند، به‌ویژه safe mode خاموش، این کنترل کافی نبود. اکنون در هر درخواست و بررسی redirect، تنظیمات HTTP_PROXY، HTTPS_PROXY، ALL_PROXY و شکل‌های NPM_CONFIG_* و حروف کوچک قبل از dispatch اعتبارسنجی می‌شوند. پراکسی مجاز محلی باقی می‌ماند. تنظیم پراکسی ممنوع خطای پیکربندی است حتی اگر NO_PROXY یا proxy:false برای آن درخواست انتخاب شده باشد. این رفتار عمداً fail closed است تا به جزئیات انتخاب پراکسی کتابخانه و Agent وابسته نباشد؛ در صورت خطا، تنظیم ممنوع را با تنظیم مجاز حذف یا اصلاح کنید. URL خام پراکسی در خطا ثبت نمی‌شود.

```bash
node --test scripts/check-outbound-proxy.test.mjs
```

۵ آزمون مستقل روی Node 24.24.0 موفق شدند: ۱۲ نام متغیر محیطی در چهار شکل مقصد ممنوع، نمونه‌های مجاز، تنظیم shadowed و NO_PROXY، خطای URL بدون افشای اطلاعات ورود، و گیرندهٔ محلی با صفر درخواست در حالت رد و یک درخواست در حالت مجاز. تست Jest در هر دو وضعیت safe mode و هر دو نوع HTTP client اضافه شد. آزمون مستقل تابع اصلی سیاست را با HTTP آزمایشی Node اجرا کرد، نه Axios یا Nest. اجرای Jest و مسیر واقعی پراکسی مجاز با SecureHttpClientService پس از نصب وابستگی‌ها همچنان باز است. وجود پراکسی مجاز جایگزین سیاست DNS و کنترل مقصد در خود پراکسی نیست.

## همسان‌سازی HTTP رجیستری و آزمون پراکسی واقعی

در بازبینی پس از `e7b2e597` مشخص شد metadata و دانلود tarball از User-Agent پیش‌فرض Axios استفاده می‌کنند. اکنون MarketplaceService و ApplicationPackageFetcherService از getRegistryHttpClientOptions مشترک با User-Agent برابر CRM-Marketplace و maxRedirects برابر صفر استفاده می‌کنند. هدر Authorization فقط برای درخواست metadata دارای توکن یا دانلود از origin رجیستری در همان درخواست تنظیم می‌شود. گزینه‌های پیش‌فرض مشترک توکن ندارند و در هر فراخوانی نمونهٔ جدا ساخته می‌شود.

```bash
node --test scripts/check-registry-catalog.test.mjs
node --test scripts/check-outbound-proxy.test.mjs
```

روی سورس منتخب و Node 24.24.0 پنج آزمون کاتالوگ (شامل آزمون جدید گزینه‌های مشترک و اتصال هر دو سرویس به آن) و پنج آزمون کنترل پراکسی موفق‌اند. برای بررسی واقعی شبکه، check-registry-privacy.mjs اکنون SecureHttpClientService و Agentهای اصلی را با Axios واقعی وارد می‌کند؛ چهار ترکیب safe mode روشن/خاموش و مستقیم/پراکسی loopback را پوشش می‌دهد. پراکسی تست فقط به سه origin مصنوعی محلی forward می‌کند، User-Agent تمام درخواست‌ها را کنترل می‌کند و در حالت پراکسی ممنوع تعداد درخواست‌ها نباید افزایش یابد. فرمان نصب و اجرا در [HANDOFF-V01](./HANDOFF-V01.md) به‌روز شده است. بررسی syntax اسکریپت و parsing فایل‌های TypeScript موفق شد؛ اجرای واقعی این اسکریپت در این محیط به دلیل نبود esbuild و وابستگی‌های نصب‌شده انجام نشد. نتیجهٔ موفق برای چهار ترکیب گزارش نشده است. پراکسی واقعی مجاز باید مورد اعتماد نصب باشد؛ HTTP آزمایشی loopback مدرک محرمانه بودن توکن در پراکسی تولید نیست.

## اعتبارسنجی مشترک URL و محدود کردن توکن به مسیر رجیستری

مبنای این مرحله `5759a348` است. در ۹۱ فایل TypeScript غیرآزمون از چهار حوزهٔ marketplace، package، registration و registration-variable، مصرف‌کنندگان مستقیم URL رجیستری/CDN بررسی شدند. سازنده‌های search، metadata و CDN اکنون از اعتبارسنج مشترک registry-url.util استفاده می‌کنند. نشانی پایه باید HTTP(S)، بدون userinfo، query یا fragment و خارج از فهرست مقصد ممنوع باشد. prefix نصب حفظ می‌شود. نام scoped در metadata به‌شکل یک segment و در CDN به‌شکل مسیر scope/name باقی می‌ماند. مسیر نسبی asset با encoding هر segment ساخته می‌شود؛ traversal، separator مبهم و URL جایگزین پذیرفته نمی‌شود.

در دانلود tarball، origin و مرز prefix هر دو ملاک هستند؛ query امضاشدهٔ URL دانلود مجاز حفظ می‌شود. اگر CDN و رجیستری یک origin داشته باشند، فقط مسیر رجیستری خارج از هر احتمال تطبیق CDN توکن می‌گیرد. برای baseهای هم‌پوشان یا یکسان، CDN اولویت عدم ارسال توکن دارد. نصب‌هایی که registry/CDN را با مسیرهای مبهم یا مشترک پیکربندی کرده‌اند باید پیش از انتشار مسیرهای مجاز را تفکیک کنند. مسیر tarball خارج از prefix قبلاً ممکن بود مجاز باشد؛ اکنون عمداً رد می‌شود. URL/متن خام خطا در لاگ مسیر CDN و دانلود ثبت نمی‌شود.

ApplicationRegistrationAssetUrlService فایل ذخیره‌شدهٔ داخلی را بدون تغییر بازمی‌گرداند؛ برای asset رجیستری یا URL مطلق HTTP(S)، نشانی ممنوع/نامعتبر را به null تبدیل می‌کند تا یک لوگوی نامعتبر تمام کاتالوگ را از کار نیندازد. لینک HTTP(S) معتبر غیرممنوع هنوز مجاز است و مقصد بعد از redirect مرورگر در این مرحله آزموده نشده. هیچ دادهٔ ذخیره‌شده، شناسه، نسخه یا تنظیم نصب تغییر نکرده است.

```bash
node --test scripts/check-registry-catalog.test.mjs scripts/check-registry-urls.test.mjs
```

۱۲ آزمون مستقل روی Node 24.24.0 (۵ قبلی کاتالوگ و ۷ جدید URL) موفق شدند. گیرندهٔ محلی چهار درخواست مجاز را دریافت کرد؛ درخواست ردشده صفر بار و توکن CDN هم‌مبدأ صفر بار ثبت شد. خود توابع اصلی URL با Node اجرا شدند، نه Nest، Axios یا مرورگر. Jest برای ساخت URL لوگو/گالری و سناریوهای پایه و CDN هم‌مبدأ در check-registry-privacy.mjs اضافه شده‌اند؛ parsing و syntax موفق، اجرای Jest و Axios واقعی همچنان باز است.

**مسیر کشف‌شدهٔ Claim:** در مبنای `366ab106` درخواست‌های latest version، provenance attestations و GitHub ownership از Axios مستقیم و User-Agent قدیمی استفاده می‌کردند. اصلاح این مسیر در بخش بعد ثبت شده است.

## انتقال Claim به سیاست مشترک HTTP

مبنای این مرحله `366ab106` است. در ApplicationRegistrationClaimService هر پنج فراخوانی HTTP (latest رجیستری، attestations، تبادل کد GitHub، identity و عضویت سازمان) اکنون از SecureHttpClientService با گزینه‌های مشترک CRM-Marketplace، maxRedirects صفر و timeout ۱۰ ثانیه استفاده می‌کنند. ماژول registration وابستگی SecureHttpClientModule را وارد می‌کند. URL attestations با buildRegistryAttestationUrl از prefix مجاز و نام scope با slash رمزگذاری‌شده ساخته می‌شود؛ latest از سازندهٔ مشترک metadata استفاده می‌کند. خطای انتقال خام در log ثبت نمی‌شود.

کد و client_secret فقط به endpoint ثابت GitHub OAuth، و Bearer فقط به API ثابت GitHub برای بررسی حساب و عضویت ارسال می‌شود؛ درخواست‌های registry Claim توکن OAuth ندارند. مسیر عمومی authorize در مرورگر همچنان GitHub و scope همان read:org است. رد redirect در مسیر OAuth برای جلوگیری از ارسال دوبارهٔ اطلاعات ورود عمدی است. شش متد buildGithubAuthorizationUrl، verifyClaimState، completeGithubClaim، assertStateNonceMatches، assertClaimable و extractProvenanceRepositoryUrl دقیقاً با مبنا برابرند؛ شرط حسابِ ناشر یا عضویت فعال با نقش admin نیز باقی مانده و هیچ تغییر داده یا مجوز انجام نشد.

```bash
node --test scripts/check-registry-catalog.test.mjs scripts/check-registry-urls.test.mjs scripts/check-claim-transport.test.mjs
```

۱۷ آزمون مستقل با Node 24.24.0 موفق شدند (۵ جدید Claim و ۱۲ قبلی). تست جدید URL معتبر/ممنوع، prefix، User-Agent، اتصال پنج فراخوانی به کلاینت مشترک و گیرندهٔ loopback را بررسی می‌کند. گیرندهٔ آزمایشی رجیستری هدر Authorization دریافت نکرد و پاسخ redirect در تست fetch به گیرندهٔ دوم نرسید. این اجرای محدود خود Nest/Axios/Zod یا OAuth را اجرا نمی‌کند.

آزمون واحد application-registration-claim.service.spec.ts با دادهٔ مصنوعی برای latest و provenance، مالک مستقیم، مدیر فعال، عضویت نامعتبر، nonce نامعتبر، URL نامعتبر، خطای ۴۰۴ و خطای OAuth اضافه شد. آزمون integration موجود application-registration-claim-state-binding.integration-spec.ts نیز User-Agent، مرز توکن رجیستری/گیت‌هاب و عدم انتقال secret/code در redirect ۳۰۷ را کنترل می‌کند. parsing موفق بود؛ Jest و integration با وابستگی‌های واقعی هنوز اجرا نشده‌اند. هیچ تماس واقعی GitHub یا npm و هیچ پایگاه داده‌ای در این مرحله استفاده نشد.

**نقطهٔ ادامهٔ سورس:** مسیر خروجی MarketplaceQueryService و MarketplaceCatalogCacheProviderService را با ApplicationRegistrationService و manifest ذخیره‌شده تطبیق دهید. websiteUrl، issueReportUrl و URLهای تصویری ممنوع در خروجی query/cache بررسی شوند. URLهای قراردادی termsUrl طبق L01 و سند مصوب مالک تعیین تکلیف شوند؛ محتوای کاربر، شرایط پذیرش و تاریخچه بازنویسی نشوند. پیش از تغییر فیلد عمومی، مصرف‌کنندگان فرانت را بررسی و fixture دادهٔ قبلی/جدید اضافه کنید.

## پالایش لینک‌های نمایشی کاتالوگ و Manifest قدیمی

مبنای سورس این مرحله `e18dd985` است؛ تغییرات روی `1f250ee7` ثبت می‌شوند و دو کامیت مستقل [شواهد پراکسی](./PROXY-REGRESSION.md) و [مقایسه کاتالوگ](./CATALOG-PARITY.md) بدون تغییر حفظ شده‌اند. ۱۴۷ فایل مصرف‌کننده در Marketplace، صفحات تنظیمات اپلیکیشن و Marketplace وب‌سایت بررسی شدند. هر دو resolver عمومی و احراز هویت‌شده به MarketplaceQueryService متصل‌اند. نمای قدیمی JSON از manifest برای نمایش objects و roles هنوز مصرف می‌شود؛ حذف کل آن باعث اختلال نمایش مجوزها می‌شود.

در خروجی جزئیات، websiteUrl و issueReportUrl فقط HTTP(S) بدون اطلاعات ورود و خارج از مقصدهای ممنوع هستند؛ namespace دقیق twentyhq در GitHub، raw، codeload و API نیز برای **لینک نمایشی** پذیرفته نمی‌شود. نام‌های مشابه یا repoهای مستقل و لینک معتبر رجیستری بسته حفظ می‌شوند. اولویت فیلد ثبت‌شده نسبت به manifest مانند قبل است؛ اگر مقدار صریح ممنوع باشد، لینک حذف می‌شود و به مقدار قدیمی دیگری تغییر نمی‌کند. emailSupport فقط به‌شکل آدرس مستقیم (نه URL یا query) و خارج از دامنه‌های ممنوع برگردانده می‌شود.

خروجی legacy manifest یک projection غیرمخرب از فیلدهای نمایشی application است. لوگو، گالری و اسکرین‌شات مطلق ممنوع کنار گذاشته می‌شوند؛ مسیر نسبی معتبر بسته حفظ می‌شود. نقش‌ها، objects، fields، شناسه‌ها، نام بسته، متن توسعه‌دهنده، billing و termsUrl بازنویسی نشده‌اند. فایل ذخیره‌شدهٔ داخلی همچنان از route CRM سرو می‌شود. AssetUrlService برای لینک مستقیم و CDN از فیلتر نمایشی استفاده می‌کند. findManyMarketplaceApps لوگوی موجود در کش قدیمی را نیز هنگام خواندن فیلتر می‌کند و ترتیب، vetting و دادهٔ cache را تغییر نمی‌دهد. نه نصب/دانلود بسته و نه OAuth/مالکیت، schema، دادهٔ ذخیره‌شده یا شاخهٔ کلاد تغییر کرده‌اند.

```bash
node --test scripts/check-marketplace-display-links.test.mjs scripts/check-registry-catalog.test.mjs scripts/check-registry-urls.test.mjs scripts/check-claim-transport.test.mjs
```

۲۷ آزمون مستقل روی Node 24.24.0 (۱۰ جدید و ۱۷ قبلی) موفق شدند. تست جدید سیاست دامنه، namespace دقیق GitHub، حفظ repoهای مستقل، مسیرهای کش و manifest قدیمی، دادهٔ immutable و لینک‌های حقوقی را کنترل می‌کند. Jest جدید marketplace-query.service.spec.ts و تکمیل application-registration-asset-url.service.spec.ts برای خود سرویس‌ها در checkout کامل آماده‌اند؛ Jest و typecheck/build وابسته به ابزار پروژه در این محیط اجرا نشده‌اند. این فیلتر مقصد مستقیم لینک را می‌سنجد، نه مقصد مرورگر پس از redirect.

**نقطهٔ ادامهٔ سورس:** لینک‌های قابل کلیک داخل aboutDescription/Markdown در صفحهٔ Marketplace و لینک‌های نمایشی صفحهٔ اپ نصب‌شده را بررسی کنید. فیلتر Markdown فقط با opt-in در مسیر Marketplace اعمال شود؛ متن کاربر، renderer عمومی چت، نام بسته‌ها و attribution حقوقی تغییر نکنند. URL قراردادی termsUrl طبق L01 به تصمیم مصوب مالک وابسته است و نباید پنهان یا با متن غیرمصوب جایگزین شود. پس از آن شواهد آزمایش واقعی و سایر موارد باز نقشه تکمیل شوند.

## پالایش لینک Markdown و نمای اپلیکیشن نصب‌شده

مبنای تغییر `f1390b01` است. سیاست URL نمایشی اکنون در getMarketplaceDisplayLinks.ts در twenty-shared متمرکز است؛ getRegistryWebsiteUrl (با fallback صفحهٔ بسته)، خروجی legacy manifest و فیلتر فرانت از یک سیاست استفاده می‌کنند. exportهای barrel مربوطه هم اضافه شده‌اند. isBlockedOutboundHost و اعتبارسنجی transport/registry/CDN تغییر نکرده‌اند.

LazyMarkdownRenderer یک callback اختیاری برای تبدیل href پس از defaultUrlTransform کتابخانهٔ Markdown دارد. فقط SettingsApplicationDetailAboutTab این callback را فعال می‌کند؛ متن و label حتی برای لینک ممنوع باقی می‌مانند و href حذف می‌شود. تصویر در Markdown همچنان غیرفعال است. لینک HTTP(S) مستقل، مسیر داخلی و mailto مستقیم مجاز حفظ می‌شود؛ mailto دارای query/گیرندهٔ اضافه، URL مبهم و مقصد upstream رد می‌شود. لینک قراردادی صریح termsUrl در sidebar و دقیقاً همان URL در Markdown حفظ می‌شوند؛ سایر لینک‌ها با همان سیاست display سنجیده می‌شوند. چت و سایر مصرف‌کنندگان بدون opt-in رفتار قبلی دارند. نام، متن و attribution توسعه‌دهنده، اسناد حقوقی و اطلاعات ذخیره‌شده تغییر نکرده‌اند.

Sidebar سندهای قدیمی را دوباره در لحظهٔ نمایش بررسی می‌کند. دربارهٔ اپلیکیشن، تصاویر گالری قدیمی پیش از render و lightbox فیلتر می‌شوند. در صفحهٔ اپ نصب‌شده اولین تصویر مجاز انتخاب و در صورت نبود آن fallback محلی استاندارد/سفارشی حفظ می‌شود. AppChip سیاست را **بعد از انتخاب لوگوی صریح یا fallback اپ نصب‌شده و resolve مسیر** اعمال می‌کند؛ صفحهٔ registration نیز از همین helper استفاده می‌کند. فایل محلی، تصویر معتبر مستقل، preview محلی data/blob و empty-image موجود حفظ می‌شوند. این تغییر عمومی‌سازی سیاست برای لوگوی اپلیکیشن است نه تصاویر کاربران/رکوردها. لینک‌های Terms / Privacy، نام بسته و لینک npm معتبر دست‌نخورده‌اند. مالکیت، permission، upgrade، نصب، دادهٔ workspace و شاخهٔ کلاد تغییر نکرده‌اند.

```bash
node --test scripts/check-marketplace-display-links.test.mjs scripts/check-registry-catalog.test.mjs scripts/check-registry-urls.test.mjs scripts/check-claim-transport.test.mjs scripts/compare-crm-catalogs.test.mjs
node scripts/check-reporting-privacy.mjs
```

در Node 24.24.0، ۴۶ آزمون مستقل (۱۶ آزمون نمایش، ۱۷ رجیستری/Claim و ۱۳ برابری کاتالوگ) و ۱۹ آزمون reporting، مجموعاً ۶۵ آزمون، موفق شدند. شش تست جدید سیاست Markdown، استثنای محدود termsUrl، اشتراک سیاست و resolve واقعی لوگو را با config/guard مصنوعی بررسی می‌کنند. loader تست reporting و fixture رجیستری به export مشترک وصل شده‌اند. syntax اسکریپت رجیستری تأیید شد؛ اجرای Axios/Nest واقعی در این محیط انجام نشد. آزمون‌های React برای About tab، AppChip logo resolver و opt-in renderer ثبت شده‌اند. تست renderer مرز URL transform را mock کرده و parser واقعی را اجرا نمی‌کند؛ Jest، مرورگر واقعی، lint/typecheck و build کامل نیز به checkout و وابستگی‌های پروژه نیاز دارند و هنوز تأیید نشده‌اند. معیار تکمیل شامل render واقعی [لینک مستقیم، autolink، reference link، متن بدون لینک] و عدم بارگیری تصویر upstream پس از refresh با cache قدیمی است. فیلتر مقصد مستقیم است و redirect مرورگر مرحلهٔ دیگری است.

**نقطهٔ ادامهٔ سورس:** Marketplace عمومی وب‌سایت را جداگانه بررسی کنید: `packages/twenty-website/src/apps-marketplace/AppDetail.tsx` هنوز متن «Vetted by Twenty» و «Install on Twenty» دارد؛ AppCard و build-app-install-url و fetch مسیر کاتالوگ را در کنار سیاست URL و کاتالوگ ترجمه بررسی کنید. متن vetted باید بدون تغییر ادعای واقعی vetting و بدون ساخت هویت/گواهی ساختگی اصلاح شود. مسیر نصب باید فقط به instance تأییدشده هدایت شود. سپس مرورگر ایزوله و regression کامل، I01/شواهد باقی‌ماندهٔ PLAN و L01 را تکمیل کنید.

## Marketplace عمومی وب‌سایت و مقصد نصب

مبنای تغییر `e2a78127` است. در وب‌سایت، دو default قدیمی برای API کاتالوگ و لینک نصب حذف شده‌اند. اپراتور باید `CRM_MARKETPLACE_API_URL` (base پیش از /metadata) و `CRM_APP_BASE_URL` (base مرورگر پیش از /?returnToPath) را برای یک نصب CRM معتبر تنظیم کند. prefix حفظ می‌شود. نام‌های قبلی TWENTY_MARKETPLACE_API_URL و TWENTY_APP_BASE_URL فقط در نبود کلید جدید alias مهاجرت هستند؛ مقدار خالی یا ممنوع در کلید جدید به مقدار قدیمی fallback نمی‌کند. base نامعتبر، userinfo، query/fragment، traversal و separator مبهم رد می‌شوند. HTTP صریح برای آزمایش و نصب کنترل‌شده باقی است؛ در انتشار از HTTPS استفاده شود. اعتبار پیکربندی مجوز دسترسی شبکه یا تأیید مالکیت دامنه نیست.

GraphQL فقط در سرور به endpoint تنظیم‌شده با redirect:error درخواست POST می‌فرستد؛ توکن یا دادهٔ مشتری به آن افزوده نمی‌شود و متن خام خطا/پاسخ log نمی‌شود. در نبود API معتبر فهرست خالی است. لینک نصب نیز **در سرور** از UUID واقعی registration ساخته و به card/detail می‌رسد؛ client env/default ندارد. در نبود مقصد معتبر دکمهٔ Install نمایش داده نمی‌شود ولی جزئیات قابل مشاهده است. returnToPath، UUID، نام بسته، دسته، author و isVetted حفظ شده‌اند. اگر شناسهٔ جزئیات با catalog برابر نباشد فقط fallback همان رکورد فهرست نمایش داده می‌شود. تصاویر و سایت توسعه‌دهنده در پاسخ و مرز نمایش با سیاست مشترک بررسی می‌شوند؛ data ذخیره‌شده، permission و عملیات نصب تغییر نکرده‌اند.

Header، AppDetail، metadata و ورودی Apps منو از متن‌های ترجمه‌شدهٔ خنثی موجود استفاده می‌کنند؛ ادعای «همهٔ برنامه‌ها توسط فروشنده ساخته و نگهداری می‌شوند» حذف شد. badge صرفاً وقتی isVetted=true است نشان داده می‌شود و هویت بازبین جدیدی جعل نمی‌شود. در هر ۱۴ کاتالوگ runtime وب‌سایت حضور و نبود نام Twenty در شش کلید مورد استفاده (Apps، Marketplace، Install، Vetted apps for your workspace، No apps... و Extend your CRM) بررسی شد؛ هیچ hash/فایل تولیدشده دستی تغییر نکرد. metadata و breadcrumb این دو route فقط با `NEXT_PUBLIC_WEBSITE_URL` صریح و معتبر canonical تولید می‌کنند؛ بدون آن noindex و بدون canonical/OG فروشنده هستند. دو route دیگر getCommunityStats را فراخوانی نمی‌کنند. دامنه‌های اثبات‌شدهٔ dev/preview (`twenty-main.com` و `twentyhq.workers.dev` طبق wrangler.jsonc) به سیاست مشترک host اضافه شدند.

```bash
node --test scripts/check-website-marketplace.test.mjs scripts/check-marketplace-display-links.test.mjs scripts/check-registry-catalog.test.mjs scripts/check-registry-urls.test.mjs scripts/check-claim-transport.test.mjs scripts/compare-crm-catalogs.test.mjs
node scripts/check-reporting-privacy.mjs
```

۵۶ آزمون مستقل (۱۰ جدید وب‌سایت و ۴۶ قبلی) و ۲۱ آزمون reporting (دو دامنهٔ جدید) در Node 24.24.0 موفق شدند؛ مجموع ۷۷. تست receiver محلی واقعی دریافت POST با prefix، نبود Authorization، صفر درخواست پس از redirect ۳۰۷، عدم ثبت متن خطای خام، نبود درخواست هنگام تنظیم ممنوع و ثابت ماندن شناسهٔ نصب و vetting را کنترل می‌کند. تست metadata با fixture locale و تست resolver با server-only fixture اجرا شده‌اند، نه Next/Cloudflare/Vite واقعی. آزمون React marketplace-display.test.tsx برای render کارت، وضعیت دکمه، badge و تصاویر آماده است ولی Jest، استخراج/کامپایل کامل ترجمه، typecheck، مرورگر و Build واقعی در این محیط انجام نشده‌اند. از این مرحله به بعد سایت بدون تنظیم API و app base کاتالوگ/نصب ندارد؛ پیش از انتشار مقادیر نصب متعلق به مالک را در محیط کلاد تنظیم و رفتار پس از merge را بررسی کنید. هیچ deployment یا متغیر واقعی محیط تغییر نکرده است.

**نقطهٔ ادامهٔ سورس:** این commit دامنهٔ Marketplace و routeهای آن را پوشش می‌دهد، نه کل سایت. پوستهٔ مشترک هنوز `SITE_URLS`، لوگوی Menu/Footer، CTA ورود، لینک‌های اجتماعی، `getCommunityStats` در سایر صفحات، canonical عمومی، image remotePatterns، redirects و hostnameهای deployment قدیمی دارد. ابتدا مسیرهای منطقی Menu/MenuDrawer/Footer و getCommunityStats را به مقصدهای صریح همان نصب متصل کنید و لینک/شمارندهٔ غیرمجاز را در نبود config پنهان کنید. سپس SEO/redirect و دارایی تصویری مشترک V01 و I01 را بازبینی کنید. مسیرهای حقوقی L01 و attribution تنها طبق سند مصوب مالک تعیین تکلیف شوند. شاخهٔ کلاد را ادغام یا deploy نکنید؛ فقط تغییرات مستقل شاخهٔ معمار.

## پوستهٔ مشترک وب‌سایت و community (مرحلهٔ مستقل)

مبنای تغییر `3d54a4d8` است؛ commit مستقل گالری Marketplace در همان شاخه حفظ شد. Menu (دسکتاپ/موبایل)، Footer و ContactCalModalRoot اکنون از تنظیم صریح نصب استفاده می‌کنند. لوگوی سربرگ و فوتر همان فایل `crm.svg` مصوب فرانت است؛ previewهای تصویری قدیمی dropdown تا بازبینی V01 از نمایش حذف شده‌اند. مسیرهای داخلی /why-twenty، /partners، /releases و /apps برای جلوگیری از شکست لینک‌ها حفظ شده‌اند و محتوای صفحه‌ها در این مرحله تغییر نکرده است. اعلان copyright موجود و مسیرهای Privacy Policy / Terms دست‌نخورده‌اند؛ Trust Center فقط با URL مصوب مالک نمایش داده می‌شود، بدون ادعای گواهی جدید.

- `CRM_APP_BASE_URL` و alias محدود قبلی همان سیاست Marketplace را دارند. /welcome با prefix نصب ساخته می‌شود؛ در نبود مقصد مجاز، CTA منو، drawer و فوتر نمایش داده نمی‌شود.
- `CRM_WEBSITE_USER_GUIDE_URL`، `CRM_WEBSITE_DEVELOPERS_URL`، `CRM_WEBSITE_GETTING_STARTED_URL`، `CRM_WEBSITE_GITHUB_URL`، `CRM_WEBSITE_DISCORD_URL`، `CRM_WEBSITE_LINKEDIN_URL`، `CRM_WEBSITE_X_URL` و `CRM_WEBSITE_TRUST_CENTER_URL` اختیاری و HTTPS هستند. مقصدهای upstream شناخته‌شده حتی با env صریح رد می‌شوند؛ مسیر/host و port سرویس‌های اجتماعی کنترل می‌شوند.
- `CRM_WEBSITE_CAL_FORM_URL` فقط فرم Cal.com با مسیر forms/UUID متعلق به نصب را می‌پذیرد؛ فرم قدیمی ممنوع است. modal تا کلیک کاربر mount نمی‌شود. بدون تنظیم، TalkToUsButton حذف و فراخوانی مستقیم hook بی‌اثر است. سایر فرم‌ها و Cal booking مرتبط با شرکا باید در مرحلهٔ بعد جداگانه بررسی شوند.
- getCommunityStats بدون GitHub/Discord صریح نه HTTP می‌زند نه cache می‌خواند/می‌نویسد. APIهای ثابت سرویس‌ها تنها از شناسهٔ معتبر تنظیم‌شده ساخته می‌شوند، redirect:error دارند؛ `CRM_GITHUB_STATS_TOKEN` تنها به GitHub ارسال می‌شود، GITHUB_STATS_TOKEN قبلی fallback ندارد. R2 cache با کلید v2 وابسته به ترکیب repo/invite و با ماسک فیلد provider غیرفعال جدا شده است؛ latest.json قدیمی خوانده یا حذف نمی‌شود. اطلاعات مالکیت، شمارندهٔ ساختگی، دستگاه کاربر یا دادهٔ کاری به درخواست اضافه نشده است.
- env.example و dev.vars.example کلیدهای خالی را مستند می‌کنند؛ config عمومی (نه توکن) از سرور به provider مشترک client می‌رسد. مقصدهای دیگر SITE_URLS و canonical عمومی هنوز باز هستند. هنگام merge/build کلاد، config مصوب را در محیط مربوطه تنظیم کنید؛ مسیرهایی که static render می‌شوند باید با config همان انتشار build شوند. هیچ config واقعی، cache واقعی، deploy، merge یا دادهٔ workspace تغییر نکرد.

```bash
node --test scripts/check-website-shell.test.mjs
```

۱۱ آزمون مستقل Node 24.24.0 موفق شدند: اجرای resolver واقعی، دادهٔ منو/فوتر با fixture ماکروی Lingui و icon، شبکهٔ mock شده و R2 مصنوعی، قطع تماس در فقدان config، scope توکن و redirect، جداسازی cache و حفظ لوگو/اعلان حقوقی/شرط mount در سورس. Jestهای community موجود به قرارداد cache جدید منتقل شده‌اند و تست عدم تماس افزوده شد. Jest، typecheck، ترجمهٔ واقعی Lingui، Next build و مرورگر اجرا نشده‌اند؛ اسکریپت مستقل TS/JSX را typecheck نمی‌کند و رندر React/Cal SDK ندارد. هیچ endpoint واقعی فراخوانی نشد.

**نقطهٔ ادامهٔ سورس:** مصرف‌کنندگان باقیماندهٔ SITE_URLS در محتوای صفحه‌ها و CTAها (به‌ویژه appWelcome، calBooking و مسیرهای Docs)، فرم معرفی شریک و SEO/canonical/redirect عمومی را بررسی کنید. FooterBackdrop (مدل محلی بررسی‌نشده) و سایر assetهای V01، برند/متن ترجمه‌شدهٔ صفحات و L01/I01 همچنان باز هستند. حقوق و attribution را دست نزنید؛ فقط مقصدهای متعلق به مالک مجاز باشند. این مرحله فقط پوسته و community است، نه پاک‌سازی کل وب‌سایت.

## SEO عمومی، redirect و CTA صفحات

مبنای تغییر `ffd8908c` است؛ پنج commit بعد از پوسته، از جمله N00، حفظ شدند. دامنهٔ این مرحله فقط وب‌سایت و سیاست URL عمومی آن است.

- getSiteUrl و Marketplace اکنون از origin صریح `NEXT_PUBLIC_WEBSITE_URL` و اعتبارسنجی مشترک استفاده می‌کنند. نبود یا نامعتبر بودن config باعث noindex، نبود canonical/hreflang/OG URL و JSON-LD، robots بدون sitemap با disallow همه و خروجی خالی sitemap می‌شود. هنگام تنظیم origin معتبر، متادیتای locale و sitemap فقط از همان origin ساخته می‌شوند. URL از Host header یا default فروشنده ساخته نمی‌شود. root locale layout در حالت بدون config به صفحات با metadata اختصاصی نیز noindex می‌دهد. این سیاست publication است، نه تضمین حذف ایندکس قبلی موتور جست‌وجو.
- OG image پیش‌فرض و handle قدیمی Twitter/X و نام قبلی site حذف شدند؛ ogImagePath برای سازگاری callsite باقی است اما دارایی‌های بررسی‌نشده منتشر نمی‌شوند. SEO عمومی متن خنثی دارد، بدون انتقال ادعای قیمت، رتبه و certification فروشنده. عنوان‌ها و متن حقوقی L01 حفظ شده‌اند. متن/عکس تاریخی customer story و release و دادهٔ اصلی صفحات بازنویسی نشده‌اند؛ FAQ schema به علت ادعاهای قدیمی تا بازبینی مالک موقتاً منتشر نمی‌شود (خود FAQ هنوز قابل مشاهده است).
- `CRM_WEBSITE_DOCS_BASE_URL` اختیاری و HTTPS است. در صورت معتبر بودن، redirectهای قدیمی /user-guide، /developers و /twenty-ui به base متعلق به مالک با ساختار قبلی منتقل می‌شوند. در نبود config، redirect خارجی ندارند. مقصد هم-origin (خطر loop) و path دارای syntax مبهم redirect رد می‌شوند. `CRM_WEBSITE_REDIRECT_WWW=true` صرفاً alias www همان origin HTTPS مصوب را با تطابق host دقیق فعال می‌کند؛ به‌صورت پیش‌فرض غیرفعال است. Redirectهای محلی locale، legal، partner و activation دست‌نخورده مانده‌اند. هیچ DNS یا دامنهٔ واقعی پیکربندی نشده است.
- CTAهای Home، FAQ، ProductHero و ProductSignoff، صفحات مشتری/مطالعهٔ موردی و Why و کارت‌های Pricing دیگر default فروشنده ندارند. مسیر ورود از appWelcome مشترک و self-host/license فقط از `CRM_WEBSITE_SELF_HOST_URL` و `CRM_WEBSITE_SELF_HOST_LICENSE_URL` خوانده می‌شود. در نبود مقصد، دکمهٔ لینک حذف می‌شود؛ هرگز به modal تماس با label نامربوط تبدیل نمی‌شود. CTA صریح contact همچنان تابع calLink مرحلهٔ قبل است. مقدار قیمت، feature و قراردادهای billing/checkout/permission دست‌نخورده‌اند.
- کلیدهای جدید در env.example و dev.vars.example ثبت شدند. متن جدید SEO و CTA برای استخراج Lingui با source fallback صریح ثبت شده تا در غیاب کلید ترجمه hash خام نمایش داده نشود؛ استخراج/ترجمه/compile تمام ۱۴ locale در checkout کامل پیش از انتشار ضروری است.

```bash
node --test scripts/check-website-seo.test.mjs scripts/check-website-shell.test.mjs scripts/check-website-marketplace.test.mjs
```

۳۳ آزمون مستقل در Node 24.24.0 موفق شدند (۱۲ جدید SEO/CTA، ۱۱ پوسته، ۱۰ Marketplace). تست‌ها resolverهای واقعی، مسیرهای sitemap/robots و داده‌های route و pricing، absence/invalid/accepted origin، جدایی canonical و www، عدم loop مستندات، حفظ قانون مسیرهای داخلی و حقوقی و fallback متن را بررسی کردند؛ Next metadata serialization، path-to-regexp واقعی، React، Lingui runtime کامل، Cloudflare، lint/typecheck و build اجرا نشده‌اند. تست‌های Marketplace با receiver loopback محلی اجرا شدند؛ ارتباط واقعی با Twenty یا سرویس ابری ایجاد نشد.

**نقطهٔ ادامهٔ سورس:** از `app/.well-known/api-catalog/route.ts`، فایل‌های discovery عمومی (از جمله MCP server card)، مصرف‌کنندگان باقی‌مانده `SITE_URLS`، API/booking شریک و webhookها شروع کنید؛ مسیر به endpoint صریح مالک اختصاص یابد، نه default یا credential قبلی. سپس پیکربندی legacy Cloudflare `wrangler.jsonc` / remotePatterns و دارایی‌های V01/I01، متن FAQ/قیمت/محتوای صفحات و L01 را بازبینی کنید. هنگام merge/build کلاد، origin و مقصدهای مصوب را تنظیم کنید؛ پیش‌نمایش/دامنهٔ واقعی هنوز تحت کنترل این تغییر نیست. هیچ شاخه‌ای جز معمار، داده، billing یا deployment تغییر نکرده است.

## شرط حفظ امکانات (F00 در نقشهٔ اجرایی)

طبق دستور مالک، حذف برند/مقصد Twenty نباید قابلیت نرم‌افزار را حذف کند. قرارداد F00 و F00-MCP و شواهد سورس در [PLAN.md](./PLAN.md) ثبت شدند. هر سرویس تنظیم‌شدهٔ معتبر با همان workflow و مجوزها باید کار کند؛ تنظیم مالک برای مسیرهای فاقد مقصد مستقل الزامی است. عدم config به معنی تکمیل قابلیت نیست.

در مرحلهٔ بعد اصلاح `app/.well-known/api-catalog/route.ts` و server card فقط در مرز هویت/discovery و انتخاب مقصد باشد، نه حذف endpoint `/mcp`، OAuth، scope، guard، فهرست یا اجرای ابزار. اجرای واقعی MCP و آزمون Workspace مجاز/غیرمجاز در حاصل merge هنوز باز و شرط G99 است. این commit صرفاً ثبت دستور مالک و گیت آزمون است و کد اجرایی تغییر نکرده است.

## اولین کار نفر بعد

طبق [N00 در برنامهٔ اجرایی](./PLAN.md)، ممنوعیت اختصاصی Twenty اولویت دارد. سرویس‌های تنظیم‌شده مجوز اضافه نمی‌خواهند. [تحویل N00](./HANDOFF-N00.md) را ببینید.

۱. در checkout کامل و محیط ایزوله، typecheck فرانت و سرور و Jest مرتبط با فایل‌های بالا را با ابزارهای موجود مخزن اجرا کنید. اسکریپت بالا TypeScript را بدون بررسی نوع بارگذاری می‌کند. React و SDK واقعی را اجرا نمی‌کند.

۲. در برنامهٔ یکپارچه، هدرهای رهگیری روی درخواست‌های عادی، رفتار هنگام تغییر سریع تنظیمات و وضعیت Replay پس از بارگذاری مجدد را با دادهٔ ساختگی بررسی کنید. اجرای کامل instrument.ts، تست مسیرهای واقعی کاربر و build هنوز باز است.

۳. **نقطهٔ ادامه N02:** ابتدا دو تست بدون وابستگی بالا را تکرار کنید. سپس اسکریپت گسترش‌یافته check-registry-privacy.mjs را با وابستگی‌های واقعی طبق [تحویل V01](./HANDOFF-V01.md) اجرا کنید؛ اکنون خود SecureHttpClientService و پراکسی loopback در اسکریپت حضور دارند. اعتبارسنجی مشترک URL پایهٔ metadata/CDN اکنون ثبت شده است. اصلاح سورس Claim و تست مستقل آن ثبت شد. **نقطهٔ شروع سورس بعدی** discovery عمومی/Well-Known، مقصدهای SITE_URLS باقی‌مانده، API و فرم/booking شرکا طبق آخرین بخش بالا است؛ پس از ادغام، آزمون واحد Claim و integration state-binding را با fixture رجیستری و GitHub مصنوعی اجرا کنید. برابری نتایج رجیستری محلی واقعی در حالت جدید قبل از انتشار و وضعیت مقصدهای npm/CDN در نصب همچنان باز است.

۴. شواهد اجرای N01 شامل DNS، HTTP Tool، Workflow، CalDAV و retry را طبق گزارش قبلی تکمیل کنید. سپس G00 را روی checkout کامل اجرا و موارد باز را در همین پوشه ثبت کنید. وضعیت G99 تا تکمیل شواهد و تأیید مالک باز می‌ماند.
