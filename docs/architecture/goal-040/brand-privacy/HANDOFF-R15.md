# تحویل معمار برای تیم ادغام و اجرا

۳۰ دسامبر ۲۰۲۶ • `audit/issue-6-record-access-7fb3f3b98e3` • سیاست [PLAN](./PLAN.md)

کار روی همین شاخه انجام شده است. توسعه، دادهٔ مشتری، تاریخچهٔ قراردادها، مجوزها و زیرساخت تغییر نکرده‌اند. تأیید انتشار F00/G99 به شواهد همان نسخهٔ ادغام‌شده و تصمیم مالک بستگی دارد. هیچ درخواست یا پرداخت واقعی برای پذیرش نفرستید.

## آخرین تغییرات قابل بازتولید

نسخهٔ کد [f2d0263c](https://github.com/mrnikiemami-code/crm-platform/commit/f2d0263cc1d26afcda476736df2196fe080098e2) بعد از تحویل اولیه، مبنای بازبینی است. برای بازتولید روی همین نسخه، خروجی‌های زیر را در یک دایرکتوری استخراج کنید. برای پذیرش محیط اجرا، خروجی‌ها را روی SHA ادغام‌شده از ابتدا بسازید.

- [G00](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636153511) فایل‌های inventory-source.jsonl و reviewed-source.jsonl را برای ۳۷٬۱۰۸ مسیر ثبت کرد. ۸۲۲ فایل دارای عبارت مقصد بودند. اثرانگشت‌های فهرست با محتوا مطابقت داشتند. گزارش‌های [R14 سرور و رابط](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636153523) و [R13 سایت](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636153546) را برای همان SHA انتخاب کنید. شواهد Actions زمان نگهداری محدود دارند.
- d641baa0 نام و پیام پیش‌فرض ضبط جلسه را بدون تغییر هشدار ضبط و حق مخالفت اصلاح کرد. گزارش محرمانهٔ آسیب‌پذیری به مسئول همان نصب یا مسیر خصوصی مخزن هدایت می‌شود. تماس تأییدنشده، تعهد پاسخ و وعدهٔ حقوقی قبلی به مالک جدید منتسب نشد. آزمون بازگشت در scripts/check-crm-defaults.cjs و [قفل Enterprise](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636073520) اجرا شد.
- f2d0263c هر دو حساب شناخته‌شدهٔ ترجمه را در تنظیم Crowdin، MCP و سیاست مشترک یکسان کرد. [آزمون DNS فعلی](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636153532) ۱۴ دامنهٔ ممنوع و ۷ مقصد مجاز را بررسی کرد. دستور `node scripts/check-crm-policy-parity.mjs` دو حساب مستقل را هم آزمایش می‌کند. پس از تغییر فهرست، overlayهای DNS و بسته‌های Lambda را مجدد تولید کنید.
- نتیجهٔ [۴۷ آزمون DB و افزونه](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52630740294) مربوط به 74c4aa76 است. [ساخت سایت بدون انتشار](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636153524) و [آزمون Python](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52636153651) روی f2d0263c پیگیری می‌شوند. بررسی هر گزارش را با SHA و وضعیت همان اجرا انجام دهید. تعدادهای بخش‌های بعد مربوط به مبناهای ذکرشده در آن بخش‌ها هستند.

## تغییرات و شواهد

| محدوده | تغییر و روش کنترل |
|---|---|
| R01، R02 | [API هم‌مبدأ و جدا](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52629701995) و [OAuth، کلید API، MCP و جداسازی دو Workspace](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627245773) موفق شدند. دستورها در crm-g00.yml و crm-r02-mcp.yml هستند. |
| R03 | 2e18a0cb و 11e8ab41، [Compose و Helm و CoreDNS](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52629042192) با ۱۲ دامنهٔ ممنوع و ۷ نمونهٔ مجاز. 61ceb213 و 74c4aa76، آزمون پنج‌گانهٔ پراکسی برای HTTP، fetch، فرایند فرزند و Yarn. پیش از اصلاح پراکسی تلاش دوم را می‌دید. پس از اصلاح درخواست مجاز اول رسید و ادامه به مقصد ممنوع متوقف شد. |
| R04 | [۷ مجموعه و ۴۷ تست موفق، شامل DPA](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627245837) در محیط موقت. [بسته‌سازی واقعی handler و اجرای محلی](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52630740205/job/162868182987) با esbuild، اجرای مستقیم و prebuilt در اجرای نخست و تکرار همان فرایند، و رد جایگزینی سیاست توسط env تابع. 9476c6b9 لینک‌های پشتیبانی فروشنده و ارسال نام شرکت برای آیکون Slack را حذف می‌کند. نبود آیکون مجاز است. |
| R05، R06، R07 | [قفل Enterprise](./HANDOFF-R05.md) و [قرارداد شرکا و وب‌هوک](./HANDOFF-R06.md) حفظ شوند. 79c24d76 و 4257538c ثبت پذیرش خودکار و صدور جدید را متوقف کردند. [ثبت‌نام واقعی با حساب آزمایشی و کنترل شمارش DB](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627383735) موفق شد. سوابق امضاشده فقط با مجوز قبلی قابل دریافت‌اند. |
| R08 | [بررسی مقصدهای انتشار و ساخت سایت بدون انتشار](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52630183100). a049ea57 آمار مشارکت را در همان مخزن نگه می‌دارد. ابزارهای QA ترجمه فقط با CROWDIN_ORGANIZATION و CROWDIN_PROJECT_ID عددی متعلق به پروژهٔ مستقل و توکن فعلی اجرا شوند. |
| R09 تا R12 | [دستیار و پایتون](./HANDOFF-R09.md)، [رابط و ایمیل](./HANDOFF-R10.md)، [وب‌سایت](./HANDOFF-R11.md) و [کاتالوگ‌ها](./CATALOG-PARITY.md). [ساخت، typecheck و رندر HTML و متن پنج نوع ایمیل در فارسی و انگلیسی](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52629134145) موفق شد. ارسال و حساب‌های مستقل در staging آزمایش شوند. |
| R13 و R14 | [خروجی‌های تصویری](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52629134073)، [قراردادهای سازگاری](./HANDOFF-R14.md) و [۷۲ تست و اعتبارسنجی بستهٔ ابزارهای MCP](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52629701995) موفق شدند. 99152f20، 75ec8e05، 5bef7c76 و b1ed087a از راهنمای محلی و مبدأ انتخابی استفاده می‌کنند. Companion آدرس اولیهٔ خالی دارد. شناسه‌ها، attribution و مجوزها محفوظ‌اند. |
| R15 | 7a0efa9e، e1539981، 1098b81a، 263292c0 و 11c9401c پوشش اسکن و ثبت اثرانگشت را اضافه کردند. c0bbbc73 مقصدهای پیش‌فرض را اصلاح کرد. aac92db5 تطابق نسخه و کامل بودن شواهد را می‌سنجد. |

## اسکن و تفسیر نتیجه

[اسکن روی 74c4aa76](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52630740232/job/162868182504) شامل ۳۷٬۱۰۴ فایل بود. ۸۲۲ فایل عبارت آدرس داشتند. ۶۱۲ فایل مستندات مستقل، ۱۴۶ فایل آزمون، ۱۴ فایل ممیزی و یادداشت و یک مجوز ریشه با قواعد مسیر تفکیک شدند. [۴۹ فایل با اثرانگشت دقیق](./R15-DESTINATIONS.tsv) شامل ۲۳ نظر کد، ۱۰ fixture، ۷ راهنمای خارج از توزیع اصلی، ۴ ارجاع منشأ، ۲ فایل کنترل چیدمان، ۲ قالب بازنشسته و یک تبدیل به راهنمای داخلی هستند. در تغییر بعدی هر فایل فهرست، ابتدا کاربرد را بازبینی کنید. برای ثبت اثرانگشت جدید باید دلیل تغییر را بررسی کرد.

در ساخت 99152f20 سایت ۳٬۰۸۶ فایل و صفر آدرس هدف داشت. در ۱٬۵۸۰ فایل front یک chunk مربوط به تبدیل لینک قدیمی به /help باقی ماند. از ۲۱٬۱۳۹ فایل server و وابستگی‌ها ۷۰ مورد تست، ۱۶ source map و ۱۲ مورد کد شامل ۱۰ نظر و دو قالب غیرفعال بودند. اسکن نام و عبارت، ترافیک شبکه را اثبات نمی‌کند. ۶۵ فایل دارای نشانگر بدون آدرس کامل در گزارش 74c4aa76 مجزا هستند. بستهٔ Docs، راهنمای نمونه‌ها، ابزارهای مهندسی و Companion را به‌عنوان فایل عمومی CRM منتشر نکنید. هر توزیع مستقل باید خروجی خودش را بررسی کند.

## تنظیمات محیط اجرا

- نصب تازه با `bash packages/twenty-docker/scripts/1-click.sh` از checkout همان نسخه انجام می‌شود. فایل نصب از اینترنت اجرا نمی‌شود. ابتدا تصویر تأییدشدهٔ `crm-platform:local` یا تگ VERSION را در میزبان بار کنید. نصب‌کننده پوشهٔ موجود را بازنویسی نمی‌کند. برای ارتقا، کلیدها و داده‌های فعلی را حفظ کنید. در CI بررسی وجود ایمیج شبیه‌سازی شد و Compose واقعی با راه‌اندازی خاموش اجرا شد.
- 6e39e95d برای Podman از `localhost/crm-platform:local` استفاده می‌کند. در مانیفست خام، ایمیج‌های `crm-platform:local` و `crm-spilo:local` باید روی nodeها موجود باشند. برای registry داخلی نام و pull policy را در overlay تنظیم کنید. در Terraform ورودی‌های twentycrm_server_image و twentycrm_db_image لازم‌اند. در Helm با DB داخلی مقدار db.internal.image.repository و tag سازگار با Spilo فعلی را تنظیم کنید. انتخاب نسخه، مهاجرت یا تعویض DB انجام نشده است. آزمون ارتقای قدیمی به متغیر مخزن CRM_UPGRADE_IMAGE_REPOSITORY بدون tag نیاز دارد.
- برای DNS اختصاصی یک IPv4 آزاد از ۲ تا ۲۵۴ در یک زیرشبکهٔ خصوصی /24 بدون تداخل انتخاب کنید. برای Kubernetes یک ClusterIP آزاد از بازهٔ Service و namespace واقعی انتخاب کنید. این دستورها فقط خروجی می‌سازند. CoreDNS باید پیش از تغییر DNS سرور و worker قابل دسترس باشد. در Helm فایل values را اضافه کنید یا در مانیفست خام patch را روی هر دو Deployment ادغام کنید. تکمیل استقرار و تست DNS داخلی و خارجی با مسئول محیط است.

```bash
node scripts/crm-dns-policy.mjs compose "$CRM_RESOLVER_IP" > /tmp/crm-dns-compose.json
docker compose -f packages/twenty-docker/docker-compose.yml -f /tmp/crm-dns-compose.json config --quiet
node scripts/crm-dns-policy.mjs resolver "$SERVICE_IP" "$NAMESPACE" > /tmp/crm-resolver.json
node scripts/crm-dns-policy.mjs helm "$SERVICE_IP" "$NAMESPACE" > /tmp/crm-values.json
node scripts/crm-dns-policy.mjs patch "$SERVICE_IP" "$NAMESPACE" > /tmp/crm-patch.json
```

- اگر دامنهٔ کلاستر متفاوت است آن را پس از namespace بدهید. پیش از اجرا، تخصیص IP، forwarding و policyهای DNS موجود را کنترل کنید. برای proxy، مرورگر، IP مستقیم، DoH، alias، native SDK، Cron و Worker ترافیک را در مرز همان محیط بررسی کنید. بستن کل GitHub، اینترنت، IP مشترک یا CDN مجاز نیست.
- در محیط دارای Lambda، بسته‌های قدیمی را با همین نسخه بازسازی و جایگزین کنید. برابر بودن checksum منطق تابع برای اطمینان از به‌روزرسانی wrapper کافی نیست. وجود index.mjs و crm-executor.mjs و check-destination.cjs و بارگذاری guard پیش از کد کاربر را در ZIP و نسخهٔ فعال بررسی کنید. اعتبارسنجی cold/warm، rollback و لاگ شبکه با دادهٔ مصنوعی لازم است. این کنترل جای sandbox شبکه نیست.
- در تنظیمات مستقل، مالک باید نشانی امنیتی، مدارک حقوقی، محتوای سایت، حساب‌های سرویس و حق توزیع بسته‌ها را تأیید کند. در نبود سند، پذیرش جدیدی نسازید. Enterprise را برای آزمایش فعال نکنید.

## کنترل نسخهٔ ادغام‌شده

در checkout تمیز Node 24، روی همان SHA، ابتدا G00 و سپس دستورهای ساخت R13 و R14 را اجرا کنید. در صورت مشکل طول symlink در Linux از checkout جداگانه با core.symlinks=false مانند CI استفاده کنید. با شاخهٔ فعال همکار reset انجام ندهید. بازسازی همهٔ خروجی‌ها ضروری است. inventoryهای hashشده را با هم مخلوط نکنید.

```bash
node scripts/crm-release-inventory.cjs source
node scripts/check-crm-disposition.cjs
node --experimental-transform-types --test scripts/check-raw-node-egress.test.mjs scripts/check-vendor-egress.test.mjs
node --test scripts/check-crm-release.test.cjs
# After the actual R13/R14 builds
for scope in front server website; do node scripts/crm-release-inventory.cjs "$scope" || exit 1; done
node scripts/check-crm-release.cjs --template > runtime.json
# Fill the template only from the approved environment
node scripts/check-crm-release.cjs .
```

فایل runtime.json را خارج از Git نگه دارید. positive برای موفقیت مسیر عادی و negative برای رد مقصد ممنوع، دسترسی نامعتبر یا عبور بین دو Workspace است. برای Enterprise موفقیت یعنی غیرفعال ماندن و نبود ارسال. برای پیامک، بله، تلگرام و سایر سرویس‌ها فقط از حساب و گیرندهٔ آزمایشی مستقل استفاده کنید. برای هر مورد نشانی گزارش پالایش‌شده را در evidence ثبت کنید. رمز، نشانی امضاشده و دادهٔ واقعی را در گزارش قرار ندهید. آزمون PWA باید نصب تازه، ارتقا، کش و راست‌به‌چپ را پوشش دهد. برای Marketplace نصب، ارتقای واقعی، rollback، حذف، Worker و registry مستقل و برای وب‌هوک اعتبار امضا و تکرار درخواست را بررسی کنید.

اسکریپت ساختار شواهد، SHA، شمارش، موارد حل‌نشده و مقصدهای شناخته‌شده را کنترل می‌کند. اصالت امضای مالک، صحت محتوای گزارش و نبود ترافیک را باید جداگانه تأیید کرد. در شکست، انتشار را متوقف و نسخهٔ تأییدشدهٔ قبلی را با سیاست منع مقصد حفظ کنید. شاخهٔ کلاد و دادهٔ مشتری در این کار تغییر نکرده‌اند.
