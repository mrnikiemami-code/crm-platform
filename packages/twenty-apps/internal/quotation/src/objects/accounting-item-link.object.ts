import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_ITEM_LINK_FIELDS,
  ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// The mapping between one CRM catalog item and its counterpart in one accounting
// package.
//
// IDENTITY IS (connection, externalItemId). A SKU or a name is never used to match:
// names get edited and SKUs collide across suppliers, so matching on either is how two
// different products become one. `externalCode` is kept for display only.
//
// `remoteVersion` is the remote's own change marker. Comparing it before a write is
// what stops the CRM from overwriting an edit the accounting user made in between.
export default defineObject({
  universalIdentifier: ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'accountingItemLink',
  namePlural: 'accountingItemLinks',
  labelSingular: 'نگاشت کالا',
  labelPlural: 'نگاشت کالاها',
  description:
    'کالا/خدمت CRM را به معادل آن در یک اتصال حسابداری نگاشت می‌کند. هویت، اتصال به‌علاوه شناسه خارجی است.',
  icon: 'IconLink',
  labelIdentifierFieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.name,
  fields: [
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام',
      description: 'برچسب خوانا، مثلاً KT6 @ holoo.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.externalItemId,
      type: FieldType.TEXT,
      name: 'externalItemId',
      label: 'شناسه کالای خارجی',
      description:
        'شناسه داخل بسته حسابداری. همراه اتصال، هویت کالا است؛ هرگز نام یا SKU نیست.',
      icon: 'IconHash',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.externalCode,
      type: FieldType.TEXT,
      name: 'externalCode',
      label: 'کد خارجی',
      description:
        'کد نمایشی مقصد؛ فقط برای نمایش. برای تطبیق استفاده نمی‌شود.',
      icon: 'IconFileText',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.remoteVersion,
      type: FieldType.TEXT,
      name: 'remoteVersion',
      label: 'نسخه مقصد',
      description:
        'نشانگر تغییر مقصد در آخرین همگام‌سازی موفق. مقدار متفاوت یعنی رکورد زیر پای ما تغییر کرده است.',
      icon: 'IconVersions',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.lastSyncedAt,
      type: FieldType.DATE_TIME,
      name: 'lastSyncedAt',
      label: 'آخرین همگام‌سازی',
      description: 'زمان آخرین توافق این پیوند با مقصد.',
      icon: 'IconClock',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.observationJson,
      type: FieldType.TEXT,
      name: 'observationJson',
      label: 'اسنپ‌شات مشاهده',
      description:
        'اسنپ‌شات نسخه‌دار مشاهده مقصد (واحد، طبقه، موجودی) در آخرین دریافت موفق.',
      icon: 'IconBraces',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.observationVersion,
      type: FieldType.TEXT,
      name: 'observationVersion',
      label: 'نسخه مشاهده',
      description: 'نسخهٔ طرح observationJson برای خواندن سازگار رو به جلو.',
      icon: 'IconVersions',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.observedAt,
      type: FieldType.DATE_TIME,
      name: 'observedAt',
      label: 'زمان مشاهده',
      description: 'زمان برداشت observationJson از مقصد.',
      icon: 'IconClock',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.syncStatus,
      type: FieldType.SELECT,
      name: 'syncStatus',
      label: 'وضعیت همگام‌سازی',
      description:
        'وضعیت پیوند. نیازمند خروجی دستی برای مقصدی که نمی‌تواند کالا بسازد، نتیجهٔ عادی است نه خطا.',
      icon: 'IconProgress',
      isNullable: false,
      defaultValue: `'PENDING_PUSH'`,
      options: [
        {
          id: SELECT_OPTION_IDS.syncStatusLinked,
          value: 'LINKED',
          label: 'متصل',
          color: 'green',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.syncStatusPendingPush,
          value: 'PENDING_PUSH',
          label: 'در انتظار ارسال',
          color: 'orange',
          position: 1,
        },
        {
          id: SELECT_OPTION_IDS.syncStatusPendingImport,
          value: 'PENDING_IMPORT',
          label: 'در انتظار دریافت',
          color: 'turquoise',
          position: 2,
        },
        {
          id: SELECT_OPTION_IDS.syncStatusConflict,
          value: 'CONFLICT',
          label: 'تعارض',
          color: 'red',
          position: 3,
        },
        {
          id: SELECT_OPTION_IDS.syncStatusManualExport,
          value: 'MANUAL_EXPORT_REQUIRED',
          label: 'نیازمند خروجی دستی',
          color: 'yellow',
          position: 4,
        },
        {
          id: SELECT_OPTION_IDS.syncStatusRemoteDeleted,
          value: 'REMOTE_DELETED',
          label: 'حذف شده در مقصد',
          color: 'gray',
          position: 5,
        },
      ],
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.connection,
      type: FieldType.RELATION,
      name: 'connection',
      label: 'اتصال حسابداری',
      description: 'مقصدی که این پیوند به آن اشاره دارد.',
      icon: 'IconPlugConnected',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.accountingConnectionItemLinks,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'connectionId',
      },
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.item,
      type: FieldType.RELATION,
      name: 'item',
      label: 'کالا / خدمت',
      description: 'آیتم CRM که این پیوند توصیف می‌کند.',
      icon: 'IconBox',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.catalogItemAccountingLinks,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'itemId',
      },
    },
  ],
});
