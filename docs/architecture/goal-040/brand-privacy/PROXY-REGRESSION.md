# N02 | بازتولید و تشخیص شکست پراکسی رجیستری

مبنای بررسی [e18dd985](https://github.com/mrnikiemami-code/crm-platform/commit/e18dd985a0a1ee831184905ed028212bd0e82ca4) است. این تغییر فقط ابزار آزمون را اصلاح می‌کند. سرویس محصول، سیاست خروجی، تنظیمات نصب و فایل‌های Claim تغییر نکردند. [راهنمای اصلی N02](./HANDOFF-N02.md) و [آزمایش رجیستری](./HANDOFF-V01.md) دامنهٔ پذیرش را مشخص می‌کنند.

## یافته

در Node 24.24.0 و Axios 1.19.0، با NODE_USE_ENV_PROXY=1 و safe mode خاموش، پراکسی آزمایشی صفر درخواست از ۱۲ درخواست گیرنده‌ها ثبت می‌کرد. Agent پیش‌فرض Node قبل از تعیین پورت تصادفی پراکسی ساخته شده بود. در آزمایش مستقل با پراکسی محلی تنظیم‌شده پیش از اجرای پردازش، درخواست از پراکسی گذشت. با تنظیم همان متغیر پس از شروع پردازش درخواست مستقیم بود. در هر دو آزمایش مقصد loopback بود.

برای حالت بومی و safe mode خاموش، تست اکنون یک Agent مستقل پس از تخصیص پورت می‌سازد. مسیر safe mode همچنان از Agent خود محصول استفاده می‌کند. انتقال پراکسی به گیرنده‌های آزمایش بدون Agent سراسری انجام می‌شود. شمار درخواست‌ها برای هر مبدأ و مجموع آن‌ها بررسی می‌شود.

## اجرای مجدد از ریشهٔ checkout با Node 24.24.0

```bash
(
  set -eu
  test "$(git branch --show-current)" = audit/issue-6-record-access-7fb3f3b98e3
  git rev-parse HEAD
  git log -1 --format='%H %s' -- scripts/check-registry-privacy.mjs
  node --test scripts/check-claim-transport.test.mjs scripts/check-crm-assets.test.mjs scripts/check-outbound-proxy.test.mjs scripts/check-registry-catalog.test.mjs scripts/check-registry-urls.test.mjs
  repo="$PWD"
  work=$(mktemp -d)
  cp scripts/check-registry-privacy.mjs "$work/"
  cd "$work"
  npm install --ignore-scripts --no-audit --no-fund esbuild@0.28.1 axios@1.19.0 zod@4.1.11 axios-retry@4.5.0 @lifeomic/axios-fetch@3.1.0 @sniptt/guards@0.2.0
  for mode in 0 1; do
    env -i PATH="$PATH" HOME="$HOME" NODE_USE_ENV_PROXY="$mode" node check-registry-privacy.mjs "$repo"
    env -i PATH="$PATH" HOME="$HOME" NODE_USE_ENV_PROXY="$mode" HTTP_PROXY=http://127.0.0.1:1 NO_PROXY=localhost node check-registry-privacy.mjs "$repo"
  done
)
```

انتظار در این نسخه ۲۸ تست مستقل موفق و ۳۲ موفق در هر اجرای رجیستری است. چهار اجرا تکرار یک مجموعه‌اند. سرویس رجیستری، CDN و مبدأ سوم محلی‌اند. این بررسی سلامت مسیر تولید یا برابری ایندکس واقعی را اثبات نمی‌کند.

در صورت شکست، نسخهٔ Node، حالت safe mode، وضعیت پراکسی بومی و تعداد درخواست‌ها را ثبت کنید. توکن یا مقادیر متغیرهای محیطی را چاپ نکنید. ابتدا تفاوت پراکسی هنگام شروع پردازش با تغییر متغیر در زمان اجرا را بررسی کنید. مالک بررسی محصول باید پیکربندی واقعی را در یک محیط ایزوله با پراکسی از پیش تعیین‌شده و گیرنده‌های مصنوعی تأیید کند.
