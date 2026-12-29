# تحویل R08 — CI/CD، ترجمه و استقرار وب‌سایت

مبنا: `ab1d760c33d9072a481d40a36a180ded4b46e778` شاخهٔ معمار. تغییر مستقل امنیتی هم‌زمان در `bb2b5cf5` (به‌ویژه .env.example) حفظ شد. وضعیت: **SOURCE + FIXTURES VERIFIED / OWNER CONFIG + BUILD ACCEPTANCE OPEN**. هیچ dispatch، push ترجمه، ثبت دادهٔ حقوقی، تهیهٔ secret، ایجاد Cloudflare resource یا deploy واقعی انجام نشد. شاخهٔ کلاد دست‌نخورده است.

## شواهد و اصلاحات

- ۱۹ مسیر ساخت GitHub App installation token/dispatch در ۱۸ workflow (main/tag CD، build/cleanup preview، Storybook، env preview، PR review/auto-draft، کامنت‌های CI/Claude/visual، prod-parity E2E، AI/DPA/i18n) مقصد ثابت خارجی داشتند. اکنون token فقط پس از opt-in و اعتبارسنجی **یک repository name** ساخته و برای همان repo در owner جاری مصرف می‌شود. owner ثابت Twenty و کلید پیشین حذف شده‌اند. اگر config غایب باشد dispatch انجام نمی‌شود؛ build عادی Storybook، تست، local CI و artifactها باقی‌اند. شرط رویداد و سطح permission قبلی حفظ شدند؛ در PR-target کد PR برای validation اجرا نمی‌شود. prod-parity بدون dispatch، وضعیت pending ثبت نمی‌کند. CD اصلی/tag/Storybook opt-in جدا دارند.
- app/website/docs Crowdin push/pull و CLI normalizer قبلاً از account ثابت و پروژه‌های ۱/۲/۴ استفاده می‌کردند. هر سه config اکنون از env، preflight و secret مستقل استفاده می‌کنند؛ hostname سرویس Crowdin معتبر و مستقل و project ID مثبت لازم است. normalizer نیز در URL اولیه خود اعتبارسنجی دارد و redirect را رد می‌کند. Cloud off: استخراج/compile مجاز محلی و کاتالوگ‌های موجود حفظ می‌شوند؛ upload/download/token بدون فعال‌سازی انجام نمی‌شود. عملیات branch-write فقط main، و docs PR local check باقی است. شاخهٔ i18n پیش از کار از main به‌روز می‌شود (merge بدون force)، تا config کهنه اجرا نشود؛ upload opted-in حتی اگر extract از قبل تغییر نکرده باشد قابل شروع است. MT engine و AI prompt مستندات از config مالک می‌آیند؛ TM موجود حفظ شد. هیچ فایل ترجمه بازنویسی نشده.
- CI اعلان شکست به webhook مستقل HTTPS با opt-in؛ validator از همان blocked domains مشترک استفاده می‌کند و curl redirect دنبال نمی‌کند. دو hostname واقعی Crowdin متعلق به Twenty به همان policy افزوده شدند؛ Crowdin عمومی و tenantهای مستقل ممنوع نیستند. انتشار/نصب Remote Agent Skills به مخزن همین نصب مشروط شد؛ SDK/artifact محلی و نام پکیج‌ها دست نخورد. action نمونه Docker به جای checkout مخزن قبلی، repo صریح مستقل/مخزن جاری را می‌گیرد؛ caller خارجی باید repo درست و image CRM موجود را بسازد/فراهم کند (compose قبلاً crm-platform را مصرف می‌کرد).
- DPA: خود script از OneLeet tenant ثابت بیرونی می‌خواند، نه فقط dispatch. اکنون فقط با endpoint صریح tenant مستقل و بدون redirect، workflow opted-in روی main اجرا می‌شود. هیچ متن/لیست DPA یا قرارداد حقوقی تغییر نکرد؛ تأیید حقوقی مالک مستقل لازم است.
- وب‌سایت: wrangler.jsonc فقط config محلی، بدون route/account/preview قدیمی است. launcher dev/prod config جدا، route دامنه‌های صریح HTTPS/custom domain، R2 binding، self-reference، Worker name، preview/skew-protection و account/token هماهنگ تولید می‌کند؛ env فرایند قدیمی نمی‌تواند account/worker/preview را override کند. فایل موقت پس از اجرا حذف می‌شود. سازگاری flags/ASSETS/cache حفظ شد. `--dry-run` فقط JSON config می‌دهد و نه build و نه deploy می‌کند. دستور deploy کاربر بدون config/credential مختص env و DEPLOYMENT_ID شکست امن دارد. Next optimizer دیگر مقصد قدیمی ندارد؛ favicon با لوگوی bundled، سرویس مستقل اختیاری و initials در عدم config/خطا کار می‌کند. هیچ asset یا صفحه‌ای حذف نشده.

