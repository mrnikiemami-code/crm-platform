# تحویل R03 — خروجی شبکه و حفظ خدمات مجاز

به‌روزرسانی ۲۰۲۶-۱۲-۳۰ — [تحویل نهایی شاخهٔ معمار و دستورهای اجرای مجدد](./HANDOFF-R15.md). آزمون پراکسی شامل redirect و DNS ایزوله اکنون در شاخه موجود است. نتیجهٔ زیر مربوط به مبنای اولیه است.

مبنا: `727a0efeeee9ef8ab1fe9c0fbac28a4fe545ad9b`، شاخهٔ معمار. وضعیت: **اصلاح سورس و آزمون محدود موفق؛ پذیرش کامل R03/F00/G99 باز**. N00 همچنان فقط مقصدهای متعلق به Twenty را منع می‌کند؛ allowlist دوم، ممنوعیت کلی CDN/IP، تغییر credential یا تنظیم سرویس مشتری اعمال نشد.

## اصلاح و شاهد

کنترل DNS و socket مقصد واقعی در CONNECT/absolute-form و native fetch با proxy dispatcher را همیشه نمی‌دید. قبل از اصلاح، دو تست جدید روی proxy loopback نشان دادند درخواست ممنوع به گیرنده می‌رسید؛ گیرنده هیچ درخواستی را به اینترنت forward نمی‌کرد. اکنون `src/block-upstream-hosts.ts` در HTTP/HTTPS request/get، نام مقصد در options، URL مطلق و authority در CONNECT را با همان سیاست shared چک می‌کند و native fetch نیز URL اولیه را پیش از dispatch رد می‌کند. API، خطای Node برای URL معتبر/نامعتبر، مدل proxy و مقصدهای مجاز تغییر عمدی نکردند. G00/N00 قبلی حفظ شدند.

| آزمون اجراشده روی Node 24.24.0 | نتیجه |
| --- | --- |
| vendor-egress، outbound-proxy، reporting-privacy و raw-node-egress جدید | ۲۹ موفق، صفر شکست؛ دو آزمون جدید پیش از اصلاح شکست می‌خوردند |
| check-service-egress جدید | ۴ موفق؛ safe mode روشن/خاموش، direct/proxy، HTTP tool، Workflow action، CalDAV Basic/Digest، retry و redirect؛ مثبت و منفی با receiver محلی |
| check-vendor-browser با Chromium 158 | PASS؛ fetch/XHR/beacon/link ممنوع، SMS/Bale/Telegram و لینک پرداخت مجاز؛ همهٔ درخواست‌ها intercept شدند |
| check-sentry-sdk، SDK واقعی Node و React | ۲ موفق؛ گیرندهٔ محلی و نه حساب upstream |
| TypeScript 5.9.3 + @types/node 24، کنترل نوع فایل اصلاح‌شده | موفق؛ نه typecheck کل server |

در چهار آزمون service adapters، خدمات source واقعی و Axios/Digest/TSDAV واقعی به‌کار رفتند؛ metadata/DI، persistence و resolveInput با fixture کوچک جایگزین شدند، DNS به loopback محدود شد. payload/auth مجاز به گیرنده رسید، redirect ممنوع و retry→redirect ممنوع dispatch نشد، log Workflow حاوی token نبود. CalDAV فقط handshake/auth را اثبات می‌کند، نه اتصال کامل به یک تقویم تجاری.

## بازتولید

از ریشهٔ checkout:
```sh
node --test scripts/check-vendor-egress.test.mjs scripts/check-outbound-proxy.test.mjs scripts/check-reporting-privacy.mjs scripts/check-raw-node-egress.test.mjs
CHROMIUM_PATH=/path/to/chromium node scripts/check-vendor-browser.mjs
repo="$PWD"
tmp="$(mktemp -d)"
(
  cd "$tmp"
  npm init -y >/dev/null
  npm install --ignore-scripts --no-audit --no-fund esbuild@0.28.2 axios@1.23.0 axios-retry@4.5.0 zod@4.6.7 @lifeomic/axios-fetch@3.1.0 @sniptt/guards@0.2.0 digest-fetch@3.1.1 tsdav@2.3.2
  cp "$repo/scripts/check-service-egress.mjs" .
  env -i PATH="$PATH" HOME="$HOME" NODE_USE_ENV_PROXY=0 node check-service-egress.mjs "$repo"
)
```
برای SDK اضافی از روش HANDOFF-N02 و نسخه‌های Sentry Node 10.73.0، React SDK 10.59.0، React/ReactDOM 19.2.4، esbuild 0.28.2 و playwright-core 1.58.2 استفاده کنید. Chromium واقعی با playwright-core 1.58.2 اجرا شد. داده، کلید و receiver همگی مصنوعی‌اند؛ هیچ تماس ممنوع عمدی خارج از loopback انجام نشده است.

## باقی‌ماندهٔ صریح

در 61ceb213 و 74c4aa76 تغییر مسیر داخلی fetch روی Node 24 در پراکسی loopback کنترل شد. این کنترل به قرارداد dispatcher در نسخهٔ Node وابسته است. روی نسخهٔ هدف آزمون را تکرار کنید. مرورگر redirect/subresource (CSS/image/iframe)، service worker، مستقیم-IP و alias/DNS، Git و فرایندهای مستقل و worker/cron، Compose/Helm/K8s و اجرای واقعی Lambda همچنان نیازمند اثبات egress در مرز مناسب‌اند؛ IP/CDN مشترک را blanket block نکنید. گام R04 child محلی/Yarn را جداگانه پوشش می‌دهد. آزمون delivery واقعی SMS/Bale/Telegram، ایمیل، AI، OAuth، تقویم، webhook، پرداخت و دو Workspace با config مجاز و بدون دادهٔ واقعی، و قرارداد reporting مستقل هنوز در مرحلهٔ F00/پذیرش لازم است. این موفقیت ادعای صفر اتصال همهٔ مسیرهای محصول یا حذف قابلیت‌ها نیست. هیچ زیرساخت یا شاخهٔ کلاد تغییر نکرد.
