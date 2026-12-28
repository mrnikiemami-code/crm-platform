# نقشهٔ اجرایی حذف برند و قطع ارسال به سرویس‌های بالادستی

مبنای ممیزی `7010fb7fd3f268d3611b7655199b554d45dfdb35` روی شاخهٔ `audit/issue-6-record-access-7fb3f3b98e3` است. وضعیت انتشار **BLOCKED** است. اصلاحات قبلی را نگه دارید. روی شاخهٔ کلاد، DEV، پایگاه داده، مجوزها و تاریخچهٔ Git تغییری ندهید.

## N00 — سیاست ارتباطات خروجی انتخابی

**تصمیم ثبت‌شده، پیاده‌سازی باز، انتشار BLOCKED.** مرجع تصمیم برای N01، N02، N03 و G99 همین بخش است. انسداد سراسری در کامیت‌های `8f065a3`، `5b8337b` و `20b1383` وضعیت فعلی شاخه را توصیف می‌کند و برای استقرار عادی پذیرفته نیست. [تحویل آفلاین](./HANDOFF-OFFLINE.md) صرفاً سابقه و مرجع آزمون است. این تغییر سند، مجوز دسترسی یا استقرار ایجاد نمی‌کند.

### قاعدهٔ تصمیم به ترتیب تقدم

۱. ارتباط با سرویس‌های Twenty، دامنه‌های اصلی و زیردامنه‌ها، نام‌های مستعار شناخته‌شده و مسیرهای متعلق به آن در میزبان‌های مشترک همیشه ممنوع است. مجوز مدیر، تنظیم قدیمی، تغییر مسیر، پراکسی و خاموش‌کردن safe mode این منع را لغو نمی‌کنند. مقصدهای مشترک را با مالک و مسیر دقیق تفکیک کنید.

۲. ارتباط داخلی CRM، پایگاه داده، Redis و ذخیره‌سازی داخلی فقط از مسیر و پورت لازم برای همان مؤلفه مجاز است. ابزار HTTP، عامل هوش مصنوعی و Workflow مجوز زیرساخت را به ارث نمی‌برند.

۳. مدیر مجاز باید بتواند بدون تغییر کد، مقصد یک اتصال تجاری را اضافه، محدود، غیرفعال یا لغو کند. قاعده شامل محدودهٔ نصب یا فضای کاری، شناسهٔ اتصال، عملیات، پروتکل، میزبان دقیق، پورت و در صورت نیاز مسیر و روش است. مجوز یک ربات به سایر ربات‌ها، فضای کاری دیگر یا درخواست دلخواه کاربر تسری ندارد. هیچ دامنه‌ای صرفاً بر اساس نام سرویس مجاز نشود.

۴. مقصد ناشناس، قاعدهٔ نامعتبر، مجوز منقضی یا نبود تصمیم معتبر به رد ارتباط خارجی منجر شود. به کاربر علت قابل‌فهم و شناسهٔ پیگیری بدهید. تغییر قواعد و تصمیم‌ها را بدون توکن، مسیر حساس، بدنه، شماره تلفن یا متن پیام ثبت کنید.

### ترتیب اجرا و تحویل

| شناسه | کار و شاهد لازم | شرط پایان |
|---|---|---|
| N00.1 | پس از G00، فراخواننده و مقصد هر اتصال فعال و تنظیم قبلی را از کد و پیکربندی مجاز استخراج کنید. برای پیامک، بله و تلگرام، ارسال، دریافت، فایل و webhook را جدا ثبت کنید. | جدول سرویس، عملیات، مالک، مقصد و وضعیت تأیید موجود باشد. نبود اتصال را صریح ثبت کنید. هیچ مقصدی از روی حدس یا تنظیم قدیمی تأیید نشود. |
| N00.2 | مسیر موجود مدیریت اتصال و دسترسی مدیر را بررسی و سیاست مشترک را با ثبت تغییرات، نسخه، لغو و کنترل محدوده پیاده کنید. | افزودن و لغو بدون انتشار کد ممکن باشد. کاربر عادی حق تغییر نداشته باشد. API، Worker و زمان‌بند پیش از هر ارسال و تلاش مجدد آخرین تصمیم معتبر را اعمال کنند. |
| N00.3 | N01 را در کلاینت مشترک، SDKها، پردازش‌های فرزند و افزونه‌ها اعمال کنید. پیش از DNS مقصد صریحاً ممنوع یا تأییدنشده را رد کنید. نام و IP نهایی، هر redirect، proxy و retry را دوباره ارزیابی کنید. | حفاظت SSRF و منع دسترسی به آدرس‌های داخلی و metadata برقرار باشد. اعتبارنامه به مقصد جدید منتقل نشود. ارسال مستقیم خارج از مسیر کنترل‌شده ممکن نباشد. |
| N00.4 | محدودیت‌های `offline-egress.ts`، `offline-navigation.ts`، CSP و تنظیمات Compose، Kubernetes و Helm را هماهنگ اصلاح کنید. برای خروجی مجاز از مسیر کنترل‌شدهٔ شبکه و DNS استفاده کنید. | افزودن قاعده در برنامه با مانع شبکه روبه‌رو نشود. بازکردن عمومی اینترنت، DNS یا مرورگر مجاز نیست. کلید ربات فقط در سرور بماند. برای OAuth یا پرداخت فقط مقصد و بازگشت تأییدشده مجاز باشد. |
| N00.5 | پیش از تغییر محیط، اثر سیاست را بر اتصال‌های موجود گزارش کنید. استثناهای مورد نیاز را مدیر تأیید کند. تغییرات را به تفکیک واحد با SHA، شواهد و روش بازگشت تحویل دهید. | آزمون‌های زیر در محیط ایزوله موفق باشند. بازگشت به آخرین سیاست تأییدشده، منع Twenty را حفظ کند. بدون سیاست معتبر، خروجی خارجی بسته بماند. |

