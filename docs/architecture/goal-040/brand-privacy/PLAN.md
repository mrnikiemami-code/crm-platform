# نقشهٔ اجرایی حذف برند و قطع ارسال به سرویس‌های بالادستی

۲۰۲۶-۱۲-۳۰ — [تحویل نهایی شاخهٔ معمار و دستورهای اجرای مجدد](./HANDOFF-R15.md). قفل Enterprise حفظ می‌شود. برای F00 کنترل خاموش‌بودن و نبود ارسال را انجام دهید. فعال‌سازی Enterprise یا فراخوانی سرویس قبلی جزو آزمون نیست.

مبنای ممیزی `7010fb7fd3f268d3611b7655199b554d45dfdb35` روی شاخهٔ `audit/issue-6-record-access-7fb3f3b98e3` است. وضعیت انتشار **BLOCKED** است. اصلاحات قبلی را نگه دارید. روی شاخهٔ کلاد، DEV، پایگاه داده، مجوزها و تاریخچهٔ Git تغییری ندهید.

## N00 — منع اختصاصی ارتباط با Twenty

**تصمیم نهایی مالک** — این بخش جایگزین قطع سراسری و فهرست مجاز مدیریتی است. سرویس‌هایی که در خود CRM تنظیم می‌شوند با همان تنظیمات، اعتبارنامه و دسترسی موجود کار می‌کنند. مجوز دوم، پنل تازه، ثبت دامنه یا تغییر کد برای هر سرویس لازم نیست. این تصمیم ایجاد اتصال‌های غایب یا فعال‌کردن سرویس‌های خاموش را تجویز نمی‌کند.

- N00.1 — فقط دامنه‌های متعلق به Twenty، زیردامنه‌ها و مقصدهای اختصاصی شناخته‌شدهٔ آن مسدود شوند. برای میزبان مشترک فقط مسیر متعلق به فروشنده را در محل شناخت آن محدود کنید. شباهت اسمی، خارجی‌بودن یا استفاده از یک CDN مشترک دلیل منع نیست. قاعدهٔ منع با تنظیم سرویس لغو نشود.
- N00.2 — محدودیت‌های آفلاین Node، مرورگر، Compose و Kubernetes را بردارید. حفاظت‌های مستقل شامل احراز هویت، تفکیک فضای کاری، SSRF، کنترل دسترسی، اعتبارسنجی webhook و محافظت از توکن‌ها حفظ شوند. از تغییر تنظیمات یا داده‌های کاربران خودداری کنید.
- N00.3 — در N01 و N02 مسیر مستقیم، پراکسی، تغییر مسیر، تلاش مجدد، SDK، Worker و مرورگر را با مقصدهای ساختگی بسنجید. برای میزبان ممنوع پیش از DNS و ارسال توقف را اثبات کنید. در مقصد مجاز سلامت پاسخ، هدر، بدنه و رفتار عادی را بدون ثبت اسرار کنترل کنید.
- N00.4 — برای پیامک، بله و تلگرام هر یک آزمون مثبت مستقل از مسیر تنظیم عادی و بدون مجوز دوم لازم است. ایمیل، هوش مصنوعی، پرداخت، OAuth، API مشتری و وب‌هوک نیز تابع تنظیمات عادی خود هستند. در آزمون‌ها از داده و گیرندهٔ مصنوعی استفاده کنید. ارسال واقعی یا استقرار عملیاتی در این کار مجاز نیست.

[وضعیت تحویل و آزمون](./HANDOFF-N00.md) را ابتدا بخوانید. G99 تا ثبت شواهد یکپارچه باز است.

## F00 — گیت اجباری حفظ قابلیت‌ها (دستور مالک)

هدف این طرح حذف برند و وابستگی اختصاصی Twenty است، **نه حذف امکانات CRM**. این گیت از این پس در تمام واحدهای کار، از جمله A02، N01، N02، V01 و G99، الزامی است.

