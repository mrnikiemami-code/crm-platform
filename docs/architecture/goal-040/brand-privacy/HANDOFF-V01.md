# تحویل V01 و آزمون رجیستری

شاخهٔ معمار `audit/issue-6-record-access-7fb3f3b98e3` است. این گزارش وضعیت سورس را ثبت می‌کند. استقرار، تغییر داده‌های مشتری و تغییر شاخهٔ توسعه انجام نشده است.

## آیکون‌های نصب

در [2b168079](https://github.com/mrnikiemami-code/crm-platform/commit/2b1680798be266e2a824589cc6e074b8e5cd598c) پس از مرور تصویری ۱۹۷ فایل در `packages/twenty-front/public/images`، نشان قبلی در ۱۱۲ آیکون با نام خنثی پیدا شد. همه از روی `public/crm.svg` موجود با اندازه و مسیر قبلی تولید شدند. در GitHub شناسهٔ هر ۱۱۲ فایل با نسخهٔ بازبینی‌شده برابر بود.

| پوشه | تعداد | نتیجه |
|---|---:|---|
| icons/android | ۶ | PNG نصب ۱۹۲ و ۵۱۲ در manifest اضافه شد |
| icons/ios | ۲۶ | آیکون لمسی HTML از PNG محلی ۱۸۰ استفاده می‌کند |
| icons/windows11 | ۸۰ | نشان در کاشی‌ها و صفحهٔ آغازین با حفظ نسبت تصویر قرار گرفت |

در [bb7bf6e3](https://github.com/mrnikiemami-code/crm-platform/commit/bb7bf6e33d2480cd4399ebe0b7eb1078c994a4dc) ارجاع AppConnectionHeader به /crm.svg منتقل و نسخهٔ تکراری integrations/twenty-logo.svg حذف شد. در مرور ۲۶ تصویر دیگر از سورس تنظیمات، دو تصویر API دارای آدرس قدیمی داخل پیکسل‌ها پیدا شدند. هر دو حذف شدند. صفحهٔ مشترک از mcp-cover-light.png و mcp-cover-dark.png موجود استفاده می‌کند. تنظیم مخفی بودن کاور و ویدیو بدون تغییر ماند.

در [d604a568](https://github.com/mrnikiemami-code/crm-platform/commit/d604a568fe0f13aff9c5d133bae7ea3f4ab0774a) منابع SVG ستاره به crm-star و crm-star-filled تغییر نام یافتند. دو export قدیمی IconTwentyStar و IconTwentyStarFilled برای سازگاری باقی ماندند. لوگوهای سرویس‌های مستقل، نشان‌های فضای کاری مشتری و فایل‌های پروژه‌های جانبی تغییر نکردند.

تست محدود React و SVGR در شش حالت اندازه و ضخامت موفق بود. در Chromium سربرگ با جایگزین آزمایشی وابستگی‌های ظاهری و دو کاور به صورت جدا بارگذاری شد. تصاویر قدیمی در این تست درخواست نشدند. بررسی خودکار در نسخهٔ منتخب ۲۳۴ فایل هیچ موردی گزارش نکرد. در نمونهٔ آزمایشی خروجی، افزودن یک ارجاع قدیمی و کاور API با نام تغییرکرده هر دو خطا را آشکار کرد. این اجرای محدود مدرک پذیرش build نیست.

## ادامهٔ تغییر نام ستاره‌ها

در [bdccd1d5](https://github.com/mrnikiemami-code/crm-platform/commit/bdccd1d5fde3bf0c13fefe3b2fce9c103caacf59) پیاده‌سازی به IconCrmStar و IconCrmStarFilled منتقل شد. RatingInput از نام جدید استفاده می‌کند. دو فایل قدیمی فقط همان مؤلفه‌ها را با نام قبلی دوباره صادر می‌کنند. در نسخهٔ آزمایشی شامل منابع ماژول icon، مولد generateBarrels.ts خروجی مبنا را بازتولید کرد و پس از تغییر، دو اجرای پیاپی خروجی یکسان داشتند. ۱۲ حالت رندر با React و SVGR و آزمون تعاملی فیلد امتیاز موفق بودند. بررسی فایل‌های منتخب ۲۹۳ فایل داشت. این تعداد کل مخزن نیست.

برای تکرار در محیط موقت از ریشهٔ checkout روی شاخهٔ معمار اجرا کنید. آزمون از فایل‌های اصلی RatingInput، SVG و خروجی‌های ستاره در index استفاده می‌کند. تم، استایل، ترجمه و تابع پاک‌کردن فیلد جایگزین آزمایشی دارند. بررسی شبکه محدود به همین صفحهٔ آزمایشی است.

```bash
(
  set -eu
  test "$(git branch --show-current)" = audit/issue-6-record-access-7fb3f3b98e3
  : "${CHROMIUM_PATH:?Set the absolute Chromium executable path}"
  export CHROMIUM_PATH
  repo="$PWD"
  work=$(mktemp -d)
  cp scripts/check-crm-rating.cjs "$work/"
  cd "$work"
  npm install --ignore-scripts --no-audit --no-fund playwright-core@1.58.2 esbuild@0.28.1 react@19.2.4 react-dom@19.2.4 @svgr/core@8.1.0 @svgr/plugin-jsx@8.1.0
  node check-crm-rating.cjs "$repo"
)
```

قبل از حذف نام‌ها در checkout کامل، مصرف‌کنندگان دیگر و ارجاع‌های متنی را پیدا کنید.

```bash
git grep -n -I -E 'IconTwentyStar(Filled)?' -- packages
```

هر مصرف‌کننده را به نام جدید منتقل کنید. اگر فقط دو فایل سازگاری و فهرست تولیدی ماند، سازگاری مصرف‌کنندگان بیرون مخزن و نام‌های ذخیره‌شده را بررسی کنید. پس از تأیید، فایل‌های سازگاری را حذف کنید و مولد UI را از ریشهٔ checkout کامل اجرا کنید. خروجی فهرست را دستی ویرایش نکنید. سپس typecheck، ساخت UI و فرانت و دو آزمون check-crm-rating و check-crm-assets را تکرار کنید.

## آزمون انتقال بسته

در [0524f757](https://github.com/mrnikiemami-code/crm-platform/commit/0524f757c9d0848560dd823bd8e0f641996f6fb9) سه سناریو در یک مجموعه با سه گیرندهٔ مستقل loopback موفق شدند. دو سرویس واقعی MarketplaceService و ApplicationPackageFetcherService با Axios واقعی و توکن ساختگی اجرا شدند. جست‌وجو، manifest و asset بدون توکن و با CRM-Marketplace انجام شدند. متادیتا و بستهٔ رجیستری توکن گرفتند. CDN هیچ توکنی نگرفت. مقصد سوم پس از رد URL نامجاز و پاسخ ۳۰۷ صفر درخواست داشت. کارخانهٔ HTTP در این تست با Axios محلی بدون پراکسی جایگزین شد. Nest، مخزن داده، ذخیره‌سازی و استخراج بسته اجرا نشدند.

## تکرار مستقل

از ریشهٔ checkout شاخهٔ معمار با Node 24، Chromium 143.0.7499.0 و متغیر CHROMIUM_PATH به فایل اجرایی اجرا کنید. نصب ابزارها در پوشهٔ موقت است. بررسی تصاویر بایت‌های PNG را مقایسه می‌کند و به نسخهٔ مرورگر حساس است.

```bash
(
  set -eu
  test "$(git branch --show-current)" = audit/issue-6-record-access-7fb3f3b98e3
  git merge-base --is-ancestor 0524f757c9d0848560dd823bd8e0f641996f6fb9 HEAD
  : "${CHROMIUM_PATH:?Set the absolute Chromium executable path}"
  export CHROMIUM_PATH
  repo="$PWD"
  work=$(mktemp -d)
  cp scripts/render-crm-icons.mjs scripts/check-registry-privacy.mjs "$work/"
  cd "$work"
  npm install --ignore-scripts --no-audit --no-fund playwright-core@1.58.2 esbuild@0.28.1 axios@1.19.0 zod@4.1.11 axios-retry@4.5.0 @lifeomic/axios-fetch@3.1.0 @sniptt/guards@0.2.0
  node render-crm-icons.mjs "$repo"
  node check-registry-privacy.mjs "$repo"
)
```

اسکریپت check-registry-privacy.mjs پس از آزمون سه گیرنده گسترش یافته است: اکنون SecureHttpClientService و safe agentهای اصلی را با Axios واقعی در چهار ترکیب مستقیم/پراکسی محلی و safe mode روشن/خاموش اجرا می‌کند. چهار ترکیب جدید هنوز در این محیط اجرا نشده‌اند؛ نتیجهٔ سه گیرندهٔ قبلی مربوط به کارخانهٔ سادهٔ Axios بود. جزئیات و دستور ادامه در [HANDOFF-N02](./HANDOFF-N02.md) ثبت شده است.

برای بازتولید عمدی پس از تغییر crm.svg گزینهٔ `--write` بعد از مسیر ریشه، تمام ۱۱۲ PNG را بازنویسی می‌کند. دستور بالا فقط بررسی می‌کند.

## تقویت کنترل خروجی آیکون‌های نصب

فهرست سه پوشه در GitHub روی مبنای `722d6ae9a0` شامل ۶ Android، ۲۶ iOS و ۸۰ Windows11 است. کنترل قبلی فقط نام‌های بازنشسته، چند ارجاع و ابعاد PNGهای انتخاب‌شده در manifest را بررسی می‌کرد؛ PNG قدیمی با همان اندازه یا کاشی با نام خنثی می‌توانست پذیرفته شود.

`check-crm-assets.mjs` اکنون کامل بودن موجودی ۱۱۲ PNG سورس را کنترل می‌کند. در صورت ارائهٔ مسیر build، هر مسیر و بایت فایل منتشرشده را با همان فایل سورس مقایسه می‌کند و PNG اضافه یا حذف‌شده را نیز گزارش می‌دهد. تغییر عمدی موجودی یا فشرده‌سازی مجدد نیازمند بازبینی این گیت است. این بررسی جایگزین آزمون رندر `render-crm-icons.mjs` و نصب PWA نمی‌شود.

```bash
node --test scripts/check-crm-assets.test.mjs
```

روی Node 24.24.0، با PNGهای معتبر و دادهٔ مصنوعی در پوشهٔ موقت، هر ۶ آزمون موفق شدند. با اسکریپت مبنا، ۵ آزمون منفی شکست خوردند: تغییر پیکسل بدون تغییر اندازه در آیکون manifest و کاشی خنثی، فایل مفقود یا اضافه در build، و موجودی ناقص سورس. checkout کامل و build واقعی در این محیط در دسترس نبودند؛ پذیرش V01 و G99 باز است.

## ادامه از اینجا

۱. از ریشهٔ checkout کامل اسکریپت زیر را اجرا کنید. برای بررسی خروجی، FRONT_DIST را به پوشهٔ واقعی حاوی index.html و manifest.json تنظیم کنید. در اجرای دوم فایل‌های منتشرشده هم بررسی می‌شوند. تغییر اندازه یا فشرده‌سازی دوبارهٔ تصویر می‌تواند تطبیق بایتی را از بین ببرد. نام‌های پویا و شبکه را جدا بررسی کنید.

```bash
node scripts/check-crm-assets.mjs
node scripts/check-crm-assets.mjs "${FRONT_DIST:?Set the built front directory}"
```

۲. از خروجی build فهرست و صفحهٔ نمونهٔ تصاویر بگیرید. با نصب تازه و ارتقای PWA قبلی، حالت روشن و تیره، ورود، onboarding، sidebar و ایمیل را بررسی کنید. شمار ۴۰۴ باید صفر باشد. جهت حذف فایل‌های جانبی از توزیع، برای هر ردیف V01 در actions.json شاهد حضور یا نبود آن در بسته ثبت کنید.

۳. مهاجرت سورس کلید جست‌وجوی رجیستری در [تحویل N02](./HANDOFF-N02.md) ثبت شده است. برابری ایندکس واقعی و اجرای اسکریپت ارتقایافتهٔ SecureHttpClientService و پراکسی محیط ایزوله باز هستند. کنترل URL پایه، مسیر دانلود و URL نمایش asset اکنون در تحویل N02 ثبت شده و مسیر Claim گام بعدی است. پذیرش سراسری همچنان BLOCKED است.
