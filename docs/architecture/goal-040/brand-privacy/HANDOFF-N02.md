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

## اولین کار نفر بعد

۱. در checkout کامل و محیط ایزوله، typecheck فرانت و سرور و Jest مرتبط با فایل‌های بالا را با ابزارهای موجود مخزن اجرا کنید. اسکریپت بالا TypeScript را بدون بررسی نوع بارگذاری می‌کند. React و SDK واقعی را اجرا نمی‌کند.

۲. در برنامهٔ یکپارچه، هدرهای رهگیری روی درخواست‌های عادی، رفتار هنگام تغییر سریع تنظیمات و وضعیت Replay پس از بارگذاری مجدد را با دادهٔ ساختگی بررسی کنید. اجرای کامل instrument.ts، تست مسیرهای واقعی کاربر و build هنوز باز است.

۳. برای MarketplaceService و ApplicationPackageFetcherService، رجیستری و CDN محلی مجزا بسازید. به سرویس واقعی وصل نشوید. مجاز بودن دریافت بسته، نبود Authorization روی CDN، رد مبدأ ثالث و توقف redirect را با شمارش درخواست‌ها بسنجید. عبارت جست‌وجوی `keywords:twenty-app` هنوز در fetchRegistrySearchPage وجود دارد. قبل از تغییر، برابری نتایج کاتالوگ محلی را با نمونهٔ ثابت بسنجید.

۴. شواهد اجرای N01 شامل DNS، HTTP Tool، Workflow، CalDAV و retry را طبق گزارش قبلی تکمیل کنید. سپس G00 را روی checkout کامل اجرا و موارد باز را در همین پوشه ثبت کنید. وضعیت G99 تا تکمیل شواهد و تأیید مالک باز می‌ماند.