- مسیرهای کاری موجود، endpointها، عملیات، قراردادهای عمومی، قابلیت‌های AI/MCP، SDK/API، ایمیل و تقویم، پیامک/بله/تلگرام، webhook، automation/workflow، Marketplace، پرداخت و مجوزها را حفظ کنید. نام داخلی یا مسیر سازگاری صرفاً به دلیل وجود واژهٔ قبلی تغییر نکند. دادهٔ کاربر، schema، token، scope، role، tenant/workspace isolation، کنترل مجوز و تنظیمات معتبر موجود تغییر نکند. N00 فقط مقصد اختصاصی ممنوع را قطع می‌کند؛ هیچ فهرست مجاز دوم یا مجوز مدیریتی تازه نسازید.
- مقصد متعلق به Twenty با سرویس مستقل مالک با همان قرارداد جایگزین شود. اگر مقصد مستقل هنوز تنظیم نشده، فقط همان اتصال غایب fail-closed بماند و دلیل، کلید تنظیم، رفتار کاربر و مسیر فعال‌سازی در HANDOFF ثبت شوند؛ قابلیت، مسیر و سازوکار تنظیم حذف نشوند. این حالت **تکمیل قابلیت محسوب نمی‌شود**. هر گزینه یا قابلیت عمداً غیرفعال، حذف یا تغییری که قرارداد/رفتار کاربر را بشکند پیش از اجرا نیاز به تصمیم صریح مالک دارد.
- برای هر commit یک شاهد مثبت عملکرد با تنظیمات معتبر و یک شاهد منفی منع ارتباط Twenty/احراز هویت نامعتبر/عدم دسترسی مرتبط تهیه کنید. نتیجهٔ مورد انتظار قبل و بعد، دستور و تعداد تست اجراشده، محدودیت محیط، تغییر config موردنیاز و کار باز را در HANDOFF همان گام بنویسید. «تست مستقل پاس شد» به معنی تأیید runtime، مرورگر، بیلد یا E2E نیست.
- قبل از انتشار حاصل مرج معمار و کلاد، build/typecheck و smoke/E2E قابلیت‌های درگیر با fixture مصنوعی و تنظیمات مستقل معتبر اجرا شود. قابلیت‌ای که کار نمی‌کند یا تست مثبت آن اجرا نشده، باز و مانع G99 است. هیچ deployment یا ارسال واقعی در این شاخه انجام نشود.

### F00-MCP — قرارداد A02 و discovery

شاهد سورس در `7e348fc0`: `packages/twenty-server/src/app.module.ts` شامل McpModule است؛ `engine/api/mcp/controllers/mcp-core.controller.ts` endpoint POST بر ApiPath.Mcp را با McpAuthGuard، WorkspaceAuthGuard و WorkspaceNotSuspendedGuard ارائه می‌کند؛ `engine/api/mcp/services/mcp-protocol.service.ts` شامل initialize، tools/list و tools/call و `engine/core-modules/well-known/controllers/well-known.controller.ts` server-card/API catalog از SERVER_URL است. این شاهد حضور پیاده‌سازی در سورس است، نه اجرای موفق در نصب واقعی.

- endpoint داخلی `/mcp`، پروتکل JSON-RPC، پاسخ/stream موجود، فهرست و اجرای ابزار، metadata و discovery OAuth، guardها، scopeها، مجوز عملیات و جداسازی Workspace حفظ شوند. هیچ احراز هویتی برای آسان‌کردن اتصال دور زده نشود. server card و دستور اتصال از دامنهٔ همان نصب معتبر ساخته شوند. لینک قدیمی در کاتالوگ عمومی website حذف/جایگزین شود، نه خود McpModule یا عملیات آن.
- در محیط ایزولهٔ حاصل merge با دو Workspace مصنوعی، discovery و OAuth (انتخاب همان نصب، token بدون انتشار در URL)، initialize، tools/list، tools/call مجاز (خواندن و نوشتن یک رکورد مصنوعی با مجوز لازم)، خطا برای token غایب/نامعتبر و عملیات/Workspace نامجاز، و عدم ارتباط با مقصد ممنوع بررسی شود؛ سپس اتصال یک client MCP سازگار با آدرس همان نصب آزمایش شود. برای clientهای قبلاً متصل به دامنهٔ قدیمی، تغییر آدرس لازم است؛ این وضعیت با حذف MCP یکی نیست.
- وضعیت F00-MCP **OPEN / NOT RUNTIME VERIFIED** است تا شواهد build و تست اتصال واقعی در محیط تست ثبت شوند. در این ثبت مستند هیچ کد MCP یا تنظیم عملیاتی تغییر داده نشد.

