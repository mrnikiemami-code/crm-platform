// Persian operator-facing copy for quotation lifecycle / PDF UI responses.
// Server exception messages stay English for logs; this map is what the UI shows.

const MESSAGE_BY_CODE: Record<string, string> = {
  PRICE_REFERENCE_FORBIDDEN: 'دسترسی لازم به کالا یا فهرست قیمت وجود ندارد.',
  PRICE_VALIDITY_OVERLAP:
    'بازه اعتبار با قیمت دیگری از همین کالا در این فهرست هم‌پوشانی دارد.',
  PRICE_VALIDITY_RANGE_INVALID: 'تاریخ پایان نباید پیش از تاریخ شروع باشد.',
  PRICE_VALIDITY_DATE_INVALID: 'تاریخ اعتبار معتبر نیست.',
  PRICE_LIST_UNAVAILABLE: 'فهرست قیمت باید فعال و دارای کد باشد.',
  PRICE_ITEM_UNAVAILABLE: 'کالا یا خدمت باید فعال باشد.',
  PRICE_LIST_CURRENCY_INVALID: 'ارز فعال و معتبر را انتخاب کنید.',
  PRICE_LIST_CODE_REQUIRED: 'کد فهرست قیمت را وارد کنید.',
  PRICE_LIST_CODE_INVALID:
    'کد فهرست قیمت باید با حرف انگلیسی یا رقم شروع شود و حداکثر ۶۴ نویسه مجاز (حرف انگلیسی، رقم، نقطه، خط تیره یا زیرخط) داشته باشد.',
  PRICE_LIST_CODE_DUPLICATE: 'کد فهرست قیمت تکراری است.',
  PRICE_AMOUNT_REQUIRED: 'مبلغ قیمت را وارد کنید؛ صفر مجاز است.',
  PRICE_VERSION_MIGRATION_CONFLICT:
    'بازهٔ قیمت‌های قدیمی این فهرست با مدل نسخه سازگار نیست و بدون تصمیم صریح منتقل نشد.',
  PRICE_VERSION_DRAFT_EXISTS: 'برای این فهرست یک پیش‌نویس باز وجود دارد.',
  PRICE_VERSION_LOCKED: 'نسخهٔ منتشرشده قابل ویرایش نیست.',
  PRICE_VERSION_STALE: 'نسخه تغییر کرده است؛ صفحه را دوباره بارگذاری کنید.',
  PRICE_VERSION_REQUIRED: 'قیمت باید به یک پیش‌نویس نسخه وصل باشد.',
  PRICE_VERSION_ITEM_DUPLICATE: 'این کالا در همین نسخه قبلاً قیمت دارد.',
  PRICE_VERSION_TOO_LARGE: 'تعداد ردیف‌های نسخه از حد مجاز بیشتر است.',
  PRICE_VERSION_DIRECT_WRITE:
    'نسخه فهرست قیمت فقط از فضای قیمت‌گذاری تغییر می‌کند.',
  PRICE_VERSION_SAVE_FAILED: 'ذخیرهٔ قیمت‌ها تأیید نشد.',
  PRICE_VERSION_NOT_FOUND: 'نسخه فهرست قیمت پیدا نشد.',
  PRICE_VERSION_EMPTY: 'نسخه بدون کالا قابل انتشار نیست.',
  PRICE_VERSION_OVERLAP: 'بازه اعتبار با نسخه منتشرشده دیگری تداخل دارد.',
  PRICE_VERSION_TRANSITION_CONFIRM:
    'تغییر بازهٔ اعتبار نیاز به تأیید صریح دارد.',
  PRICE_VERSION_START_BEFORE_TODAY: 'تاریخ شروع نباید قبل از امروز باشد.',
  PRICE_MEMBER_STALE: 'قیمت تغییر کرده است؛ فهرست را دوباره بارگذاری کنید.',
  PRICE_HISTORY_INCOMPLETE: 'سابقه قیمت برای بررسی کامل در دسترس نیست.',
  PRICE_LIST_CURRENCY_IN_USE: 'ارز فهرست دارای سابقه قیمت قابل تغییر نیست.',
  QUOTATION_IMMUTABLE:
    'محتوای این پیش‌فاکتور قفل است. برای تغییر، نسخهٔ جدید صادر کنید.',
  QUOTATION_ALREADY_TERMINAL:
    'این پیش‌فاکتور در وضعیت پایانی است و قابل تغییر نیست.',
  QUOTATION_VERSION_REQUIRED:
    'نسخهٔ پیش‌فاکتور لازم است. صفحه را تازه کنید و دوباره تلاش کنید.',
  QUOTATION_VERSION_CONFLICT:
    'پیش‌فاکتور هم‌زمان تغییر کرده است. صفحه را تازه کنید و دوباره تلاش کنید.',
  QUOTATION_LINES_FROZEN:
    'ردیف‌های این پیش‌فاکتور قفل هستند. برای تغییر، نسخهٔ جدید صادر کنید.',
  REVISION_IMMUTABLE:
    'نسخهٔ صادرشدهٔ پیش‌فاکتور مهروموم شده و قابل ویرایش، حذف یا بازسازی نیست.',
  ISSUER_REQUIRED: 'نام قانونی صادرکننده را پیش از صدور سند تکمیل کنید.',
  ISSUER_SETTINGS_FORBIDDEN:
    'تغییر مشخصات حقوقی صادرکننده فقط برای مدیر تنظیمات فضای کاری مجاز است.',
  ISSUER_CLIENT_OVERRIDE_FORBIDDEN:
    'مشخصات حقوقی صادرکننده از نمایه فضای کاری خوانده می‌شود و قابل ارسال دستی نیست.',
  ISSUER_PROFILE_REFRESH_REQUIRED:
    'مشخصات صادرکنندهٔ این پیش‌فاکتور با نمایهٔ حقوقی فعلی فضای کاری هم‌خوان نیست؛ پیش‌نویس را باز کرده و مشخصات صادرکننده را بروزرسانی و ذخیره کنید.',
  SELLER_MEMBER_INVALID: 'شناسه فروشنده انتخاب‌شده معتبر نیست.',
  SELLER_MEMBER_NOT_AVAILABLE:
    'فروشنده انتخاب‌شده در این فضای کاری فعال یا قابل دسترس نیست.',
  SELLER_LABEL_FORGED:
    'نام فروشنده فقط از عضو فعال فضای کاری خوانده می‌شود و ثبت یا جعل متن آزاد مجاز نیست.',
  SELLER_MAPPING_REQUIRED:
    'برای فروشنده این پیش‌فاکتور، کد ویزیتور در این مقصد حسابداری نگاشت نشده است.',
  SELLER_MAPPING_STALE:
    'نگاشت فروشنده به ویزیتور با نسخه یا مجموعه داده فعلی اتصال هم‌خوان نیست؛ نگاشت را در تنظیمات اتصال بررسی و ذخیره کنید.',
  SELLER_MAPPING_AMBIGUOUS:
    'نگاشت فروشنده به ویزیتور در این مقصد مبهم یا تکراری است.',
  SELLER_MAPPING_CROSS_DESTINATION:
    'نگاشت فروشنده متعلق به مقصد حسابداری دیگری است.',
  TRANSITION_NOT_ALLOWED: 'این تغییر وضعیت مجاز نیست.',
  PERMISSION_MISSING: 'مجوز لازم برای این عملیات را ندارید.',
  QUOTATION_NOT_FOUND: 'پیش‌فاکتور یافت نشد.',
  CUSTOMER_NOT_FOUND: 'مشتری انتخاب‌شده پیدا نشد. یک مشتری واقعی انتخاب کنید.',
  TOTALS_INCONSISTENT:
    'جمع مبالغ سند با ردیف‌ها هم‌خوان نیست؛ صفحه را تازه کنید و دوباره تلاش کنید.',
  DOCUMENT_HAS_NO_LINES: 'حداقل یک ردیف کالا یا خدمت لازم است.',
  LINE_INVALID: 'یکی از ردیف‌های سند کامل نیست.',
  INVALID_EXACT_AMOUNT: 'قالب یکی از مبالغ معتبر نیست.',
  CUSTOMER_INVALID: 'مشتری سند باید دقیقاً یک شخص یا یک شرکت باشد.',
  TAX_POLICY_REQUIRED:
    'برای سند دارای مالیات باید یک سیاست مالیات معتبر انتخاب شود.',
  TAX_POLICY_UNKNOWN:
    'سیاست مالیات انتخاب‌شده در تنظیمات این فضای کاری تعریف نشده است.',
  TAX_POLICY_INACTIVE:
    'این سیاست مالیات غیرفعال است؛ برای پیش‌فاکتور جدید سیاست فعال انتخاب کنید.',
  TAX_POLICY_RATE_MISMATCH:
    'نرخ اعلام‌شده با سیاست مالیات انتخاب‌شده هم‌خوان نیست.',
  TAX_RATE_REQUIRED:
    'نرخ مالیات اعمال‌شده همراه سند اعلام نشده است؛ صفحه را تازه کنید.',
  TAX_RATE_OUT_OF_RANGE: 'درصد مالیات باید بین ۰ و ۱۰۰ باشد.',
  TAX_POLICY_UNAVAILABLE:
    'سیاست‌های مالیات این فضای کاری در دسترس نیست؛ با مدیر سامانه تماس بگیرید.',
  TAX_POLICY_UNREADABLE:
    'نرخ ذخیره‌شدهٔ سیاست مالیات خوانده نشد؛ تنظیمات مالیات را بررسی کنید.',
  TAX_SETTINGS_FORBIDDEN:
    'تغییر تنظیمات مالیات فقط برای مدیر فضای کاری مجاز است.',
  TAX_POLICY_WRITE_FORBIDDEN:
    'سیاست مالیات فقط از صفحهٔ تنظیمات مالیات قابل تغییر است.',
  PRICE_PROVENANCE_INVALID:
    'قیمت یا فهرست انتخاب‌شده تغییر کرده است؛ کالا را دوباره انتخاب کنید.',
  QUOTATION_DRAFT_SAVE_REQUIRED:
    'قیمت، مبالغ و ردیف‌ها را از فرم اصلی پیش‌فاکتور تغییر دهید.',
  UNIT_MAPPING_REQUIRED:
    'واحد اندازه‌گیری معتبر و فعال هر ردیف را از کاتالوگ انتخاب کنید.',
  ACCOUNTING_CODE_IN_USE:
    'کد حسابداری این مرجع پس از استفاده در پیش‌فاکتور قفل شده و قابل تغییر نیست.',
  ACCOUNTING_SNAPSHOT_CLIENT_FORBIDDEN:
    'کد حسابداری مالیات، ارز و واحد فقط توسط سرور از مراجع اسنپ می‌شود و از درخواست قابل ارسال نیست.',
  ACCOUNTING_REFERENCE_NOT_FOUND:
    'مرجع مالیات یا ارز انتخاب‌شده برای اسنپ‌شات کد حسابداری پیدا نشد.',
  CURRENCY_CATALOG_UNAVAILABLE:
    'فهرست ارز این فضای کاری در دسترس نیست؛ ذخیره پیش‌فاکتور ممکن نیست.',
  CURRENCY_REFERENCE_NOT_FOUND:
    'ارز سند در فهرست ارز فضای کاری تعریف نشده است.',
  CURRENCY_CODE_REQUIRED: 'ارز سند برای ذخیره پیش‌فاکتور لازم است.',
  ACCOUNTING_SETTINGS_FORBIDDEN:
    'تغییر تنظیمات حسابداری فقط برای مدیر فضای کاری یا هویت برنامهٔ مجاز انجام می‌شود.',
  ACCOUNTING_CONNECTION_WRITE_FORBIDDEN:
    'اتصال حسابداری فقط از صفحهٔ تنظیمات حسابداری قابل تغییر است.',
  ACCOUNTING_CONNECTION_NOT_FOUND: 'اتصال حسابداری انتخاب‌شده یافت نشد.',
  ACCOUNTING_ADAPTER_UNAVAILABLE:
    'برای این نرم‌افزار آداپتور عملیاتی فعال نیست؛ اتصال آمادهٔ ارسال محسوب نمی‌شود.',
  ACCOUNTING_CURRENCY_UNCONFIRMED:
    'واحد پول تأیید نشده است؛ ارسال سند مالی تا تعیین ریال یا تومان مسدود است.',
  ACCOUNTING_DISPATCH_LOCKED: 'ارسال سند مالی به مقصد در این نسخه غیرفعال است.',
  PERSISTENCE_FAILED: 'ذخیره پیش‌فاکتور انجام نشد.',
  INVALID_INPUT: 'درخواست نامعتبر است.',
  AUTH_REQUIRED: 'برای این عملیات باید وارد حساب کاربری شوید.',
  CUSTOMER_LINK_STATUS_FORBIDDEN:
    'فقط برای پیش‌فاکتورهای آماده ارسال یا ارسال‌شده می‌توان لینک ساخت.',
  CUSTOMER_LINK_NOT_FOUND: 'لینک مشتری یافت نشد.',
  CUSTOMER_LINK_QUOTATION_MISMATCH: 'این لینک متعلق به این پیش‌فاکتور نیست.',
  CUSTOMER_LINK_CREATE_FAILED: 'صدور لینک مشتری انجام نشد.',
  API_URL_MISSING: 'آدرس عمومی سامانه برای ساخت لینک تنظیم نشده است.',
  DUPLICATE_SHARE: 'این پیش‌فاکتور قبلاً از همین کانال با موفقیت ارسال شده است.',
  SALES_REP_INACTIVE:
    'مسئول فروش این پیش‌فاکتور غیرفعال شده است؛ مسئول فروش فعالی انتخاب کنید.',
  SALES_REP_NOT_FOUND:
    'مسئول فروش این پیش‌فاکتور در فهرست حسابداری یافت نشد؛ دوباره انتخاب کنید.',
  SALES_REP_CONNECTION_UNAVAILABLE:
    'اتصال حسابداری پیش‌فرض برای مسئول فروش در دسترس نیست.',
};