## جدول تنظیمات لازم (مالک، نه مقدار واقعی یا secret در Git)

| سطح | تنظیمات |
| --- | --- |
| GitHub repository variables | `CRM_AUTOMATION_ENABLED=true` فقط بعد از ایجاد workflowهای مستقل و بررسی مجوز؛ `CRM_INFRA_REPOSITORY`، `CRM_FACTORY_REPOSITORY` و `CRM_PREVIEW_REPOSITORY` نام یک repo در **همان owner**، بدون owner/URL. قراردادهای workflow filename، ref main و ورودی‌های اصلی حفظ شده‌اند. `CRM_WORKFLOW_DISPATCHER_CLIENT_ID`، و secret `CRM_WORKFLOW_DISPATCHER_PRIVATE_KEY` مربوط به GitHub App مستقل با Actions write فقط برای repo لازم. برای CD/main/tag/Storybook علاوه بر آن `CRM_DEPLOY_DISPATCH_ENABLED=true` لازم است. |
| Crowdin vars | `CRM_CROWDIN_ENABLED=true`، `CRM_CROWDIN_BASE_URL` = HTTPS API origin بدون path (api.crowdin.com یا tenant مستقل). `CRM_CROWDIN_APP_PROJECT_ID` / `CRM_CROWDIN_WEBSITE_PROJECT_ID` / `CRM_CROWDIN_DOCS_PROJECT_ID` شماره‌های پروژهٔ مالک. secrets: `CRM_CROWDIN_APP_TOKEN`، `CRM_CROWDIN_WEBSITE_TOKEN`، `CRM_CROWDIN_DOCS_TOKEN` فقط برای پروژهٔ مربوط. اختیاری: `CRM_CROWDIN_DOCS_MT_ENGINE_ID` و `CRM_CROWDIN_DOCS_AI_PROMPT_ID`. پس از تأیید، manual push روی main برای اولین upload. |
| CI notification | `CRM_MAIN_CI_NOTIFY_ENABLED=true` + secret `CRM_MAIN_CI_FAILURE_WEBHOOK_URL` |
| Skills distribution | `CRM_AGENT_SKILLS_PUBLISH_ENABLED=true` پس از تصدیق provenance و metadata/مجوز، سپس روی main |
| DPA data sync | `CRM_DPA_SYNC_ENABLED=true` + `CRM_DPA_TRUST_API_URL` = URL HTTPS API OneLeet tenant مصوب مستقل (همان schema قبلی)؛ بررسی حقوقی قبل از merge PR |
| Cloudflare | برای هر محیط جداگانه `CRM_CF_DEV_*` / `CRM_CF_PROD_*`: `ACCOUNT_ID` (۳۲ hex)، `WORKER_NAME`، `R2_BUCKET`، `PREVIEW_DOMAIN` (فقط subdomain بدون .workers.dev)، `HOSTS` (دامنه‌های custom جداشده با comma)، دو secret `API_TOKEN` و `WORKERS_SCRIPTS_API_TOKEN` با حداقل scope لازم همان حساب، و `DEPLOYMENT_ID` یکتا در هر build. originهای CRM و docs از envهای R01/R02. از account و R2 جدا و domain مالک استفاده شود. `NEXT_PUBLIC_CRM_ICON_BASE_URL` اختیاری HTTPS. |