## نقطهٔ شروع مجری

به‌روزرسانی A01: هویت دستیار، دانش داخلی و سازگاری خواندنی پیش‌فرض قدیمی با ۱۱ تست مستقل تحویل شدند؛ [HANDOFF-A01](./HANDOFF-A01.md) را ببینید. F00/G99 و A02/A03 مستقل باز هستند.

برای ادامه از آخرین تغییرات، ابتدا [تحویل تصاویر و رجیستری](./HANDOFF-V01.md) و سپس [تحویل N02، دستور اجرای تست و موارد باز](./HANDOFF-N02.md) را بخوانید.

ابتدا G00، سپس N01 و A01 را طبق N00 و گیت سراسری F00 اجرا کنید. برای هر شناسه، تمام ردیف‌های همان شناسه در [actions.json](actions.json) یک واحد کار هستند. فایل شامل ۱۰۰ مسیر یکتا همراه با شمارهٔ خط مبنا و تغییر اجرایی است. آرایهٔ خالی lines فقط برای دارایی تصویری است. محل تطبیق در HEAD جدید را از خروجی اسکن بگیرید. بر اساس شمارهٔ خط قدیمی patch خودکار نزنید. هر واحد با تست، diff محدود و یک commit مستقل تحویل شود. تکمیل مسیر بدون اجرای تست همان مسیر پذیرفته نیست.

```bash
git branch --show-current
git rev-parse HEAD
git status --short
D=docs/architecture/goal-040/brand-privacy
node -e 'const {tasks}=require("./"+process.argv[1]+"/actions.json");for(const r of tasks)if(r.id===process.argv[2])console.log(r.file,r.lines.join(","),r.change)' "$D" A01
```

## دامنه و شواهد

- تمام ۳۶٬۹۵۲ مسیر مبنا فهرست شد. ۳۴٬۴۹۷ مسیر نام اولیه دارند. هر ۲۷۸ نام فایل مستقل در [paths.tsv](paths.tsv) آمده است. نام پیشنهادی مجوز تغییر خودکار تاریخچه، پکیج عمومی یا فایل شخص ثالث نیست.
- در اسکن محتوای ۱٬۲۶۰ فایل منتخب، ۶۶۷ فایل دارای واژه، ۲۲ فایل دارای نشانهٔ مقصد و ۲۴ فایل دارای الگوی فراخوانی بودند. [network.tsv](network.tsv) هر ۴۶ ردیف را با خط و تصمیم نشان می‌دهد. شمارش تماس واقعی از اسکن متن قابل استنتاج نیست. LOCAL_MESSAGE پیام داخلی Worker است و JOB_NAME تطبیق نام job است. TEST_ONLY و PRESERVE_LEGAL_OR_KEY مقصد فعال محصول محسوب نمی‌شوند.
- [catalogs.tsv](catalogs.tsv) کل ۱۲۰ فایل PO و ۱۱۹ فایل TypeScript تولیدشده در مسیرهای locales/generated را پوشش می‌دهد. واحد PO تعداد بلوک‌های حاوی عبارت پس از حذف کامنت است. واحد TypeScript تعداد رخداد خام است. برای فرانت‌اند ۱۱۸۴ و سرور ۳۱۲ بلوک در ۳۵ زبان هر بخش وجود دارد. فارسی به‌ترتیب ۲۹ و ۸ بلوک دارد. این اعداد تعداد مشکلات مستقل نیستند. فهرست کاتالوگ‌ها با اسکن منتخب هم‌پوشانی دارد.
- پوشش کل محتوای Git، شکل‌های تصویری، خروجی نهایی و ترافیک زنده هنوز اثبات نشده است. دسترسی فعلی به درخت Git و فایل‌های مشخص است. برای جلوگیری از اتکا به انتخاب دستی، اسکریپت G00 در checkout کامل تمام فایل‌های tracked را بدون وابستگی جدید به صف کار می‌برد.
- نسخهٔ مقایسه‌شدهٔ شاخهٔ توسعه `e9ddb7d11545435e8ca41de19bf27ec8ffcf57fa` بود. در زمان مقایسه ۱۵ کامیت اختصاصی آن شاخه و ۷ کامیت اختصاصی معمار بود. هنگام ادغام بعدی هر دو export فایل `packages/twenty-shared/src/utils/index.ts` و سایر exportهای شاخهٔ توسعه را حفظ کنید. بعد از ادغام اسکن جدید الزامی است.

