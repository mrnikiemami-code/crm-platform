# طراحی معماری اسناد حسابداری (مستندات رابط کاربری)

این مستند طراحی و نیازمندی‌های یکپارچه‌سازی ماژول اسناد حسابداری در رابط کاربری را شرح می‌دهد. این ماژول در مرحله‌ی اول (Task 1) صرفاً در سطح قرارداد (Contract-Pending) و فایل‌های UI پیاده‌سازی شده و در مرحله دوم (Task 2) به سرور متصل خواهد شد.

## ساختار اطلاعاتی (IA)

در این بخش، اسناد حسابداری در رکوردهای مرتبط با `Person` و `Company` بلافاصله پس از کامپوننت تایم‌لاین اصلی نمایش داده می‌شوند.
تب جدیدی با عنوان "اسناد حسابداری" به `page-layout-tabs` اضافه شده است.

## کامپوننت‌های توسعه داده شده و استفاده شده

- **`AccountingDocuments`**: کامپوننت اصلی که لیست اسناد را دریافت کرده و در جدول نمایش می‌دهد. این کامپوننت با استایل‌های منطبق با استاندارد `--t-color-*` پیاده شده است.
- **`QuotationTimelineActivity`**: نمایش رویدادِ (مثلاً D06) پیش‌فاکتور در تایم‌لاین اصلی که شامل شماره پیش‌فاکتور، زمان جلالی، نام شخص ایجادکننده و لینک به رکورد می‌باشد.
- تب‌های **`accounting-documents-person.page-layout-tab`** و **`accounting-documents-company.page-layout-tab`**.

## وضعیت‌ها (States)

کامپوننت `AccountingDocuments` دارای ۴ وضعیت کلی است:
۱. **Loading**: در زمان واکشی داده‌ها از سرور.
۲. **Empty**: زمانی که هیچ سندی وجود ندارد و کاربر تنها دکمه‌ی ایجاد پیش‌فاکتور را می‌بیند.
۳. **Contract-Pending (در حال توسعه)**: وضعیتی که `UNKNOWN_ACTION` یا عدم دسترسی به متد، یک بنرِ آگاهی‌بخش به کاربر نمایش می‌دهد و از داده‌های فیکسچر (`DESIGN_FIXTURES`) برای شبیه‌سازی UI استفاده می‌شود.
۴. **Success**: دریافت موفقیت‌آمیز داده‌ها (پس از پیاده‌سازی بک‌اند).

## قرارداد رویداد D06

رویداد ایجاد و گردش یک سند در سیستم به عنوان اکتیویتی در تایم‌لاین اضافه خواهد شد (D06). این رویداد در کامپوننت `QuotationTimelineActivity` ساختار زیر را نمایش می‌دهد:
- **اکتور**: شخصی که سند را ایجاد یا ویرایش کرده.
- **زمان**: تاریخ جلالی به همراه زمان دقیق.
- **شناسه رکورد**: لینک به خود رکورد پیش‌فاکتور/سند.

## قرارداد سرویس accounting-documents-list

### Request
```typescript
type ListAccountingDocumentsRequest = {
  personId?: string;
  companyId?: string;
  type?: string;
  search?: string;
  status?: string;
  sort?: string;
  page?: number;
};
```

### Response
```typescript
type ListAccountingDocumentsResponse = {
  status: 'contract-pending' | 'success' | 'error';
  data?: unknown[]; // Type of row to be specified in Task 2
};
```

## فایل‌های ایجاد شده

- \`src/page-layout-tabs/accounting-documents-person.page-layout-tab.ts\`
- \`src/page-layout-tabs/accounting-documents-company.page-layout-tab.ts\`
- \`src/components/accounting-documents.front-component.tsx\`
- \`src/components/accounting-documents.tsx\`
- \`src/data/accounting-documents-api.ts\`
- \`src/domain/accounting-documents/document-types.ts\`
- \`src/domain/accounting-documents/design-fixtures.ts\`
- \`src/components/quotation-timeline-activity.tsx\`
- \`src/components/quotation-timeline-activity.front-component.tsx\`
- \`docs/accounting-documents-design.md\`

## مسئولیت‌های Task 2 (اقدامات بعدی)

مواردی که در Task 2 (سمت سرور یا در یکپارچه‌سازی) باید پیاده‌سازی شوند:
۱. اضافه کردن اکشن `accounting-documents-list` در متد `callQuotationRoute` در NestJS برای پاسخگویی به درخواست‌های واکشی اطلاعات.
۲. پیاده‌سازی منطق ایجاد رویداد `D06` در تایم‌لاین هنگام تولید یا ویرایش یک پیش‌فاکتور.
۳. جایگزینی `DESIGN_FIXTURES` با داده‌های واقعی پس از برقراری موفقیت‌آمیز ارتباط.
۴. پیاده‌سازی عملیاتِ ایجاد پیش‌فاکتور جدید در بک‌اند (دکمه "پیش‌فاکتور جدید").