### پذیرش اجباری پیش از G99

- برای پیامک، ربات بله و ربات تلگرام سه سناریوی مستقل با گیرندهٔ آزمایشی و دادهٔ ساختگی اجرا کنید. پیش از مجوز صفر ارسال، پس از مجوز یک تحویل موفق برای یک پیام و پس از لغو صفر ارسال جدید، حتی برای کار در صف و تلاش مجدد. توکن و محتوای پیام در گزارش نیاید.
- ایمیل، هوش مصنوعی، درگاه پرداخت، API مشتری و وب‌هوک خروجی نیز تابع همان قاعده‌اند. وب‌هوک ورودی تنها با اعتبارسنجی مستقل پذیرفته شود و به‌خودی‌خود مجوز پاسخ خارجی ایجاد نکند. این برنامه افزودن یک اتصال تجاری غایب را انجام‌شده فرض نمی‌کند.
- مجوز متعارض برای Twenty باید در ثبت و اجرا رد شود. مقصد ناشناس، زیردامنهٔ نامجاز، تغییر DNS، پراکسی، redirect، توکن منقضی و فضای کاری دیگر را آزمایش کنید. برای مقصد ممنوع صفر اتصال و صفر بایت دادهٔ برنامه در مرز خروجی ثبت شود.
- سلامت ورود محلی، عملیات CRM، ذخیره‌سازی، صف، Redis و PostgreSQL را پس از راه‌اندازی مجدد بسنجید. شواهد مرورگر، API، Worker و شبکه را جدا ثبت کنید. آزمون انسداد کامل به‌تنهایی معیار پذیرش نیست.

## نقطهٔ شروع مجری

ابتدا N00 را مبنا قرار دهید. سپس [تحویل تصاویر و رجیستری](./HANDOFF-V01.md) و سپس [تحویل N02، دستور اجرای تست و موارد باز](./HANDOFF-N02.md) را بخوانید.