## G00 — ساخت صف کامل در Checkout موجود

از ریشهٔ مخزن و با محیط تمیز برای خروجی موقت اجرا کنید. هیچ دادهٔ محیطی، متن درخواست، توکن یا محتوای فایل در خروجی صف نوشته نمی‌شود.

```bash
OUT=$(mktemp -d)
node scripts/brand-audit-queue.cjs > "$OUT/source.jsonl"
rc=$?
tail -1 "$OUT/source.jsonl"
test "$rc" -le 1 || exit "$rc"
```

کد ۲ یعنی ورودی خالی یا خطای دسترسی و گزارش ناقص است. کد ۱ یعنی ردیف باز وجود دارد. صفر به معنی نبود تطبیق در ورودی همان اجراست. نام پوشه‌های قدیمی سبب می‌شود اسکن سورس فعلاً ۱ باشد. هر ردیف شامل file، groups و شماره‌خط‌های brand، destination و transport است. فهرست ۱۰۰تایی اولویت دارد. هر ردیف اضافه با همان شناسهٔ گروه اجرا شود. اگر فقط مسیر حاوی نام پکیج است، آن را به تغییر یکجای ریشهٔ پکیج در T01 متصل کنید. برای هر تطبیق باقیمانده یکی از وضعیت‌های FIXED، VERIFIED_LOCAL، PRESERVE_LICENSE، COMPATIBILITY یا OUT_OF_DISTRIBUTION را با شاهد فایل و تست ثبت کنید. هر ردیف بدون تعیین تکلیف، خطای خواندن یا مقصد فعال ممنوع، مانع انتشار است. هیچ استثنای کلی برای یک پوشه صادر نشود.

## ترتیب اجرا و معیار خروج

