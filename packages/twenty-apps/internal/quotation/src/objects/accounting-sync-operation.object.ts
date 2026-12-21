import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_OPERATION_FIELDS,
  ACCOUNTING_SYNC_OPERATION_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// The durable ledger of every write attempted against an accounting package.
//
// WHY THIS EXISTS AT ALL: the platform's logic-function queue retries a bounded number
// of times and then discards the failure, leaving only a log line, and it has no
// dead-letter store. An accounting push that fails for good would therefore disappear.
// This record outlives the job: a reconciliation pass reads anything left
// FAILED_FINAL or MANUAL_EXPORT_REQUIRED.
//
// The record's own id is derived from (connection, kind, entity, revision), so the
// database's uniqueness on the primary key IS the idempotency guarantee: a retry
// cannot insert a second row for the same intended write.
export default defineObject({
  universalIdentifier: ACCOUNTING_SYNC_OPERATION_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'accountingSyncOperation',
  namePlural: 'accountingSyncOperations',
  labelSingular: 'سابقه تبادل اطلاعات حسابداری',
  labelPlural: 'سوابق تبادل اطلاعات حسابداری',
  description:
    'یک تلاش نوشتن به سامانه حسابداری، با کلید یکتایی، تعداد تلاش و نتیجه.',
  icon: 'IconArrowsExchange',
  isUICreatable: false,
  isUIEditable: false,
  labelIdentifierFieldMetadataUniversalIdentifier:
    ACCOUNTING_SYNC_OPERATION_FIELDS.name,
  fields: [
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'عنوان',
      description: 'مثلاً CATALOG_ITEM_UPDATE item-1 rev 2.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.kind,
      type: FieldType.SELECT,
      name: 'kind',
      label: 'نوع عملیات',
      description: 'نوع این نوشتن چیست.',
      icon: 'IconCategory',
      isNullable: false,
      // Non-nullable SELECT requires an explicit option default for metadata apply.
      defaultValue: `'CATALOG_ITEM_CREATE'`,
      options: [
        {
          id: SELECT_OPTION_IDS.operationKindItemCreate,
          value: 'CATALOG_ITEM_CREATE',
          label: 'ایجاد کالا',
          color: 'blue',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.operationKindItemUpdate,
          value: 'CATALOG_ITEM_UPDATE',
          label: 'ویرایش کالا',
          color: 'blue',
          position: 1,
        },
        {
          id: SELECT_OPTION_IDS.operationKindItemDeactivate,
          value: 'CATALOG_ITEM_DEACTIVATE',
          label: 'غیرفعال‌سازی کالا',
          color: 'orange',
          position: 2,
        },
        {
          id: SELECT_OPTION_IDS.operationKindRevisionPush,
          value: 'QUOTATION_REVISION_PUSH',
          label: 'ارسال نسخه پیش‌فاکتور',
          color: 'purple',
          position: 3,
        },
        { id: SELECT_OPTION_IDS.operationKindPartyCreate, value: 'PARTY_CREATE', label: 'ایجاد مشتری حسابداری', color: 'blue', position: 4 },
        { id: SELECT_OPTION_IDS.operationKindPartyUpdate, value: 'PARTY_UPDATE', label: 'ویرایش مشتری حسابداری', color: 'blue', position: 5 },
      ],
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.state,
      type: FieldType.SELECT,
      name: 'state',
      label: 'وضعیت',
      description:
        'نیازمند خروجی دستی و خطای قطعی وضعیت‌هایی هستند که مغایرت‌گیری برمی‌دارد؛ هیچ‌کدام بی‌صدا تکرار نمی‌شوند.',
      icon: 'IconProgress',
      isNullable: false,
      defaultValue: `'PENDING'`,
      options: [
        {
          id: SELECT_OPTION_IDS.operationStatePending,
          value: 'PENDING',
          label: 'در انتظار',
          color: 'gray',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.operationStateInFlight,
          value: 'IN_FLIGHT',
          label: 'در حال ارسال',
          color: 'blue',
          position: 1,
        },
        {
          id: SELECT_OPTION_IDS.operationStateSucceeded,
          value: 'SUCCEEDED',
          label: 'موفق',
          color: 'green',
          position: 2,
        },
        {
          id: SELECT_OPTION_IDS.operationStateFailedRetryable,
          value: 'FAILED_RETRYABLE',
          label: 'خطای قابل تکرار',
          color: 'orange',
          position: 3,
        },
        {
          id: SELECT_OPTION_IDS.operationStateFailedFinal,
          value: 'FAILED_FINAL',
          label: 'خطای قطعی',
          color: 'red',
          position: 4,
        },
        {
          id: SELECT_OPTION_IDS.operationStateManualExport,
          value: 'MANUAL_EXPORT_REQUIRED',
          label: 'نیازمند خروجی دستی',
          color: 'yellow',
          position: 5,
        },
        {
          id: SELECT_OPTION_IDS.operationStateCancelled,
          value: 'CANCELLED',
          label: 'لغو شده',
          color: 'gray',
          position: 6,
        },
      ],
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.internalEntityId,
      type: FieldType.TEXT,
      name: 'internalEntityId',
      label: 'شناسه موجودیت داخلی',
      description:
        'رکورد CRM که این عملیات دربارهٔ آن می‌نویسد. متن است چون هدف می‌تواند کالا یا نسخه باشد.',
      icon: 'IconHash',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.internalRevision,
      type: FieldType.NUMBER,
      name: 'internalRevision',
      label: 'نسخه داخلی',
      description:
        'نسخه اسنپ‌شاتی که این عملیات حمل می‌کند. بخشی از کلید یکتایی است؛ نسخه جدید یعنی عملیات جدید.',
      icon: 'IconVersions',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.attempts,
      type: FieldType.NUMBER,
      name: 'attempts',
      label: 'تعداد تلاش',
      description: 'چند بار تحویل تلاش شده. تکرار در سقف پیکربندی متوقف می‌شود.',
      icon: 'IconRepeat',
      isNullable: false,
      defaultValue: 0,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.externalDocumentId,
      type: FieldType.TEXT,
      name: 'externalDocumentId',
      label: 'شناسه سند خارجی',
      description:
        'شناسه‌ای که سامانه حسابداری برگردانده. تنها اثبات قابل‌اعتماد وجود سند در مقصد.',
      icon: 'IconFileInvoice',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.errorCode,
      type: FieldType.TEXT,
      name: 'errorCode',
      label: 'کد خطا',
      description:
        'کد پایدار آخرین شکست. متن است تا دلیل حتی با پیام آزاد مقصد حفظ شود.',
      icon: 'IconAlertTriangle',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.correlationId,
      type: FieldType.TEXT,
      name: 'correlationId',
      label: 'شناسه همبستگی',
      description:
        'این نوشتن خروجی را به رویداد ورودی احتمالی پیوند می‌دهد تا پژواک خودی از تغییر واقعی جدا شود.',
      icon: 'IconLink',
      isNullable: true,
    },
    {
      // Stable IDs owned by finance lane; consolidated in metadata registry at integration.
      universalIdentifier: '5f3a1d02-951c-56c5-8d5b-0105c4304001',
      type: FieldType.TEXT,
      name: 'payloadFingerprint',
      label: 'اثر انگشت درخواست',
      description: 'SHA-256 of the exact sealed request and destination binding; immutable after claim.',
      icon: 'IconFingerprint',
      isNullable: true,
      isUIEditable: false,
    },
    {
      universalIdentifier: '5f3a1d02-951c-56c5-8d5b-0105c4304002',
      type: FieldType.TEXT,
      name: 'payloadSnapshot',
      label: 'نسخه درخواست حسابداری',
      description: 'Canonical request evidence without tokens or credentials, retained for reconciliation.',
      icon: 'IconFileInvoice',
      isNullable: true,
      isUIEditable: false,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.connection,
      type: FieldType.RELATION,
      name: 'connection',
      label: 'اتصال حسابداری',
      description: 'مقصدی که این عملیات هدف می‌گیرد.',
      icon: 'IconPlugConnected',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.accountingConnectionSyncOperations,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'connectionId',
      },
    },
  ],
});