export const persianMessageForQuotationCode = (
  code: string,
  fallback?: string,
): string => MESSAGE_BY_CODE[code] ?? fallback ?? 'عملیات انجام نشد.';

export const extractQuotationErrorCode = (message: string): string | null => {
  const match = /^([A-Z][A-Z0-9_]+):/.exec(message);

  if (match !== null) {
    return match[1];
  }

  if (
    message.includes('QUOTATION_IMMUTABLE') ||
    message.includes('immutable')
  ) {
    return 'QUOTATION_IMMUTABLE';
  }

  if (
    message.includes('VERSION_CONFLICT') ||
    message.includes('concurrently')
  ) {
    return 'QUOTATION_VERSION_CONFLICT';
  }

  if (message.includes('VERSION_REQUIRED')) {
    return 'QUOTATION_VERSION_REQUIRED';
  }

  // Workspace ORM RLS denial (limited role reading accountingConnection).
  if (message.includes('does not have permission')) {
    return 'PERMISSION_DENIED';
  }

  if (message.includes('PERMISSION_MISSING') || message.includes('requires')) {
    return 'PERMISSION_MISSING';
  }

  if (message.includes('not a legal transition')) {
    return 'TRANSITION_NOT_ALLOWED';
  }

  if (message.includes('terminal')) {
    return 'QUOTATION_ALREADY_TERMINAL';
  }

  return null;
};