| گام | وابستگی و تغییر | معیار قابل اندازه‌گیری |
|---|---|---|
| N01 | پس از G00. مسیر هدف اصلی، redirect، proxy، retry، مرورگر، Worker، HTTP Tool و CalDAV طبق پروندهٔ اقدامات. فهرست دامنه‌ها شامل ریشه و تمام زیردامنه‌ها باشد. | هیچ DNS یا dispatch به مقصد ممنوع در کلاینت تحت کنترل. درخواست مجاز N00 بدون مجوز دوم به گیرندهٔ آزمایشی برسد. هر دو حالت safe mode آزموده شود. |
| A01 | بعد از G00، هم‌زمان با N01. Helper پیش‌فرض، توضیح ابزار جست‌وجو، متن دادهٔ نمونه. تست روی Workspace جدید و خواندن بدون تغییر از Workspace قدیمی. | متن نهایی چت عمومی، راه‌اندازی، Helper، Agent و Workflow بدون برند در ورودی خنثی فارسی و انگلیسی. ابزار راهنمای محلی با قطع اینترنت پاسخ بدهد. |
| A02 | پس از A01. هویت MCP، server card، دستور اتصال، کلاینت‌ها و افزونهٔ مجزا. | خروجی discovery بدون دامنه و لینک مخزن قبلی. endpoint متعلق به همان نصب باشد. آزمون OAuth، نبود کلید در URL و نمایش دستور محلی برای هر کلاینت؛ شاهد مثبت و منفی قرارداد F00-MCP. |
| A03 | پس از A01 و A02. runtime، مثال‌ها و Skillهای استاندارد Python در یک commit. | چهار عملیات فهرست، خواندن، lookup و bulk با دادهٔ مصنوعی و بدون توکن واقعی. نمونهٔ قدیمی با alias سازگار در محیط مجزا اجرا شود. توکن یا کد کاربر در گزارش نباشد. |
| U01، U02 و U03 | مستقل بعد از G00. صفحهٔ ورود، ۴۰۴، واردکردن داده، صورتحساب، جامعه، توضیح اپ و استثناها. | در فارسی و انگلیسی متن، tooltip، عنوان تب، پیام خطا و placeholder با screenshot و متن DOM بررسی شوند. مسیر پرداخت و کنترل دسترسی همان قرارداد قبلی بماند. |
| E01 | پس از G00. پنج موضوع ایمیل و همهٔ متن‌های خروجی. | ایمیل دعوت، تأیید و سه یادآور در transport حافظه‌ای با subject، HTML و متن ساده بررسی شوند. صفر ایمیل واقعی، صفر تصویر خارجی و حفظ معتبر بودن لینک محلی. |
| I01 | پس از تمام ویرایش‌های UI و ایمیل. کاتالوگ‌های سورس و runtime با فهرست ضمیمه همگام شوند. | تمام کلیدهای فعال اصلاح‌شده در ۳۵ زبان فرانت و سرور بررسی شوند. فارسی و انگلیسی بدون fallback اشتباه. ترجمهٔ قدیمی را با تغییر دستی hash پنهان نکنید. |
| V01 | بعد از U01. ۱۶ تصویر نام‌دار و چهار منبع آیکون در actions. تمام تصاویر دیگر، حتی نام خنثی، در خروجی برنامه contact sheet و بازبینی بصری داشته باشند. | نصب PWA تازه و ارتقای نصب قبلی، favicon، صفحهٔ ورود، onboarding، sidebar، حالت روشن و تیره و ایمیل بدون لوگوی قبلی. ۴۰۴ برای فایل موردنیاز صفر باشد. |
| N02 | بعد از N01. گزارش خطا، رجیستری، CDN و هدر درخواست. | صفر ارسال به Twenty، حفظ سرویس‌های تنظیم‌شده و عدم ثبت شناسهٔ شخص در مقصد نامجاز. عملیات مجاز محلی بدون تغییر نتیجه بماند. |
| N03 | بعد از N01 و با قرارداد نسخه‌دار گیرنده. | گیرندهٔ قدیمی و جدید هر کدام همان payload و امضای معتبر خود را دریافت کنند. بدون توافق گیرنده، تغییر نام هدرهای عمومی متوقف و COMPATIBILITY ثبت شود. |
| L01 | مدارک مصوب مالک لازم است. هیچ متن پذیرش یا امضایی به نام دیگری بازنویسی نشود. | هر لینک به نسخهٔ صحیح سند مصوب محلی برسد. در نبود متن، این گام باز می‌ماند. حذف لینک همراه با حفظ ادعای پذیرش ممنوع است. |
| T01 | پس از ثبات رفتار. ابتدا نمادهای داخلی، سپس نام پوشه و importهای workspace با جدول مسیرها. | build و typecheck هدفمند مصرف‌کنندگان، import حل‌نشده صفر، schema و شناسهٔ object و app ثابت. تغییر وابستگی منتشرشده، نام جدول، migration، داده، کلید مجوز و تاریخچه ممنوع است. |
| G99 | بعد از همهٔ موارد مرتبط با توزیع و روی SHA نهایی. | ارزیابی زیر، گزارش ردیف‌های باز، گیت F00 و امضای مالک؛ نتیجهٔ smoke/E2E قابلیت‌ها روی حاصل merge نیز قبل از انتشار الزامی است. |

## مسیرهای حساس که نباید دوباره طراحی شوند