سه repo automation و Cloudflare account/route/preview/R2، Crowdin project و DPA tenant را جعل نکردیم. سیاست same-owner برای dispatch انتخاب شد تا credential به حساب دیگر فرستاده نشود؛ اگر مالک واقعاً repo در owner دیگر دارد، قبل از تغییر باید مالکیت و scope مستقل تأیید شود. تغییر نام tagهای release یا workspace packages جزو R08 نیست. خاموش بودن opt-in **به معنای موفقیت قابلیت وابسته نیست**؛ owner باید config را فراهم کند. GitHub ruleset/status required را به‌طور مصنوعی سبز یا غیرفعال نکنید.

## بازتولید و نتایج

روی checkout واقعی مبنا و Node 24.24.0:
```sh
node --experimental-transform-types --test scripts/check-crm-r08.test.mjs
python scripts/check-crm-r08-workflows.py  # PyYAML 6.0.3
node --test scripts/check-vendor-egress.test.mjs scripts/check-outbound-proxy.test.mjs scripts/check-raw-node-egress.test.mjs scripts/check-reporting-privacy.mjs
git diff --check
```

۱۰ تست Node موفق (Crowdin origin و normalizer واقعی با fetch fixture، DPA/notify، config معتبر و منفی، دو اجرای launcher با executable جعلی بدون شبکه، fallback favicon بررسی سورس). ۳ تست Python موفق، شامل ۱۹ مسیر توکن و condition/target/credential و fixtureهای shell، همهٔ cloud translation steps و نبود مقصد ثابت در Workflowها. actionlint 1.7.7 روی workflowهای تغییرکرده (shellcheck/pyflakes خارجی خاموش): موفق؛ description گمشدهٔ action yarn-install افزوده شد. ۲۹ تست regression R03 موفق. JSON محلی و JSON تولیدشده dev با schema واقعی Wrangler 4.131.1 معتبر؛ OpenNext 1.20.0 CLI source مسیر --config در build/deploy و تقدم env در skew-protection را تأیید کرد. هیچ token واقعی، درخواست واقعی Crowdin/GitHub dispatch یا Cloudflare استفاده نشده؛ تست launcher command جعلی است، نه استقرار. دانلود بستهٔ عمومی ابزار تست صرفاً برای بررسی schema/CLI بود.

Workflow جدید `.github/workflows/crm-r08-destinations.yml` فقط push همین شاخه یا dispatch همان ref: fixtureها و build website بدون انتشار. تا اتمام run، build را PASS ندانید.

## نقطهٔ ادامه/بازگشت

۱. نتیجهٔ CI همین SHA و R04 را بررسی کنید؛ build، نوع‌ها و راه‌اندازی محلی وب‌سایت بعد از merge. ۲. مالک repoهای workflow/permission/status، config و حساب‌های مستقل را بسازد؛ dry-run و سپس در محیط غیرعملیاتی با اجازهٔ مسئول کلاد، dispatch/cleanup و callbacks، Storybook و failure notification، Crowdin push/pull واقعی با catalog مصنوعی، DPA draft فقط با تأیید مصوب، Worker/R2/cache/skew/version preview و favicon واقعی آزموده شوند. ۳. مسیرهای خارج از repo و سایر واحدهای R03، R06/R07، R09… و F00/G99 بازند؛ هیچ ادعای تضمین همهٔ شبکه یا قطع کامل سرویس واقعی بدون آزمایش محیطی نداریم. برای rollback، revert کامیت R08 پس از review فقط در محیط dev؛ بازگرداندن مقصدهای قبلی در محیط CRM مجاز نیست؛ در صورت نیاز opt-in خود قابلیت مستقل را خاموش نگه دارید.
