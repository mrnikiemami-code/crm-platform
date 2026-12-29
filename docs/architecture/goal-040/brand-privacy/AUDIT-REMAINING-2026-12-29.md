# ممیزی کارهای باقی‌مانده — ۲۹ دسامبر ۲۰۲۶

**۲۰۲۶-۱۲-۳۰** — [تحویل نهایی شاخهٔ معمار و دستورهای اجرای مجدد](./HANDOFF-R15.md). جدول‌های این سند وضعیت تاریخی مبنا هستند. برای تصمیم انتشار، شواهد SHA حاصل از ادغام لازم است.

> **به‌روزرسانی اجرایی R13/R14:** [تحویل R13](./HANDOFF-R13.md)، [تحویل R14](./HANDOFF-R14.md) و [جدول تعیین تکلیف ۳۲۲ ردیف](./R13-R14-DISPOSITION.tsv). R14 در شاخهٔ معمار پذیرفته شد؛ R13 شاهد Build، Chromium، کش PWA، WebGL و SDK موفق دارد و وضعیت آزمون authenticated در تحویل R13 به‌روزرسانی می‌شود. پذیرش نهایی محیط ادغام‌شده و نصب بومی در R15 باقی است.

**شاخه:** `audit/issue-6-record-access-7fb3f3b98e3`  
**مبنای قابل بازتولید:** [`87efbd00df8c998426d3ebb3c7a0cd0e9a0975d5`](https://github.com/mrnikiemami-code/crm-platform/commit/87efbd00df8c998426d3ebb3c7a0cd0e9a0975d5).  
**نتیجه:** G99 و F00 هنوز **BLOCKED / OPEN** هستند. این گزارش به معنی خرابی قطعی نصب فعلی یا تأیید انتشار نیست.

هدف، حذف هویت نمایشی و ارتباط اختصاصی Twenty، بدون حذف هیچ قابلیت CRM است. [PLAN / F00 / N00](./PLAN.md) حاکم است. شاخهٔ کلاد `feat/crm129-g040-fast-dev`، دادهٔ کاربران، schema، مجوز، scope، token، احراز هویت، کلید امضا، استقرار و تاریخچه تغییر نمی‌کنند. آزمایش‌ها فقط با گیرنده/حساب/Workspace مصنوعی در محیط ایزوله؛ بدون ارسال واقعی. تنظیم عادی سرویس مستقل معتبر کافی است، نه فهرست مجاز مدیریتی جدید.

## ۱ — دامنه و اعتبار شواهد

- ۱۰۰ مسیر یکتای [actions.json](./actions.json) پیگیری شد: ۸۰ مسیر متنی در سورس خوانده شد؛ ۲۰ مسیر V01 با فهرست دایرکتوری کنترل شد، نه بازبینی بصری خروجی. مجموع 143 فایل متنی سورس و تنظیمات (شامل همین ۸۰ مسیر و بررسی‌های تکمیلی خارج از فهرست) خوانده شد. مستندات نقشه و تحویل جداگانه مرور شدند.
- بررسی اولیه روی `ac1f0e4c15fa97c6060aa94a2f48804cde5d2d62` بود؛ در همین ممیزی HEAD به `87efbd00` رسید. هر هشت فایل تغییر جدید بررسی شد. نتیجهٔ N02 با اصلاح ثبت‌شدهٔ Yarn به‌روز شده است. باقیماندهٔ سایر شواهد در diff جدید تغییر نکرده‌اند.
- ۳۶٬۹۵۲ مسیر Git و ۱٬۲۶۰ فایل منتخب اسکن‌شده در PLAN مربوط به مبنا هستند، نه شمارش تازهٔ HEAD. اسکن کامل tracked، artifact، build، ترافیک runtime و مرورگر نصب نهایی در این ممیزی اجرا نشده‌اند. هیچ تست اجرایی جدید در این گام انجام نشده؛ اعداد تست در پایین شواهد ثبت‌شدهٔ کامیت‌های قبل‌اند، نه اجرای مجدد. از درصد پیشرفت ساختگی یا شمارش رخداد نام پکیج به عنوان اشکال استفاده نشود.
- وضعیت‌ها: **OPEN-SOURCE** = شکاف مشخص در سورس؛ **OPEN-VERIFY** = پیاده‌سازی هست، پذیرش runtime باز؛ **OWNER** = هویت/سند/سرویس مستقل یا تصمیم قراردادی مالک لازم؛ **COMPATIBILITY** = حفظ عمدی قرارداد قدیمی، نه نشت اثبات‌شده. P0 مانع پذیرش قابلیت/امنیت یا انتشار مرتبط؛ P1 تکمیل هویت و کیفیت؛ P2 تعویق تا پایداری قرارداد. همهٔ موارد مرتبط با توزیع باید قبل از G99 تعیین تکلیف شوند.

## ۲ — ردیابی تمام واحدهای اصلی

| واحد (تعداد مسیر مبنا) | وضعیت | باقیمانده |
|---|---|---|
| A01 (۴) | OPEN-VERIFY | help محلی/Helper/seed؛ پاسخ خنثی فارسی و انگلیسی و Workspace قدیم/جدید |
| A02 (۸) | CLOSED — ARCHITECT / CI | discovery و OAuth/MCP مستقل، تست دو Workspace؛ پذیرش نصب نهایی در F00/G99 |
| A03 (۴) | OPEN-VERIFY | Python، alias جلسه/اسکریپت قدیمی، چهار عمل واقعی |
| E01 (۳) | OPEN-VERIFY | پنج subject در سورس CRM؛ HTML/plain متن و لینک‌های محلی در runtime |
| L01 (۵) | OPEN-SOURCE + OWNER | لینک پذیرش و DPA قدیمی؛ سند و هویت مصوب |
| N01 (۱۰) | OPEN-SOURCE + VERIFY | مبدأ جداگانه API، redirect و همهٔ فرایندها |
| N02 (۳) | OPEN-VERIFY + SOURCE | رجیستری/گزارش خطا و Yarn اصلاح شده‌اند؛ چرخهٔ نصب، کاتالوگ، مسیرهای وب و حساب‌های مستقل |
| N03 (۱) | COMPATIBILITY | قرارداد هدرهای webhook با گیرندهٔ قدیمی؛ تغییر نسخه فقط با توافق |
| T01 (۲۳) | P2 / COMPATIBILITY | alias و import داخلی، نام فایل و پکیج؛ عدم تغییر شناسه‌های پایدار |
| U01 (۶) | OPEN-VERIFY | ورود، خطا، Import، DNS؛ UI واقعی و ترجمه |
| U02 (۷) | OPEN-VERIFY | billing، Community Help، خطا و عملیات عادی |
| U03 (۶) | OPEN-VERIFY | app/claim و متون خطا؛ تست کامل عملیات و permission |
| V01 (۲۰) | OPEN-VERIFY + SOURCE | ۳ مسیر تاریخی غایب، ۱۷ مسیر هنوز نام تاریخی دارند؛ محتوا و بسته‌بندی باید تعیین تکلیف شوند |
| I01 / G00 / G99 / F00 (عرضی) | OPEN | کاتالوگ‌های تولیدی، اسکن کامل، build و پذیرش قابلیت‌ها |

## ۳ — بک‌لاگ اجرایی با شاهد و معیار بستن

مسیرهای زیر نسبت به ریشهٔ repo هستند. برای خوانایی، F = `packages/twenty-front/`، S = `packages/twenty-server/`، W = `packages/twenty-website/`. شمارهٔ خط مربوط به HEAD ممیزی است، نه patch خودکار.

### R01 · P0 · G00/N00/N01/F00 — ثبت baseline تازه و حفظ مسیر API

**وضعیت: بسته (CLOSED) — تأیید معماری R01.** [CI مستقل روی SHA `5ef282fe`](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52449496488) هر دو حالت same-origin و split-origin را با Chromium واقعی، مصرف‌کننده‌های واقعی client config، REST playground و CSV/blob، و middleware واقعی CORS روی گیرنده‌های مصنوعی loopback PASS کرد. مقصد نامربوط و Twenty و redirect رد شدند؛ Bearer فقط به API پیکربندی‌شده رسید و کوکی در درخواست جداگانه ارسال نشد. G00 همهٔ ۳۷٬۰۷۱ فایل tracked را با صفر خطای خواندن اسکن کرد؛ [صف ممیزی CI](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52449496488/artifacts/18115740087) ثبت شد. طبقه‌بندی یافته‌ها، آزمون سایر قابلیت‌ها و پذیرش محیط ادغام‌شده در G99/F00 باز است. هیچ استقرار یا تغییر در داده، مجوز، Enterprise یا شاخهٔ کلاد انجام نشد.

**شاهد:** F`src/config/fetchCrmResource.ts:10–25` همهٔ درخواست‌ها را same-origin و redirect:error می‌کند؛ F`src/config/index.ts:1–2` صراحتاً امکان REACT_APP_SERVER_BASE_URL جدا را دارد. مصرف‌کنندگان getClientConfig، RestPlaygroundSchemaFetchEffect (Bearer) و fetchCsvPreview را بررسی کنید. اگر نصب API و UI origin جدا داشته باشد، درخواست معتبر می‌تواند رد شود؛ خرابی runtime اثبات نشده است.
- قرارداد API origin دقیق از config موجود، حفاظت credential و CORS، عدم redirect و منع اختصاصی Twenty حفظ شود. مجوز دوم اضافه نشود. blob و فایل‌های مجاز طبق قرارداد موجود با دادهٔ مصنوعی بررسی شوند، نه مجازسازی کلی URL.
- آزمون مثبت same-origin و split-origin برای client config، REST playground، پیش‌نمایش CSV و پاسخ معمول؛ منفی مقصد ممنوع/redirect/عدم ارسال Bearer به origin غیرمرتبط. تست browser و server/proxy با تنظیم معتبر.
- هم‌زمان [G00](./PLAN.md) روی checkout کامل اجرا شود. خروجی قابل بررسی برای کل فایل‌های tracked؛ خطای خواندن یا ردیف بی‌تصمیم مانع G99.

### R02 · P0 · A02/F00-MCP — MCP و discovery عمومی

**وضعیت: بسته (CLOSED — ARCHITECT / SOURCE / CI).** [اصلاح `2dcd1b56`](https://github.com/mrnikiemami-code/crm-platform/commit/2dcd1b56e519b95f5ced86502da87a690a9ff2a9) سطح انتشار OAuth (issuer، metadata، registration URI و authorization response) را با discovery معتبر همان نصب یکسان کرد. callback مقصدهای اختصاصی ممنوع با همان سیاست مشترک رد می‌شود؛ callback مستقل HTTPS، loopback و desktop مجاز و قراردادهای auth/role/scope/PKCE حفظ شدند. [CI R02](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52582533369): Build shared/emails/server و قرارداد discovery PASS؛ ۸ suite / ۷۲ تست بازگشتی و ۲ تست یکپارچه واقعی HTTP با PostgreSQL/Redis/ClickHouse، OAuth PKCE و API key، خواندن/نوشتن مصنوعی و عدم خواندن رکورد Workspace دیگر، رد scope ثبت‌نشده، کلید revoke شده، callback/issuer ممنوع و Host جعلی PASS. [R08](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52582533166)، [R14](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52582533225) و [R04](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52582533171) روی همین SHA هم PASS شدند. [HANDOFF-R02](./HANDOFF-R02.md) شاهد قبلی SDK/SSE و مهاجرت client را حفظ می‌کند. Enterprise فعال نشد؛ هیچ قابلیت CRM، داده واقعی، استقرار، شاخه کلاد یا شاخه پیش‌فرض تغییر نکرد. پذیرش نصب نهایی پشت ingress واقعی، client SDK روی نصب نهایی، ماتریس کامل نقش‌ها، ممیزی egress و verification مالکیت مستقل در F00/G99/R15 باقی است؛ این تأیید معماری مجوز انتشار نیست.

**شواهد تاریخی مبنا (پیش از اصلاح؛ برای ردیابی حفظ شده‌اند):**

**شاهد حضور قابلیت:** S`src/app.module.ts` McpModule؛ `engine/api/mcp/controllers/mcp-core.controller.ts` POST ApiPath.Mcp با McpAuthGuard و WorkspaceAuthGuard و WorkspaceNotSuspendedGuard؛ protocol شامل initialize / tools/list / tools/call؛ کارت و متن اصلی CRM شده‌اند. F`src/modules/settings/mcp-and-apis/constants/McpSetup.ts` دستور اتصال Manual/CRM دارد.
**شاهد باز تاریخی:** W`src/app/.well-known/api-catalog/route.ts:44` لینک `https://twenty.com/.well-known/mcp/server-card.json`؛ W`public/.well-known/mcp/server-card.json` هویت، لینک قبلی و placeholder؛ W`public/llms.txt` ارجاعات old app/docs/legal؛ server `well-known.controller.ts:32,59` از `getRequestBaseUrl` (protocol و Host درخواست) کارت را می‌سازد. توضیح PLAN دربارهٔ SERVER_URL به‌تنهایی برای origin واقعی دقیق نیست. Help URL از تنظیم frontend/server می‌آید؛ اعتبار Host، reverse proxy، tenant و origin مستقل لازم است.
- کاتالوگ website، server card و help/llms از origin واقعی معتبر همان نصب و مسیر مستندات مستقل ساخته شوند؛ نه default فروشنده یا آدرس ساختگی. server discovery و OAuth حذف نشوند. metadata verification Microsoft/OpenAI فقط با حساب/دامنهٔ متعلق و تأییدشده؛ مدرک مالکیت جعل نشود.
- `packages/twenty-agent-skills/.mcp.json` دیگر server خارجی ندارد؛ `.codex-plugin/plugin.json` هنوز هویت/مخزن اصلی را دارد. اثبات عدم توزیع افزونهٔ بالادستی در CRM، یا افزونهٔ مستقل جداگانه و مجاز؛ attribution حقیقی حفظ شود.
- تست F00: دو Workspace، discovery صحیح در proxy و direct، OAuth و API key/Bearer، initialize، tools/list، tools/call خواندن/نوشتن مصنوعی مجاز؛ رد token نامعتبر/غایب، scope و Workspace غیرمجاز؛ stream/پروتکل موجود، عدم قرار دادن توکن در URL و صفر تماس ممنوع؛ اتصال یک client سازگار واقعی به همان نصب. تغییر آدرس client قدیمی مستند شود. این گام حذف MCP نیست.

### R03 · P0 · N00/N01/N02 — پوشش خروجی شبکه و قابلیت‌های عادی

**شاهد:** S`src/block-upstream-hosts.ts` کنترل سوکت/DNS مقصد نام‌دار؛ F`src/block-upstream-destinations.ts` کنترل fetch/XHR/Beacon/WebSocket/EventSource/Worker/link/form. شاهد قبلی [N00](./HANDOFF-N00.md) و [N01](./PROGRESS-2026-12-28.md) ایزوله است، نه پوشش هر redirect/subresource و فرایند ساخته‌شده. IP مستقیم، DNS/پراکسی، browser redirect، CSS/image/iframe، service worker و فرایند مستقل را در محل مناسب ممیزی کنید؛ IP/CDN مشترک را به‌صورت کلی نبندید.
- مسیر مستقیم، proxy CONNECT، redirect/retry، safe mode روشن/خاموش، SDK، HTTP/Workflow tool، CalDAV، worker و cron. Compose/Helm/K8s و محدودیت‌های آفلاین قدیمی را در تنظیمات build بررسی کنید، نه تغییر production.
- مثبت: ارسال آزمایشی مستقل SMS، بله، تلگرام با config فعلی؛ ایمیل، AI، تقویم، OAuth، HTTP/API مشتری، webhook و پرداخت هرکدام با fixture مصنوعی. منفی: صفر DNS/dispatch اختصاصی ممنوع، صفر credential leak؛ auth/SSRF و isolation برقرار. سرویس معتبر دیگری قطع نشود.
- Reporting: [HANDOFF-N02](./HANDOFF-N02.md) ۱۹ تست پیشین و تست lifecycle SDK محلی؛ شناسه‌ها محدود به endpoint محلی معتبر شده‌اند. یکپارچگی init/reload و header/DSN/Replay را بررسی کنید؛ اگر نصب از گزارش‌گیر مستقل استفاده می‌کند، قرارداد مصوب حریم خصوصی، رفتار عادی و نبود شناسه در مقصد نامجاز آزموده شود. باز کردن ارسال داده به مقصد نامعتبر مجاز نیست.

### R04 · P0 · N02 — Marketplace، نصب و اجرای توابع

**اصلاح جدید قبلاً انجام شده:** [`87efbd00`](https://github.com/mrnikiemami-code/crm-platform/commit/87efbd00df8c998426d3ebb3c7a0cd0e9a0975d5) shared BLOCKED_OUTBOUND_DOMAINS و preload `yarn-engine/.yarn/check-destination.cjs` را در Yarn محلی و مسیر بسته‌بندی Lambda وصل کرده است. هویت تابع Lambda با محتوای سیاست تغییر می‌کند. [AUDIT-N02-PACKAGE-INSTALL](./AUDIT-N02-PACKAGE-INSTALL.md) گزارش یک آزمون ترکیبی Yarn 4.9.2 روی Node 22/24، ۳۲ آزمون قبلی رجیستری/CDN، دانلود مثبت مستقل و صفر CONNECT ممنوع پس از اصلاح دارد؛ انتشار AWS واقعی، دیتابیس، صف و build کامل انجام نشده‌اند. وابستگی معمول registry.yarnpkg.com / npm و CDN مستقل ممنوع نیستند. APP_REGISTRY_URL/CDN_URL و YARN_NPM_REGISTRY_SERVER قراردادهای جدا دارند. lockfile `__archiveUrl` و cache با حفظ محتوا و policy مؤثر تست شده‌اند؛ فرایندهای مستقل مثل Git هنوز جدا بررسی شوند.
- در محیط یکپارچه: نصب از UI، ثبت پایدار و rollback در شکست، اجرای اولین تابع، upgrade/uninstall، cache سرد و گرم، Worker، بستهٔ واقعی Lambda و مسیر نصب‌کننده در صورت استفاده، نسخهٔ جدید تابع و egress واقعی آزمایشی. آزمون مثبت رجیستری/CDN مستقل بدون مجوز دوم، منفی redirect/host ممنوع و عدم انتشار token.
- [CATALOG-PARITY](./CATALOG-PARITY.md) ۲۱ manifest سورس و ۱۳ آزمون برابری قبلی؛ برابری کاتالوگ actual registry، discovery بر اساس keyword مستقل و آیکون/Markdown/gallery/signed URL هنوز باید در build بررسی شود. cache قدیمی، انقضا و permission دارایی‌ها؛ provenance GitHub/Claim مستقل و scope قبلی حفظ شوند.
- دست‌نزدن به قرارداد manifest، شناسهٔ app، دادهٔ واقعی، URLهای ذخیره‌شدهٔ کاربر. تکمیل نصب صرفاً با download مثبت پذیرفته نیست.

### R05 · P0 · F00/L01 — Enterprise، لایسنس و پرداخت

**شاهد:** S`src/engine/core-modules/twenty-config/config-variables.ts:2187` ENTERPRISE_API_URL پیش‌فرض خالی؛ `enterprise/services/enterprise-plan.service.ts:279–322` درخواست اعتبارسنجی و بازگشت false در نبود endpoint، و انقضای توکن بدون reissue. متدهای گزارش seat، release و وضعیت نیز نیازمند بررسی قراردادند. در نصب دارای entitlement معتبر، ریسک قطع قابلیت پس از انقضا وجود دارد اگر صادرکنندهٔ مجاز مستقل در دسترس نباشد؛ انقضای واقعی یا استفادهٔ کاربر از آن ثابت نشده.
- مالک، صادرکننده/endpoint و مجوز معتبر قانونی و سازگار را مشخص کند. بررسی renewal/seat/release/status، قرارداد redirect و عدم افشای token. نه تغییر کلید امضا یا مجوز، نه ساخت entitlement، نه bypass و نه حذف feature مستلزم مجوز.
- W`src/app/api/enterprise/checkout/route.ts:29–59` successUrl خام config/request؛ W`src/app/api/enterprise/portal/route.ts:52–63` frontendUrl خام و returnUrl الحاقی. URL بازگشت به نصب معتبر، بدون تغییر checkout و auth، Stripe sandbox/fixture، خطا و retry، کلید غایب/نامعتبر، renewal نزدیک انقضا. پرداخت واقعی انجام نشود.

### R06 · P0 · N01/N02 — Partner Marketplace و webhook وب‌سایت

**شاهد:** W`src/partners-marketplace/partners-api-fetch.ts:7–22` تنظیم TWENTY_PARTNERS_API_URL/KEY، fetch خام و Bearer و جسم خطا؛ W`src/platform/http/create-webhook-forwarding-route.ts:11–14,134–189` مقصد z.url، X-Application-Secret و اطلاعات فرم، raw upstreamBody در مسیر خطا؛ `fetch-with-timeout.ts:16` fetch بدون منع redirect. این‌ها شاهد سورس و ریسک‌اند، نه تماس یا افشای اثبات‌شده. booking و CTA شریک و image links نیز بررسی شوند.
- مقصد مستقل معتبر با همان قرارداد و تنظیم موجود؛ alias config برای نصب قدیمی در صورت نیاز؛ عدم ارسال secret/body به Twenty یا redirect نامعتبر، log حداقلی بدون payload. حفظ validation، schema، پاسخ کاربر، rate limit، timeout و مسیر partner application/client brief. اگر config نیست فقط همان اتصال fail-closed با دلیل و مسیر فعال‌سازی، نه حذف فرم.
- تست مثبت API/booking و ارسال فرم مصنوعی به receiver مستقل؛ منفی host ممنوع، redirect، auth نامعتبر، timeout و پاسخ غیرموفق؛ حفظ خطا و پاسخ عادی. signed URLs و تقویم مستقل شریک قطع نشوند.

### R07 · P0/P1 · L01 — اسناد حقوقی و security contact

**شاهد:** F`src/modules/auth/utils/getTwentyWebsiteUrl.ts:7` `https://twenty.com` برای شرایط/حریم خصوصی؛ F`src/modules/auth/sign-in-up/components/FooterNote.tsx:87` DPA قبلی؛ W`public/.well-known/security.txt` canonical/contact قبلی. نام دو فایل DPA به CRM تغییر کرده، ولی اعتبار محتوای سند و پذیرش را اثبات نمی‌کند.
- OWNER: نسخهٔ مصوب Terms/Privacy/DPA، هویت پردازش‌کننده و security contact/canonical. لینک صحیح با نسخه و زبان، حفظ رفتار پذیرش و لینک لازم. متن حقوقی/امضای جعلی، حذف لینک همراه با ادعای پذیرش یا پاک‌کردن attribution/مجوز ممنوع. بررسی legal notice بسته. تست signup/login و کلیک در build، صفر URL اختصاصی قدیمی؛ بدون متن مصوب انتشار این مسیر بسته نشود.

### R08 · P0 · G00/N00 — CI/CD، ترجمهٔ ابری و استقرار Website

**شاهد:** W`wrangler.jsonc` دامنه‌های twenty-main.com/twenty.com، نام Worker/R2 و پیش‌نمایش قدیمی؛ `next.config.ts:43` remotePatterns twenty-icons.com. وجود این تنظیمات به‌تنهایی به معنای تماس واقعی نیست. Workflowهای زیر dispatch یا مقصد پیشین دارند:
- `.github/workflows/website-preview-dispatch.yaml:55,87` و `cd-storybook-ui.yaml:74`: twentyhq/twenty-factory؛ `preview-env-dispatch.yaml:87`: twentyhq/ci-public؛ `cd-deploy-main.yaml:37` / `cd-deploy-tag.yaml:35` / `ci-ai-catalog-sync.yaml:96` / `ci-dpa-subprocessors-sync.yaml:79`: twentyhq/twenty-infra.
- `i18n-push.yaml:94` و `website-i18n-push.yaml:89`: twenty.api.crowdin.com، همراه push/pull و شمارهٔ پروژهٔ قدیمی. `ci-agent-skills.yaml:111,195` شرط upstream و نصب skill از مخزن قبلی. trigger/شرط و secret واقعی اجرا شدن این workflowها را تعیین می‌کند؛ اجرای آن‌ها در این ممیزی اثبات نشده.
- OWNER: محیط مستقل، originهای build/runtime، R2/preview، repository workflow و پروژهٔ ترجمهٔ خود CRM. مصرف‌کنندهٔ CDN قدیمی را بررسی کنید؛ config صحیح مالک جایگزین گردد، یا Workflow اختصاصی upstream به شکل مستند از توزیع/trigger CRM کنار گذاشته شود و معادل لازم حفظ گردد. تست معمول CI، ترجمه و build مستقل باید بماند؛ نه کپی secret، نه dispatch/deploy واقعی در شاخهٔ معمار. CI ref/trigger dry-run/fixture و build، بدون ارسال source یا credentials به حساب قبلی.

### R09 · P1 · A01/A03 — دستیار، Python و دادهٔ استاندارد

**شاهد:** توضیح SearchHelpCenter و متن Helper و seed در سورس CRM و راهنمای داخلی؛ session جدید با alias قدیم و CRMHelper/env جدید در Python. اسکریپت ذخیره‌شدهٔ قدیمی ممکن است مستقیم env قدیمی را بخواند؛ اثبات compatibility لازم است، نه بازنویسی کد کاربر.
- Workspace تازه و قدیمی با fixture، چهار عمل list/read/lookup/bulk، session isolation، Python نمونهٔ جدید و قدیمی، tool error، prompt نهایی در فارسی و انگلیسی. جست‌وجوی راهنمای built-in با اینترنت قطع. حفظ ids، scope و user history؛ عدم سانسور تاریخچه/محتوای قانونی و کاربر.

### R10 · P1 · U01/U02/U03/E01 — رابط کاربری و پیام‌ها

**شاهد سورس:** متون ورود/404/Import، مثال DNS، پرداخت، Community Help، App/Claim عمدتاً خنثی شده‌اند؛ موضوع پنج ایمیل دعوت، تأیید، سه یادآور CRM شده است (billing-reminder.service.ts:327,344,359 و مسیرهای دعوت/تأیید). AboutCrm و alias سازگار در سورس.
- DOM/screenshot فارسی و انگلیسی، عنوان تب، tooltip، خطا/placeholder و billing/Marketplace Claim واقعی با fixture. ایمیل subject، HTML، plain و لینک صحیح با transport حافظه‌ای؛ صفر ارسال واقعی و صفر تصویر خارجی ممنوع. در کنار ترجمه و کنترل دسترسی، نه فقط grep.

### R11 · P1 · Website — محتوا، SEO و CTA

**شاهد:** W`src/sections/faq/faq.data.ts:11–35` متن Twenty و ادعاهای کسب‌وکار قدیمی؛ partner FAQ، قیمت، case study و ادعای certification و community و SITE_URLS باقی باید بررسی شوند. SEO/canonical/CTA قبلاً اصلاح شده؛ [HANDOFF-N02](./HANDOFF-N02.md) ۳۳ آزمون مستقل در commit `7e348fc0` ثبت کرده، نه Next build/Lingui/React کامل. FAQ schema قبلاً موقتاً حذف شده؛ مقصد CTA بدون config مخفی/ناموجود است، تکمیل F00 محسوب نمی‌شود.
- محتوای واقعی تاییدشدهٔ مالک (قیمت، مدارک/ادعا و نام مشتری بدون جعل)، FAQ neutral و schema معتبر، OG/canonical/robots/sitemap/docs مستقل، call-to-action و مسیر نصب/ثبت‌نام معتبر؛ در build و مرورگر آزمون شود. عدم config و به‌کارگیری config صحیح هر دو، بدون fallback قدیمی؛ به قابلیت‌های موجود و لینک حقوقی صدمه نزنید.

### R12 · P1 · I01 — کاتالوگ‌ها و ترجمه

**وضعیت: بسته (CLOSED)** — استخراج و کامپایل رسمی ۱۱۹ PO و ۱۱۹ TS؛ ۳۵ locale برای فرانت/سرور/ایمیل و ۱۴ locale وب‌سایت. تمام ۳۷۸ ترجمهٔ فارسی تکمیل و گارد صفر fallback فارسی فعال شد؛ [CI کاتالوگ‌ها](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52446093280) (۱۲ رندر ایمیل FA/EN و تغییر locale). Build کامل Next، تولید ۳۴۳ صفحه و کنترل manifest مسیرها و ۱۴ locale: [CI وب‌سایت](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52448406194). ارجاعات واقعی تاریخی/حقوقی دست‌نخورده‌اند؛ fallback پیکربندی‌شده در دیگر زبان‌ها حفظ شده است. بدون ارتباط Crowdin، ارسال واقعی، استقرار یا تغییر شاخهٔ کلاد. Companion در دامنهٔ بسته‌بندی R13 بررسی می‌شود.

[کاتالوگ مبنا](./catalogs.tsv) ۱۲۰ PO، ۱۱۹ TS generated و ۳۵ زبان هر بخش front/server؛ وب‌سایت نیز کاتالوگ generated جدا دارد. به‌روزرسانی برخی متن‌های سورس/ترجمهٔ fixture به معنی compile همهٔ کاتالوگ‌ها نیست.
- پس از R02/R07/R09–11، extract/compile رسمی همان پروژه در محیط مستقل، بدون دستکاری hash دستی؛ بررسی کلیدهای فعال، fallback و حذف متن قدیمی تنها در خروجی CRM. فارسی و انگلیسی و ۳۵ زبان front/server، همهٔ زبان‌های واقعی website؛ رندر ایمیل/فرانت و website با locale switch. پروژهٔ ترجمه وابسته به حساب Twenty نباشد (R08).

### R13 · P1 · V01 — لوگو، PWA، تصاویر و بسته‌بندی

[HANDOFF-V01](./HANDOFF-V01.md) بازبینی قبلی ۱۹۷ تصویر و جایگزینی ۱۱۲ دارایی PWA (۶ Android، ۲۶ iOS، ۸۰ Windows) را ثبت کرده؛ بازبینی‌های اضافه و تست‌های مستقل گزارش شده‌اند. در ۲۰ مسیر تاریخی actions: front `public/images/integrations/twenty-logo.svg` و دو SVG star در UI دیگر در مسیر تاریخی نبودند؛ ۱۷ مسیر شامل ۱۱ دارایی agent-skills/app integrations/companion/docs، چهار منبع آیکون/alias و دو SVG website هنوز نام قدیمی دارند. نام فایل اثبات نمایش لوگو یا نشت نیست.
- inventory واقعی artifact و contact sheet، فایل‌های name-neutral، website hero/footer از جمله `/models/footer.glb`، OG، PWA fresh/upgrade، favicon، onboarding، sidebar، light/dark و ایمیل. assetهای لازم بدون 404؛ cache قبلی و gallery/تصاویر شریک و اجزای ضروری. برای companion/docs/agent plugin و دارایی‌های ancillary، اگر توزیع می‌شوند اصلاح مجاز، وگرنه شاهد OUT_OF_DISTRIBUTION؛ مجوز و آثار شخص ثالث دست‌نخورده.

### R14 · P2 · N03/T01 — سازگاری و نام‌های داخلی

**شاهد:** `call-webhook.job.ts:92–98` هدرهای X-Twenty-Webhook-* بخشی از قرارداد گیرنده‌اند. aliasهای `WhatIsTwenty` و `isTwentyStandardApplication`، property قدیمی `allowRequestsToTwentyIcons` و نام مسیرهای داخلی لزوماً تماس یا برند نمایشی نیستند؛ نام Twenty در مجوز/شناسه/امضا نیز دلیل حذف نیست.
- N03: CONTRACT/COMPATIBILITY؛ نسخه‌بندی فقط با موافقت مالک/گیرنده؛ امضای معتبر و بدنه/nonce/timestamp همان، گیرندهٔ قدیم و جدید. بدون توافق هدرها را نگه دارید.
- T01: ابتدا نماد داخلی بعد از ثبات، سپس در صورت لزوم جدول import/export، TS/Nx/Yarn/Docker/CI؛ build و typecheck مصرف‌کنندگان صفر import شکسته. exportهای هر دو شاخه و shared policy جدید حفظ شود. نام package منتشرشده، شناسهٔ object/app، schema، migration، جدول، signing key و history دست نخورده. برای هر مورد COMPATIBILITY یا PRESERVE_LICENSE شاهد، نه rename کور.

### R15 · P0 · G99/F00 — پذیرش نهایی و تحویل قابل ادامه

- ابتدا G00 روی checkout معمار و همین مبنا؛ R01/R02/R06 و R08 را با commit مستقل و تست مثبت/منفی انجام دهید؛ R03/R04 را تکمیل کنید؛ R05/R07 به موازات تهیهٔ مدارک مالک. پس از آن R09–R13؛ R14 آخر و بدون تغییر قرارداد عمومی. هیچ گام مالک‌محور یا verification به عنوان DONE علامت نخورد.
- پیش از merge: وضعیت هر ردیف G00، diff محدود، command/test outcome و SHA، config لازم، موارد باز و نقطهٔ ادامه در HANDOFF. G99 در شاخهٔ معمار نیازمند شواهد و امضای مالک طبق PLAN است. بعد از merge توسط مسئول شاخهٔ کلاد، همان اسکن مجدداً روی SHA حاصل اجرا شود؛ build/typecheck/lint/Jest مرتبط در محیط checkout کامل (front/server/worker/website و بسته‌های توزیعی). تعارض صادرات shared utils و تغییرات کلاد حفظ شوند؛ no deploy در این ممیزی.
- در build حاصل merge: MCP E2E، UI/API/permission دو Workspace، AI و Help، ایمیل/تقویم، SMS/بله/Telegram، webhook/HTTP/Workflow، Marketplace lifecycle، پرداخت و اعتبار مجوز در sandbox، session/PWA/locale، صفر تماس ممنوع در کل مسیرهای کنترل‌شده و صفر feature regression. خطای auth/tenant و مسیر مجاز هر capability ضروری است. config غایب که قابلیت را بی‌کار می‌کند با وضعیت OPEN و مسیر فعال‌سازی ثبت شود؛ نه نتیجهٔ موفق.
- G99 فقط پس از شاهد مثبت هر قابلیت و scope حفاظتی منفی، نبود ردیف بی‌تصمیم، اسکن artifact، review و ثبت نتیجهٔ owner؛ نه با اسکن واژه یا تعداد تست fixture. در صورت شکست، مرحلهٔ دقیق و مسیر بازگشت commit مستقل ثبت شود.

## ۴ — اطلاعاتی که مالک/کلاد باید برای پذیرش فراهم کند

۱. origin عمومی CRM/API، website، docs و proxy/tenant مالک؛ مقصدهای app/CTA/MCP discovery.  
۲. صادرکننده و اعتبارنامهٔ مجاز Enterprise و پرداخت آزمایشی، بدون تغییر مجوز یا امضا.  
۳. مقصد مستقل registry/CDN و اگر نیاز است Yarn registry، Partner API و webhookهای فرم، reporting، و سرویس‌های از قبل تنظیم‌شده؛ نه تغییر داده یا مجوز اضافی.  
۴. اسناد Terms/Privacy/DPA و security contact مصوب؛ مالکیت verification و assetها، مجوز و انتساب قانونی.  
۵. CI/CD و حساب‌های preview/translation/R2 مستقل، محتوای website و تصمیم compatibility N03/T01.  
هیچ مقدار secret، توکن واقعی یا دادهٔ کاربر در این گزارش لازم نیست. تا تأمین موارد لازم، همان قابلیت مرتبط OPEN بماند.

## ۵ — ادامهٔ عملیاتی

نقطهٔ آغاز مجری بعد: G00 و R01/R02؛ ادامهٔ مستقیم به R06/R08. از [HANDOFF-N02](./HANDOFF-N02.md) و [AUDIT-N02-PACKAGE-INSTALL](./AUDIT-N02-PACKAGE-INSTALL.md) استفاده شود؛ اصلاح Yarn ثبت‌شده را دوباره بازنویسی نکنید. برای هر واحد commit مستقل و HANDOFF با شاهد مثبت/منفی و محدودیت محیط. ثبت این audit فقط مستندات است: بدون تغییر کد اجرایی، زیرساخت، داده یا شاخهٔ کلاد.

## پیگیری پس از مبنای ممیزی — A01

به‌روزرسانی A01: هویت دستیار، دانش داخلی و سازگاری خواندنی پیش‌فرض قدیمی با ۱۱ تست مستقل تحویل شدند؛ [HANDOFF-A01](./HANDOFF-A01.md) را ببینید. F00/G99 و A02/A03 مستقل باز هستند. بخش A01 از R09 در محدودهٔ سورس/آزمون ایزوله بسته شده است؛ معیار پذیرش یکپارچه هنوز متعلق به F00/G99 است. گزارش بالا وضعیت مبنای تاریخی خود را حفظ می‌کند. هیچ دادهٔ عملیاتی یا پیکربندی مدل تغییر نکرده است.

## پیگیری R03/R04

- [HANDOFF-R03](./HANDOFF-R03.md): اصلاح عبور از پراکسی خام، ۲۹ آزمون Node، ۴ آزمون service adapters، Chromium و ۲ آزمون SDK موفق؛ پذیرش مرزی و خدمات واقعی باز.
- [HANDOFF-R04](./HANDOFF-R04.md): ۳۲ آزمون رجیستری/CDN و یک آزمون ترکیبی npm/Yarn/نصب و اجرای واقعی تابع محلی موفق؛ کنترل child محلی و CI مستقل شاخه ثبت شد. پذیرش DB/Worker/UI/AWS و G99 تا شواهد یکپارچه باز است.

به‌روزرسانی R09: **بسته در محدودهٔ معماری (CLOSED — SOURCE/FIXTURE/CI)**. A03 (Python و مهارت‌های استاندارد) با ۷ آزمون مستقل موفق و ۱۱ آزمون بازگشتی A01 تحویل شد؛ [CI موفق روی `19c07118`](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52454925230). [HANDOFF-R09](./HANDOFF-R09.md) مرجع تغییر، تست و ادامه است. F00/G99 با DB، guard واقعی MCP، مدل فارسی/انگلیسی و E2B مجاز در صورت فعال‌بودن، همچنان باز است. مبنای ممیزی بالا بازنویسی نشده است.