ابتدا G00 و سپس N00.1 و N00.2 را اجرا کنید. N01 را در N00.3 و N00.4 و پذیرش را در N00.5 تکمیل کنید. A01 پس از G00 مستقل است. ردیف‌های N00 در همین سند مکمل صف تاریخی هستند. برای هر شناسه، تمام ردیف‌های همان شناسه در [actions.json](actions.json) یک واحد کار هستند. فایل شامل ۱۰۰ مسیر یکتا همراه با شمارهٔ خط مبنا و تغییر اجرایی است. آرایهٔ خالی lines فقط برای دارایی تصویری است. محل تطبیق در HEAD جدید را از خروجی اسکن بگیرید. بر اساس شمارهٔ خط قدیمی patch خودکار نزنید. هر واحد با تست، diff محدود و یک commit مستقل تحویل شود. تکمیل مسیر بدون اجرای تست همان مسیر پذیرفته نیست.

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
| N01 | پس از N00.2. مسیر هدف اصلی، redirect، proxy، retry، مرورگر، Worker، HTTP Tool و CalDAV طبق پروندهٔ اقدامات. فهرست دامنه‌ها شامل ریشه و تمام زیردامنه‌ها باشد. | هیچ DNS یا dispatch به مقصد ممنوع در کلاینت تحت کنترل. کنترل داخلی و هر سه اتصال تجاری مجاز N00 را جداگانه بسنجید. هر دو حالت safe mode آزموده شود. |
| A01 | بعد از G00، هم‌زمان با N01. Helper پیش‌فرض، توضیح ابزار جست‌وجو، متن دادهٔ نمونه. تست روی Workspace جدید و خواندن بدون تغییر از Workspace قدیمی. | متن نهایی چت عمومی، راه‌اندازی، Helper، Agent و Workflow بدون برند در ورودی خنثی فارسی و انگلیسی. ابزار راهنمای محلی با قطع اینترنت پاسخ بدهد. |
| A02 | پس از A01. هویت MCP، server card، دستور اتصال، کلاینت‌ها و افزونهٔ مجزا. | خروجی discovery بدون دامنه و لینک مخزن قبلی. endpoint متعلق به همان نصب باشد. آزمون OAuth، نبود کلید در URL و نمایش دستور محلی برای هر کلاینت. |
| A03 | پس از A01 و A02. runtime، مثال‌ها و Skillهای استاندارد Python در یک commit. | چهار عملیات فهرست، خواندن، lookup و bulk با دادهٔ مصنوعی و بدون توکن واقعی. نمونهٔ قدیمی با alias سازگار در محیط مجزا اجرا شود. توکن یا کد کاربر در گزارش نباشد. |
| U01، U02 و U03 | مستقل بعد از G00. صفحهٔ ورود، ۴۰۴، واردکردن داده، صورتحساب، جامعه، توضیح اپ و استثناها. | در فارسی و انگلیسی متن، tooltip، عنوان تب، پیام خطا و placeholder با screenshot و متن DOM بررسی شوند. مسیر پرداخت و کنترل دسترسی همان قرارداد قبلی بماند. |
| E01 | پس از G00. پنج موضوع ایمیل و همهٔ متن‌های خروجی. | ایمیل دعوت، تأیید و سه یادآور در transport حافظه‌ای با subject، HTML و متن ساده بررسی شوند. صفر ایمیل واقعی، صفر تصویر خارجی و حفظ معتبر بودن لینک محلی. |
| I01 | پس از تمام ویرایش‌های UI و ایمیل. کاتالوگ‌های سورس و runtime با فهرست ضمیمه همگام شوند. | تمام کلیدهای فعال اصلاح‌شده در ۳۵ زبان فرانت و سرور بررسی شوند. فارسی و انگلیسی بدون fallback اشتباه. ترجمهٔ قدیمی را با تغییر دستی hash پنهان نکنید. |
| V01 | بعد از U01. ۱۶ تصویر نام‌دار و چهار منبع آیکون در actions. تمام تصاویر دیگر، حتی نام خنثی، در خروجی برنامه contact sheet و بازبینی بصری داشته باشند. | نصب PWA تازه و ارتقای نصب قبلی، favicon، صفحهٔ ورود، onboarding، sidebar، حالت روشن و تیره و ایمیل بدون لوگوی قبلی. ۴۰۴ برای فایل موردنیاز صفر باشد. |
| N02 | بعد از N01. گزارش خطا، رجیستری، CDN و هدر درخواست. | در وضعیت پیش‌فرض صفر ارسال خارجی بدون مجوز، صفر ارسال به Twenty و عدم ثبت شناسهٔ شخص در مقصد نامجاز. عملیات مجاز محلی بدون تغییر نتیجه بماند. |
| N03 | بعد از N01 و با قرارداد نسخه‌دار گیرنده. | گیرندهٔ قدیمی و جدید هر کدام همان payload و امضای معتبر خود را دریافت کنند. بدون توافق گیرنده، تغییر نام هدرهای عمومی متوقف و COMPATIBILITY ثبت شود. |
| L01 | مدارک مصوب مالک لازم است. هیچ متن پذیرش یا امضایی به نام دیگری بازنویسی نشود. | هر لینک به نسخهٔ صحیح سند مصوب محلی برسد. در نبود متن، این گام باز می‌ماند. حذف لینک همراه با حفظ ادعای پذیرش ممنوع است. |
| T01 | پس از ثبات رفتار. ابتدا نمادهای داخلی، سپس نام پوشه و importهای workspace با جدول مسیرها. | build و typecheck هدفمند مصرف‌کنندگان، import حل‌نشده صفر، schema و شناسهٔ object و app ثابت. تغییر وابستگی منتشرشده، نام جدول، migration، داده، کلید مجوز و تاریخچه ممنوع است. |
| G99 | پس از پذیرش N00.5 و همهٔ موارد مرتبط با توزیع و روی SHA نهایی. | ارزیابی زیر، گزارش ردیف‌های باز و امضای مالک قبل از merge. |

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

برای تضمین مستقل از کد، فقط سیاست خروجی تأییدشدهٔ مالک در محیط مجاز می‌تواند مقصدهای خارج از فهرست مجاز را برای API، Worker و افزونه‌ها ببندد. مرورگر باید برای connect، image، frame، script و form سیاست مستقل متناسب با originهای نصب داشته باشد. تا پیش از اثبات پوشش، نتیجه BLOCKED بماند. در این تسک مجوز تغییر شبکهٔ عملیاتی وجود ندارد.

برای تحویل، SHA، فهرست فایل، گیت‌های واقعاً اجراشده، تعداد خطا، استثنا، شواهد بدون اطلاعات شخصی و علت هر توقف ثبت شود. بازگشت فقط با revert کامیت همان واحد روی شاخهٔ معمار امکان‌پذیر است. اگر revert یک کنترل خروجی را حذف می‌کند، نسخهٔ حاصل نباید مستقر شود.