- مسیر Help از SearchHelpCenterTool به searchHelpArticles محلی می‌رسد. نام مقصد تاریخی در توضیحاتش نشانهٔ ارسال نیست. در مقابل، فایل `packages/twenty-agent-skills/.mcp.json` خط ۴ آدرس یک سرور خارجی دارد. بارگیری این افزونه را در بستهٔ واقعی تعیین کنید. نصب بودن آن در CRM از وجود این فایل نتیجه نمی‌شود.
- در Workspace قبلی مقدارهای AgentEntity.prompt و description و SkillEntity.content، دستورهای Workspace و تاریخچهٔ گفت‌وگو ممکن است متن قدیمی داشته باشند. فقط از مسیر خواندنی و به تفکیک Workspace شمارش کنید. مقدار استاندارد را با نسخهٔ مبنا مقایسه کنید. محتوای کاربر، متن قرارداد، تاریخچه و رکوردهای سفارشی را دست‌نخورده بگذارید. اصلاح دادهٔ قبلی در این مأموریت مجاز نیست. تست جدا با مکالمهٔ جدید و قدیمی انجام شود.
- در برنامهٔ تازه فقط متن معرفی و خروجی ابزار ملاک نیست. system prompt نهایی پس از ترکیب ابزار، Skill، فایل و workspace instructions با دادهٔ ساختگی در تست ضبط شود. پاسخ به «خودت را معرفی کن» نباید نام فروشنده را به ابتکار دستیار اضافه کند. نقل متن کاربر یا سابقهٔ حقوقی را سانسور نکنید.
- سرویس اشتراک شش مسیر remote غیرفعال دارد. نتیجهٔ تست جداسازی قبلی به ترتیب false، false، false، null، null، null بود. مجوز معتبر جدید صادر نکنید و نبود ارتباط را موفقیت اعتبارسنجی ندانید. کلید عمومی و کنترل‌های License و Entitlement ثابت بمانند. تمدید و آزادسازی آنلاین غیرفعال است.
- فهرست مسدودسازی، آزمون منفی، مجوز و نام قراردادهای سازگار ممکن است عبارت اولیه را داشته باشند. آن‌ها را از گزارش خام حذف نکنید. صفر بودن واژه در تمام سورس با حفظ این موارد یکی نیست. خروجی عمومی و سورس هر یک نتیجهٔ مستقل داشته باشند.

## کنترل تغییر و مسئولیت فایل‌ها

- مبنای این واحد فقط شاخهٔ معمار است. به علت هم‌زمانی کار کلاد، در صورت تغییر مبنا فقط مسیرهای تغییرکرده از SHA ممیزی را به صف اضافه کنید و G99 را روی حاصل نهایی تکرار کنید. گیت‌های ACCESS-01 و بازیابی دیتابیس جزو این کار نیستند.
- برای هر ردیف actions، خطوط متعلق به فایل مبنا هستند. فایل‌های نام‌دار paths.tsv را در مرحلهٔ T01 با نقشهٔ import، export، tsconfig، Nx، Yarn، Docker و CI به‌صورت اتمی تغییر دهید. یک مسیر در سند به تنهایی مجوز تغییر بستهٔ دیگری نیست. ابتدا بستهٔ توزیعی CRM را از اسناد، companion، website و افزونه‌های غیرنصب‌شده تفکیک کنید. نام پکیج منتشرشده را در lockfile با جایگزینی متن تغییر ندهید.
- برای هر خروجی N01، فراخواننده، مقصد نهایی، روش درخواست، طبقهٔ داده و رفتار در خطا را ثبت کنید. انتقال داخلی postMessage و اسم job را از درخواست واقعی جدا نگه دارید. قرار دادن نام دامنه در فهرست منع دلیل ارسال نیست.
- آزمون U01 باید هم حالت ورود سراسری با Welcome و هم حالت Workspace با نام سفارشی را پوشش دهد. نام مشتری تغییر نکند. برای A01 مقدار prompt ساخته‌شده در `create-standard-flat-agent-metadata.util.ts` را کنار خروجی چت عمومی مقایسه کنید. برای N01 مسیرهای زیر نیز با آزمون‌های قبلی مرتبط‌اند.

