# تحویل R09 — دستیار، Python و داده‌های استاندارد

مبنا: `e055fc5307e10c6438203e8e93121d11d97ae0e9` شاخهٔ معمار. **وضعیت: بسته در محدودهٔ معماری (SOURCE + ISOLATED FIXTURES + CI VERIFIED) / F00-G99 ACCEPTANCE OPEN**. ادامهٔ [A01](./HANDOFF-A01.md)، نه بازنویسی دستیار یا تاریخچه. شاخهٔ کلاد، داده‌های عملیاتی، تنظیم مدل، مجوزها، نقش‌ها، schema، شناسه‌ها و استقرار تغییر نکردند.

## تغییرات و دلیل آنها

- Python جدید از `crm`، `CRMHelper`، `CRM_SERVER_URL` و `CRM_API_TOKEN` استفاده می‌کند. کاتالوگ واقعی MCP دو سطح دارد: ابزارهای native و catalog workspace. `list_tools()` که راهنمای قدیمی وعده داده بود اما helper نداشت، اکنون از `get_tool_catalog` همان workspace و با همان توکن، فهرست مجاز را می‌گیرد؛ `call_tool` هر هفت نام native را مستقیم و سایر نام‌ها را از `execute_tool` اجرا می‌کند. هیچ ابزار یا guard حذف/تغییر نشده است. خطای JSON-RPC، خطای `isError` حتی با متن غیر JSON و failure envelope، به خطای Python تبدیل می‌شوند؛ HTTP redirect دنبال نمی‌شود. `lookup_by` فیلد تطبیق و id را حتی در select سفارشی می‌خواهد؛ `bulk_upsert` همچنان حداکثر ۲۰۰ رکورد در batch و شمارش شکست/موفقیت با offset دارد؛ پاسخ ناقص شمارش نادیده گرفته نمی‌شود.
- مقصد bridge همان `SERVER_URL` محلی/instance است؛ فقط HTTP(S) معتبر بدون userinfo، fragment، query، کاراکتر مبهم یا دامنهٔ مسدود پذیرفته می‌شود، قبل از صدور توکن. JWT پنج دقیقه، scope workspace/member/user، فایل‌ها، خروجی، قرارداد `workspaceId:threadId` و source اصلی در history همان قبلی‌اند. این کنترل مخصوص bridge است؛ به معنی firewall برای کد دلخواه Python نیست.
- اسکریپت ذخیره‌شده به دست کاربر بازنویسی نمی‌شود. نام‌های قدیمی object/class/env برای سلولی که صریحاً آنها را ارجاع می‌دهد یا sandbox قبلاً helper پیش‌فرض قدیمی داشته، به‌صورت محلی و سازگار فعال می‌شوند؛ برای ادامهٔ توابع تعریف‌شده در سلول‌های قبلی، در همان session می‌مانند و روی هر اجرا توکن/URL تازه می‌گیرند. session کاملاً جدید CRM-only این aliasها را نمی‌گیرد؛ تغییر متغیر هم‌نام توسط کاربر حفظ می‌شود. تشخیص literal عامدانه محافظه‌کار است (حتی در متن سلول)، و نام پویا در نخستین سلول بدون ارجاع صریح شامل تضمین نیست. این سازگاری داخلی ربطی به تماس خارجی با Twenty ندارد.
- E2B: tag جدید حفظ، فقط legacy tag برای session موجود خوانده می‌شود. اگر sandbox جدید قابل اتصال نیست، sandbox قدیمی همان scope می‌تواند بازیابی شود؛ دو tag متعارض/متعلق به workspace دیگر قابل reuse/release نیستند. sweep فقط tag غیرخالی و سازگار را در نظر می‌گیرد. ایجاد session تازه فقط tag جدید دارد؛ release قبلی هر دو tag را می‌شناسد. هیچ sandbox واقعی ایجاد، resume یا حذف نشده است.
- استانداردهای `data-manipulation` و `code-interpreter` در منبع واحد Markdown قرار گرفتند. UUID، نام، label، flags و application ID ثابت‌اند. پیش‌فرض خام تاریخی از مبنای `7010fb7f` و نسخهٔ CRM قبل از R09 فقط با SHA-256 کامل و تطبیق application استاندارد، شناسهٔ مهارت، نام، isSystem و isCustom در مسیر خواندن DTO و skill service به مقدار فعلی resolve می‌شود. دادهٔ سفارشی، حتی یک فاصلهٔ اضافه، دست‌نخورده؛ write/migration یا replace سراسری نداریم. Fingerprintهای کامل در resolver و تست بازتولید می‌شوند.

