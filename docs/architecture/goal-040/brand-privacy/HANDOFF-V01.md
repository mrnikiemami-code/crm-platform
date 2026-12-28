# تحویل V01 و آزمون رجیستری

شاخهٔ معمار `audit/issue-6-record-access-7fb3f3b98e3` است. این گزارش وضعیت سورس را ثبت می‌کند. استقرار، تغییر داده‌های مشتری و تغییر شاخهٔ توسعه انجام نشده است.

## آیکون‌های نصب

در [2b168079](https://github.com/mrnikiemami-code/crm-platform/commit/2b1680798be266e2a824589cc6e074b8e5cd598c) پس از مرور تصویری ۱۹۷ فایل در `packages/twenty-front/public/images`، نشان قبلی در ۱۱۲ آیکون با نام خنثی پیدا شد. همه از روی `public/crm.svg` موجود با اندازه و مسیر قبلی تولید شدند. در GitHub شناسهٔ هر ۱۱۲ فایل با نسخهٔ بازبینی‌شده برابر بود.

| پوشه | تعداد | نتیجه |
|---|---:|---|
| icons/android | ۶ | PNG نصب ۱۹۲ و ۵۱۲ در manifest اضافه شد |
| icons/ios | ۲۶ | آیکون لمسی HTML از PNG محلی ۱۸۰ استفاده می‌کند |
| icons/windows11 | ۸۰ | نشان در کاشی‌ها و صفحهٔ آغازین با حفظ نسبت تصویر قرار گرفت |

تصویر مسیر `integrations/twenty-logo.svg` برابر crm.svg است. نام قدیمی برای جلوگیری از ۴۰۴ تا شناسایی مصرف‌کنندگان باقی است. فایل‌های ستارهٔ UI اکنون تصویر ستارهٔ عمومی دارند اما نام فایل و API قدیمی باقی است. لوگوهای سرویس‌های مستقل، نشان‌های فضای کاری مشتری و فایل‌های پروژه‌های جانبی حذف نشدند. پوشش این نوبت محدود به پوشهٔ عمومی فرانت است.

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
  npm install --ignore-scripts --no-audit --no-fund playwright-core@1.58.2 esbuild@0.28.1 axios@1.19.0 zod@4.1.11
  node render-crm-icons.mjs "$repo"
  node check-registry-privacy.mjs "$repo"
)
```

برای بازتولید عمدی پس از تغییر crm.svg گزینهٔ `--write` بعد از مسیر ریشه، تمام ۱۱۲ PNG را بازنویسی می‌کند. دستور بالا فقط بررسی می‌کند.

## ادامه از اینجا

۱. در checkout کامل، مصرف‌کنندگان مسیر قدیمی را با جست‌وجوی زیر پیدا کنید. مسیرهای پویا و درخواست‌های مرورگر را نیز بررسی کنید. پس از انتقال به /crm.svg و اطمینان از نبود درخواست قدیمی فایل تکراری را حذف کنید.

```bash
git grep -n -i -E 'twenty-logo|twenty-star|IconTwentyStar|images/integrations/' -- packages/twenty-front packages/twenty-ui packages/twenty-server
```

۲. از خروجی build فهرست و صفحهٔ نمونهٔ تصاویر بگیرید. با نصب تازه و ارتقای PWA قبلی، حالت روشن و تیره، ورود، onboarding، sidebar و ایمیل را بررسی کنید. شمار ۴۰۴ باید صفر باشد. جهت حذف فایل‌های جانبی از توزیع، برای هر ردیف V01 در actions.json شاهد حضور یا نبود آن در بسته ثبت کنید.

۳. مصرف کلید جست‌وجوی قدیمی رجیستری و آزمون با SecureHttpClientService و پراکسی واقعی محیط ایزوله در [تحویل N02](./HANDOFF-N02.md) باز است. پذیرش سراسری همچنان BLOCKED است.