- `packages/twenty-server/src/engine/core-modules/secure-http-client/secure-http-client.service.ts`
- `packages/twenty-server/src/engine/core-modules/secure-http-client/utils/create-ssrf-safe-agent.util.ts`
- `packages/twenty-server/src/engine/core-modules/tool/tools/http-tool/http-tool.ts`
- `packages/twenty-server/src/modules/workflow/workflow-executor/workflow-actions/http-request/http-request.workflow-action.ts`
- `packages/twenty-shared/src/utils/image/getImageAbsoluteURI.ts`
- `packages/twenty-front/src/modules/activities/files/utils/fetchCsvPreview.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/services/enterprise-plan.service.ts`
- `packages/twenty-server/src/engine/core-modules/telemetry/telemetry.service.ts`
- `packages/twenty-server/src/engine/core-modules/tool/tools/search-help-center-tool/search-help-center-tool.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/utils/build-full-system-prompt.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-agent/entities/agent.entity.ts`
- `packages/twenty-server/src/engine/metadata-modules/skill/entities/skill.entity.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/constants/workspace-setup-system-prompt.constant.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/constants/chat-system-prompts.const.ts`
- `packages/twenty-server/src/modules/calendar/calendar-event-import-manager/drivers/caldav/lib/auth/create-basic-digest-auth-fetch.ts`

## اجرای آزمون و انتشار

```bash
yarn nx run twenty-front:lingui:extract --excludeTaskDependencies
yarn nx run twenty-front:lingui:compile --excludeTaskDependencies
yarn nx run twenty-server:lingui:extract --excludeTaskDependencies
yarn nx run twenty-server:lingui:compile --excludeTaskDependencies
yarn nx run twenty-shared:typecheck
yarn nx run twenty-front:typecheck
yarn nx run twenty-server:typecheck
git diff --check
```

این دستورات برای مرحلهٔ اجرا هستند و در ممیزی حاضر اجرا نشده‌اند. استخراج ترجمه با clean انجام می‌شود. فقط در شاخهٔ معمار و با حفاظت از تغییرات محلی قبلی اجرا شود. برای تست متمرکز از runner موجود همان پکیج و مسیرهای زیر استفاده کنید. تست هر تابع عمومی تازه را در suite هم‌مسیر اضافه کنید. کنترل سالم را حذف نکنید.

- `packages/twenty-server/src/engine/core-modules/secure-http-client/__tests__/secure-http-client.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/well-known/utils/__tests__/build-mcp-server-card.util.spec.ts`
- `packages/twenty-server/src/engine/api/mcp/utils/__tests__/build-mcp-server-instructions.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/tool/tools/search-help-center-tool/__tests__/search-help-center-tool.spec.ts`
- `packages/twenty-shared/src/utils/image/__tests__/getImageAbsoluteURI.test.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/constants/__tests__/workspace-setup-system-prompt.constant.spec.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/utils/__tests__/build-full-system-prompt.util.spec.ts`
- `packages/twenty-server/src/modules/calendar/calendar-event-import-manager/drivers/caldav/lib/auth/__tests__/create-basic-digest-auth-fetch.spec.ts`
- `packages/twenty-server/src/engine/metadata-modules/webhook/jobs/__tests__/call-webhook-jobs.job.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-crud/utils/__tests__/get-record-image-identifier.util.spec.ts`
- `packages/twenty-front/src/modules/object-metadata/utils/__tests__/getImageIdentifierFieldValue.test.ts`
- `packages/twenty-shared/src/utils/image/__tests__/getLogoUrlFromDomainName.test.ts`
- `packages/twenty-front/src/modules/auth/utils/__tests__/getTwentyWebsiteUrl.test.ts`

اجرای مستقیم suiteهای هدف با پیکربندی موجود Jest از ریشهٔ مخزن انجام شود. اگر runner پروژه تستی را حذف کرد، تعداد اجراشده با فهرست بالا تطبیق داده شود و نتیجهٔ خالی پذیرفته نشود.