## شواهد آزمون

Node 24.24.0، Python 3.12 و requests 2.32.5؛ **۷ تست R09 موفق، صفر شکست** و **۱۱ تست A01 موفق، صفر شکست** (۱۸ مجموع). اجرای واقعی tool/service/LocalDriver و Python با HTTP loopback، دادهٔ مصنوعی، JWT signer/مخزن فایل و DI fixture است؛ کاتالوگ، read/list، lookup nested (۲۰۱ کلید یکتا و دو batch)، bulk (۲۰۱ رکورد، ۲۰۰+۱)، scope دو workspace و thread مستقل، script قدیمی/جدید و تابع ذخیره‌شده، خروجی فایل و history اصلی، خطای native و catalog، عدم ارسال credential به redirect، عدم صدور token برای origin ممنوع، E2B metadata fixture و خواندن پیش‌فرض‌های استاندارد تازه/قدیمی و نمونهٔ سفارشی. A01 شامل کمک محلی با fetch مسدود، جست‌وجوی فارسی، خروجی داخلی و بررسی source prompt/assembler است.

برای تکرار مستقل از وابستگی‌های workspace، از ریشهٔ checkout:
```sh
R09_TMP="$(mktemp -d)"
python3 -m venv "$R09_TMP/venv"
"$R09_TMP/venv/bin/pip" install requests==2.32.5
npm install --prefix "$R09_TMP" --ignore-scripts --no-audit --no-fund esbuild@0.28.2 zod@4.6.7
cp scripts/check-r09-python-compatibility.mjs "$R09_TMP/"
env -i PATH="$R09_TMP/venv/bin:$PATH" HOME="$R09_TMP" node "$R09_TMP/check-r09-python-compatibility.mjs" "$PWD"
node --test scripts/check-helper-brand-identity.mjs
```

Workflow `crm-r09-python.yml` فقط روی شاخهٔ معمار برای fixtureها تعریف شده است، بدون deploy و بدون secret. [CI موفق روی کامیت `19c07118`](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52454925230): job fixtures و همهٔ مراحل آن با conclusion=success پایان یافتند. نصب وابستگی تست از registry عمومی است؛ اجرای Python fixture فقط loopback و دادهٔ مصنوعی دارد. تست A01 کمک داخلی را با شبکهٔ مسدود بررسی می‌کند.

## مرز پذیرش و نقطهٔ ادامه

در تحویل F00/G99، پس از merge و build مستقل توسط کلاد، workspace تازه و workspace آزمایشی قدیمی با دادهٔ مصنوعی واقعی در DB، چهار عمل MCP با نقش مجاز و غیرمجاز و UI/LLM فارسی و انگلیسی (معرفی Helper و جست‌وجوی کمک داخلی با اینترنت بیرونی قطع) و E2B واقعی در حساب مجاز در صورت فعال‌بودن driver، مجدداً تست شوند؛ جریان لینک فایل، guard auth واقعی، seed/update و typecheck/build کامل تأیید شود. این محیط فاقد DB/E2B/مدل واقعی است و تست fixture جانشین آنها نیست. LOCAL driver برای dev است و sandbox امنیتی مستقل محسوب نمی‌شود. پذیرش نهایی یا صفر تماس دلخواه E2B اثبات نشده است. اگر پیش‌فرض تاریخی دیگری یافت شد تنها با شاهد دقیق و fingerprint مستقل اضافه شود. تغییر شاخهٔ کلاد، اجرای production و حذف داده/تاریخچه مجاز نیست.
