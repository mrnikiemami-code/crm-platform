# تحویل R04 — Marketplace، نصب و اجرای تابع

به‌روزرسانی ۲۰۲۶-۱۲-۳۰ — [تحویل نهایی شاخهٔ معمار و دستورهای اجرای مجدد](./HANDOFF-R15.md). بسته‌سازی Lambda در 74c4aa76 برای هر دو نوع handler اصلاح شد. جایگزینی توابع قبلی و مشاهدهٔ شبکه در محیط مقصد لازم است.

مبنا: `727a0efeeee9ef8ab1fe9c0fbac28a4fe545ad9b` در شاخهٔ معمار، پس از N02. وضعیت: **نصب واقعی npm/Yarn و اجرای محلی از بستهٔ نصب‌شده موفق؛ lifecycle کامل DB/Worker/UI/AWS و پذیرش F00/G99 باز**.

## تغییر

guard مورد اعتماد Yarn (`yarn-engine/.yarn/check-destination.cjs`) علاوه بر HTTP/CONNECT اولیه، native fetch اولیه و socket/DNS را کنترل می‌کند و همان blocked domains مشترک از والد به آن داده می‌شود. LocalChildProcessRunnerService قبل از کد app آن asset مورد اعتماد را با --require بار می‌کند. دو متغیر سیاست پس از ادغام env فرایند و کاربر تعیین می‌شوند، بنابراین override سادهٔ env سیاست را بی‌اثر نمی‌کند؛ حذف NODE_OPTIONS کاربر، IPC، قرارداد context، manifest، UUID، و تنظیم registry/CDN/Yarn قبلی حفظ شدند. کد Lambda نصب‌کننده از همان preload جدید استفاده می‌کند؛ در این مبنای قدیمی executor مستقل بود. بسته‌های تازه اکنون guard را قبل از کد تابع می‌خوانند. این guard sandbox عمومی کد نامطمئن یا firewall مرزی نیست.

## نتیجهٔ آزمون واقعی محلی

- Node 24.24.0، npm 11.21.3 و Yarn 4.9.2. `check-registry-privacy.mjs` **۳۲ موفق، صفر شکست**: Axios واقعی، رجیستری/CDN مستقل، token فقط به origin مجاز، منع third origin و مقصد ممنوع در redirect، حالت‌های proxy/safe mode.
- `check-marketplace-npm-install.mjs` **۱ آزمون ترکیبی موفق، صفر شکست** (~۱۰ ثانیه): npm pack/install واقعی روی receiverهای local، registry و CDN مستقل، lockfile و نصب وابستگی واقعی Yarn در local و handler بسته‌بندی Lambda با upload fixture، منع پیش از CONNECT؛ ApplicationInstallService واقعی با storage/DB fixture برای latest و version pinned، نوشته‌شدن handler بسته. سپس با helper واقعی build dependencies و LocalChildProcessRunnerService واقعی node_modules مونتاژ و bootstrap/IPC اجرا شد. تابع نصب‌شده با dependency واقعی دو بار اجرا شد (سرد/استفادهٔ مجدد از layer)، دادهٔ context و HTTP endpoint مجاز صحیح بودند، fetch به مقصد ممنوع از طریق proxy، DNS با resolver loopback و raw proxy ممنوع شدند و receiver ممنوع هیچ hit نداشت. env تزریقی CRM_YARN_BLOCKED_DOMAINS خالی نتوانست سیاست والد را override کند. SDK layer استفاده‌نشده، log/persistence/metadata DI و AWS upload fixture هستند، نه DB/AWS واقعی. دو نصب fresh fixture هستند نه upgrade پایدار.
- Node syntax checks فایل‌های جدید و git diff --check موفق. build کل server، UI یا TypeScript کامل در محیط حاضر انجام نشده‌اند.

بازتولید با روش AUDIT-N02-PACKAGE-INSTALL و بسته‌های ایزوله؛ از scriptهای همین commit استفاده کنید:
```sh
repo="$PWD"
tmp="$(mktemp -d)"
(
  cd "$tmp"
  npm init -y >/dev/null
  npm install --ignore-scripts --no-audit --no-fund esbuild@0.28.2 axios@1.23.0 axios-retry@4.5.0 zod@4.6.7 semver@7.8.6 tar@8.2.3 archiver@7.0.1 @yarnpkg/cli-dist@4.9.2
  cp "$repo/scripts/check-registry-privacy.mjs" "$repo/scripts/check-marketplace-npm-install.mjs" .
  env -i PATH="$PATH" HOME="$HOME" NODE_USE_ENV_PROXY=0 node check-registry-privacy.mjs "$repo"
  env -i PATH="$PATH" HOME="$HOME" NODE_USE_ENV_PROXY=0 node check-marketplace-npm-install.mjs "$repo"
)
```
این‌ها receiver محلی و token مصنوعی دارند. نیازمندی‌ها در dependencyهای پروژه یا محیط موقت نصب شوند، نه تغییر lockfile.

## مرحلهٔ بعد و gate پذیرش

Workflow `.github/workflows/crm-r04-integration.yml` فقط برای شاخهٔ معمار؛ با push این گام اجرا می‌شود، با Postgres/Redis/ClickHouse موقت و بدون secret واقعی: build، آزمون کاتالوگ، هویت بسته، شکست نصب، update manifest، اجرای تابع و uninstall hook. [اجرای ۴۷ آزمون در ۷ مجموعه](https://github.com/mrnikiemami-code/crm-platform/actions/runs/52627245837) موفق بود.  update manifest به‌تنهایی upgrade واقعی Marketplace نیست. در ادامه UI/API با دو Workspace، پایگاه داده/rollback، نسخهٔ جدید واقعی بسته، uninstall، job Worker و cache cold/warm، registry/CDN واقعی متعلق به مالک، gallery/assets/permission و parity کاتالوگ، بسته و نسخهٔ executor واقعی Lambda و egress مرزی مصوب را اثبات کنید. R03 محدودیت redirect/native transport دارد؛ تغییر دادهٔ کاربر، لایسنس، زیرساخت، شاخهٔ کلاد یا deploy انجام نشد. برای merge توسط مسئول کلاد، G99 همچنان باز است.
