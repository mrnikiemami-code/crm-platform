import {
  defineObject,
  FieldType,
  RelationType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_CONNECTION_FIELDS,
  ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_ITEM_LINK_FIELDS,
  ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_PARTY_LINK_FIELDS,
  ACCOUNTING_PARTY_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_OPERATION_FIELDS,
  ACCOUNTING_SYNC_OPERATION_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// One configured accounting destination. Vendor-neutral by construction: `adapterId`
// names a contract implementation, never a vendor hardwired into the app.
//
// NO CREDENTIAL FIELD HERE. Secrets are declared as `applicationVariables` with
// `isSecret: true`, which the platform encrypts per workspace and injects into the
// logic-function context. Storing a token in a record would put it in the UI, in
// exports and in backups.
//
// `capabilities` is the JSON the adapter reported, kept on the record so a decision
// taken yesterday ("we could create items then") is still explainable today.
export default defineObject({
  universalIdentifier: ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'accountingConnection',
  namePlural: 'accountingConnections',
  labelSingular: 'اتصال حسابداری',
  labelPlural: 'اتصال‌های حسابداری',
  description:
    'مقصد حسابداری پیکربندی‌شده، همراه با قابلیت‌هایی که آداپتر گزارش کرده است.',
  icon: 'IconPlugConnected',
  labelIdentifierFieldMetadataUniversalIdentifier: ACCOUNTING_CONNECTION_FIELDS.name,
  fields: [
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام',
      description: 'For example سامانه حسابداری فروشگاه مرکزی.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.adapterId,
      type: FieldType.TEXT,
      name: 'adapterId',
      label: 'شناسه آداپتر',
      description:
        'شناسهٔ پایدار پیاده‌سازی آداپتر، مثلاً mock یا holoo. هرگز نام نمایشی نیست.',
      icon: 'IconPlugConnected',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.adapterVersion,
      type: FieldType.TEXT,
      name: 'adapterVersion',
      label: 'نسخه آداپتر',
      description:
        'نسخهٔ قرارداد آداپتری که اتصال روی آن پیکربندی شده تا تغییر رفتار عمدی باشد.',
      icon: 'IconVersions',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.capabilities,
      type: FieldType.RAW_JSON,
      name: 'capabilities',
      label: 'قابلیت‌ها',
      description:
        'آنچه این مقصد واقعاً می‌تواند انجام دهد، طبق گزارش آداپتر. هر نوشتن را محدود می‌کند؛ عملیات پشتیبانی‌نشده نیازمند خروجی دستی می‌شود، نه موفقیت خاموش.',
      icon: 'IconListCheck',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.isActive,
      type: FieldType.BOOLEAN,
      name: 'isActive',
      label: 'فعال',
      description: 'اتصال غیرفعال تاریخچه را نگه می‌دارد ولی عملیات جدید نمی‌گیرد.',
      icon: 'IconCircleCheck',
      isNullable: false,
      defaultValue: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.isDefault,
      type: FieldType.BOOLEAN,
      name: 'isDefault',
      label: 'پیش‌فرض فضای کاری',
      description:
        'حداکثر یک اتصال فعال می‌تواند مقصد پیش‌فرض فضای کاری باشد. ردیف‌های موجود تا تنظیم مجاز پیش‌فرض، false می‌مانند.',
      icon: 'IconStar',
      isNullable: false,
      isUIEditable: false,
      defaultValue: false,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.lastHealthCheckAt,
      type: FieldType.DATE_TIME,
      name: 'lastHealthCheckAt',
      label: 'آخرین آزمایش سلامت',
      description: 'زمان آخرین موفقیت آزمایش اتصال.',
      icon: 'IconClock',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.baseUrl,
      type: FieldType.TEXT,
      name: 'baseUrl',
      label: 'نشانی سرویس',
      description:
        'نشانی API مقصد. هرگز نام کاربری، رمز یا توکن ندارد؛ اعتبارنامه‌ها راز فضای کاری هستند.',
      icon: 'IconWorld',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.remoteUserId,
      type: FieldType.TEXT,
      name: 'remoteUserId',
      label: 'شناسه کاربر مقصد',
      description:
        'کاربر مقصدی که CRM به‌نام او می‌نویسد؛ متن است چون شناسهٔ مقصد است نه کاربر CRM.',
      icon: 'IconUser',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.defaultStorageId,
      type: FieldType.TEXT,
      name: 'defaultStorageId',
      label: 'شناسه انبار پیش‌فرض',
      description:
        'انباری که مقصد باید ردیف را در آن ثبت کند. خالی یعنی پیش‌فرض آداپتر.',
      icon: 'IconBuildingWarehouse',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.moneyUnit,
      type: FieldType.SELECT,
      name: 'moneyUnit',
      label: 'واحد مبلغ',
      description:
        'واحدی که مقصد مبالغ را با آن نگه می‌دارد. تأییدنشده پیش‌فرض امن است و هر انتقال مبلغ را مسدود می‌کند.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: `'UNCONFIRMED'`,
      options: [
        {
          id: SELECT_OPTION_IDS.accountingMoneyUnitUnconfirmed,
          value: 'UNCONFIRMED',
          label: 'تأییدنشده',
          color: 'red',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.accountingMoneyUnitRial,
          value: 'RIAL',
          label: 'ریال',
          color: 'green',
          position: 1,
        },
        {
          id: SELECT_OPTION_IDS.accountingMoneyUnitToman,
          value: 'TOMAN',
          label: 'تومان',
          color: 'blue',
          position: 2,
        },
      ],
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.transportApproved,
      type: FieldType.BOOLEAN,
      name: 'transportApproved',
      label: 'حمل‌ونقل تأییدشده',
      description:
        'آیا فرد TLS/تونل این مقصد را تأیید کرده است. تا true شدن، نوشتن بسته می‌ماند.',
      icon: 'IconLock',
      isNullable: false,
      defaultValue: false,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.specialCodes,
      type: FieldType.RAW_JSON,
      name: 'specialCodes',
      label: 'کدهای ویژه کالا',
      description:
        'کدام کدهای ویژهٔ مقصد (تخفیف، عوارض، مالیات) در این نصب وجود دارند. ارسال کد تعریف‌نشده در مقصد خطا می‌دهد.',
      icon: 'IconCode',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.financialSettings,
      type: FieldType.RAW_JSON,
      name: 'financialSettings',
      label: 'تنظیمات مالی',
      description:
        'پایه و نگاشت ارز، نرخ تبدیل، و پروفایل آزمایشی. فقط فیلدهایی که مقصد اعلام کرده خوانده می‌شوند.',
      icon: 'IconCurrencyDollar',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.healthState,
      type: FieldType.SELECT,
      name: 'healthState',
      label: 'سلامت',
      description: 'نتیجهٔ آخرین آزمایش اتصال.',
      icon: 'IconHeartbeat',
      isNullable: false,
      defaultValue: `'UNKNOWN'`,
      options: [
        {
          id: SELECT_OPTION_IDS.accountingHealthUnknown,
          value: 'UNKNOWN',
          label: 'آزمایش‌نشده',
          color: 'gray',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.accountingHealthOk,
          value: 'OK',
          label: 'پاسخ داد',
          color: 'green',
          position: 1,
        },
        {
          id: SELECT_OPTION_IDS.accountingHealthFailed,
          value: 'FAILED',
          label: 'خطا',
          color: 'red',
          position: 2,
        },
      ],
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.lastHealthMessage,
      type: FieldType.TEXT,
      name: 'lastHealthMessage',
      label: 'پیام آخرین آزمایش',
      description:
        'نتیجهٔ خوانای آخرین آزمایش، شامل علت خطا. فارسی است چون اپراتور روی آن عمل می‌کند.',
      icon: 'IconMessage',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.priceGroupMappings,
      type: FieldType.RAW_JSON,
      name: 'priceGroupMappings',
      label: 'نگاشت گروه قیمتی مشتریان',
      description: 'Explicit destination price-group id to CRM PriceList id; server-owned, never inferred from price position.',
      icon: 'IconListDetails',
      isNullable: true,
      isUIEditable: false,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.datasetBindingId,
      type: FieldType.TEXT,
      name: 'datasetBindingId',
      label: 'شناسه مجموعه داده تأییدشده',
      description: 'Non-secret, administrator-attested dataset identity; immutable after binding. Not proof of vendor identity.',
      icon: 'IconDatabase',
      isNullable: true,
      isUIEditable: false,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTION_FIELDS.verificationState,
      type: FieldType.SELECT,
      name: 'verificationState',
      label: 'تأیید هویت',
      description:
        'آزمایشی یا فعالِ تأییدنشده تا وقتی سرور واقعی پاسخ دهد؛ سپس فعالِ تأییدشده.',
      icon: 'IconShieldCheck',
      isNullable: false,
      defaultValue: `'LIVE_UNVERIFIED'`,
      options: [
        {
          id: SELECT_OPTION_IDS.accountingVerificationMock,
          value: 'MOCK',
          label: 'آزمایشی',
          color: 'gray',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.accountingVerificationLiveUnverified,
          value: 'LIVE_UNVERIFIED',
          label: 'فعال، تأییدنشده',
          color: 'orange',
          position: 1,
        },
        {
          id: SELECT_OPTION_IDS.accountingVerificationLiveVerified,
          value: 'LIVE_VERIFIED',
          label: 'فعال، تأییدشده',
          color: 'green',
          position: 2,
        },
      ],
    },
    {
      universalIdentifier: RELATION_FIELDS.accountingConnectionPartyLinks,
      type: FieldType.RELATION,
      name: 'partyLinks',
      label: 'نگاشت اشخاص',
      description: 'اشخاص و شرکت‌های نگاشته‌شده به این مقصد.',
      icon: 'IconUsers',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_PARTY_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        ACCOUNTING_PARTY_LINK_FIELDS.connection,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
    {
      universalIdentifier: RELATION_FIELDS.accountingConnectionItemLinks,
      type: FieldType.RELATION,
      name: 'itemLinks',
      label: 'نگاشت کالاها',
      description: 'کالا و خدمات نگاشته‌شده به این مقصد.',
      icon: 'IconLink',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        ACCOUNTING_ITEM_LINK_FIELDS.connection,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
    {
      universalIdentifier: RELATION_FIELDS.accountingConnectionSyncOperations,
      type: FieldType.RELATION,
      name: 'syncOperations',
      label: 'عملیات همگام‌سازی',
      description:
        'هر نوشتنِ تلاش‌شده روی این مقصد. مغایرت‌گیری از همین دفتر می‌خواند.',
      icon: 'IconArrowsExchange',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_SYNC_OPERATION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        ACCOUNTING_SYNC_OPERATION_FIELDS.connection,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
  ],
});