```bash
yarn jest --config packages/twenty-server/jest.config.mjs --runInBand --runTestsByPath packages/twenty-server/src/engine/core-modules/secure-http-client/__tests__/secure-http-client.service.spec.ts \
  packages/twenty-server/src/engine/core-modules/well-known/utils/__tests__/build-mcp-server-card.util.spec.ts \
  packages/twenty-server/src/engine/api/mcp/utils/__tests__/build-mcp-server-instructions.util.spec.ts \
  packages/twenty-server/src/engine/core-modules/tool/tools/search-help-center-tool/__tests__/search-help-center-tool.spec.ts \
  packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/constants/__tests__/workspace-setup-system-prompt.constant.spec.ts \
  packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/utils/__tests__/build-full-system-prompt.util.spec.ts \
  packages/twenty-server/src/modules/calendar/calendar-event-import-manager/drivers/caldav/lib/auth/__tests__/create-basic-digest-auth-fetch.spec.ts \
  packages/twenty-server/src/engine/metadata-modules/webhook/jobs/__tests__/call-webhook-jobs.job.spec.ts \
  packages/twenty-server/src/engine/core-modules/record-crud/utils/__tests__/get-record-image-identifier.util.spec.ts
yarn jest --config packages/twenty-front/jest.config.mjs --runInBand --runTestsByPath packages/twenty-front/src/modules/object-metadata/utils/__tests__/getImageIdentifierFieldValue.test.ts \
  packages/twenty-front/src/modules/auth/utils/__tests__/getTwentyWebsiteUrl.test.ts
yarn jest --config packages/twenty-shared/jest.config.mjs --runInBand --runTestsByPath packages/twenty-shared/src/utils/image/__tests__/getImageAbsoluteURI.test.ts \
  packages/twenty-shared/src/utils/image/__tests__/getLogoUrlFromDomainName.test.ts
```

پس از Fast Build موجود، مسیر واقعی پوشهٔ خروجی هر یک از Front، API و Worker را جدا به ARTIFACT بدهید. فایل‌های JS و CSS، source map، service worker، manifest و نسخه‌های از حالت فشرده خارج‌شده را هم در اسکن وارد کنید. با اجرای دستور زیر فایل‌های خروجی خارج از Git نیز پوشش داده می‌شوند.

```bash
test -d "$ARTIFACT" || exit 2
find "$ARTIFACT" -type f -print0 | node scripts/brand-audit-queue.cjs --stdin > "$OUT/runtime.jsonl"
rc=$?
tail -1 "$OUT/runtime.jsonl"
test "$rc" -le 1 || exit "$rc"
```

در محیط تست مجاز با مقصدهای ساختگی، قبل از ارسال، hostname و نتیجه را بدون body و query و توکن ثبت کنید. در هر اجرا برای مرورگر، API، Worker، زمان‌بند و افزونه‌ها شاهد جدا داشته باشید. ورود، ثبت‌نام، تأیید، راه‌اندازی، مشاهدهٔ مشتری، لوگو، پیش‌فاکتور، AI، MCP، ایمیل، webhook، اشتراک، خروج و شروع مجدد را با تنظیم پیش‌فرض و تنظیم قدیمی روشن اجرا کنید. اتصال واقعی به دامنهٔ ممنوع برای آزمایش ایجاد نشود. برای مسیر مستقیم، redirect و retry مقصد ممنوع باید صفر اتصال و صفر byte خروجی داشته باشد. یک کنترل مثبت روی مقصد داخلی برای سلامت شمارنده الزامی است.

کنترل مستقل شبکه و مرورگر باید فقط مقصدهای متعلق به Twenty را هدف بگیرد. ترافیک عادی سرویس‌های تنظیم‌شده به فهرست مجاز دوم وابسته نشود. تا پیش از اثبات پوشش، نتیجه BLOCKED بماند. در این تسک مجوز تغییر شبکهٔ عملیاتی وجود ندارد.

برای تحویل، SHA، فهرست فایل، گیت‌های واقعاً اجراشده، تعداد خطا، استثنا، شواهد بدون اطلاعات شخصی و علت هر توقف ثبت شود. بازگشت فقط با revert کامیت همان واحد روی شاخهٔ معمار امکان‌پذیر است. اگر revert یک کنترل خروجی را حذف می‌کند، نسخهٔ حاصل نباید مستقر شود.
