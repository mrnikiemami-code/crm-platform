import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_PARTY_LINK_FIELDS,
  ACCOUNTING_PARTY_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// The mapping between one CRM person/company and its counterpart in one accounting package.
//
// WHY A SEPARATE OBJECT AND NOT A REUSED ITEM LINK: identity is (connection, external id) and
// the entity on this side is a CUSTOMER. Storing a customer id in a catalog-item link would
// make "what is this item over there" and "what is this customer over there" the same question,
// and the first catalog lookup would answer with a customer code.
//
// `internalPartyId` is text, not a relation, because the target is a person OR a company and a
// nullable pair of relations would let a row claim both. `partyType` says which table the id
// belongs to; the app never guesses.
export default defineObject({
  universalIdentifier: ACCOUNTING_PARTY_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'accountingPartyLink',
  namePlural: 'accountingPartyLinks',
  labelSingular: 'نگاشت شخص',
  labelPlural: 'نگاشت اشخاص',
  description:
    'شخص یا شرکت CRM را به معادل آن در یک اتصال حسابداری نگاشت می‌کند.',
  icon: 'IconUsers',
  labelIdentifierFieldMetadataUniversalIdentifier:
    ACCOUNTING_PARTY_LINK_FIELDS.name,
  fields: [
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام',
      description: 'برچسب خوانا، مثلاً شرکت نمونه @ آسان.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.externalPartyId,
      type: FieldType.TEXT,
      name: 'externalPartyId',
      label: 'شناسه شخص خارجی',
      description:
        'هویت مشتری داخل بسته حسابداری. همراه اتصال، هویت مشتری است؛ هرگز نام نیست.',
      icon: 'IconHash',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.externalCode,
      type: FieldType.TEXT,
      name: 'externalCode',
      label: 'کد خارجی',
      description: 'کد نمایشی مقصد؛ فقط برای نمایش. برای تطبیق استفاده نمی‌شود.',
      icon: 'IconFileText',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.sourceProfile,
      type: FieldType.TEXT,
      name: 'sourceProfile',
      label: 'اطلاعات اختصاصی مقصد حسابداری',
      description: 'Optional vendor-owned ledger and commercial attributes, connection scoped. Not the CRM accountingCode.',
      icon: 'IconFileText',
      isNullable: true,
      defaultValue: null,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.remoteVersion,
      type: FieldType.TEXT,
      name: 'remoteVersion',
      label: 'نسخه مقصد',
      description:
        'نشانگر تغییر در آخرین همگام‌سازی موفق. مقدار متفاوت یعنی رکورد زیر پای ما تغییر کرده است.',
      icon: 'IconVersions',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.lastSyncedAt,
      type: FieldType.DATE_TIME,
      name: 'lastSyncedAt',
      label: 'آخرین همگام‌سازی',
      description: 'زمان آخرین توافق این پیوند با مقصد.',
      icon: 'IconClock',
      isNullable: true,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.syncStatus,
      type: FieldType.SELECT,
      name: 'syncStatus',
      label: 'وضعیت همگام‌سازی',
      description:
        'وضعیت پیوند. نیازمند خروجی دستی نتیجهٔ عادی است، نه خطا.',
      icon: 'IconProgress',
      isNullable: false,
      defaultValue: `'PENDING_IMPORT'`,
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
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.partyType,
      type: FieldType.SELECT,
      name: 'partyType',
      label: 'نوع طرف',
      description:
        'جدول CRM که internalPartyId به آن اشاره دارد. این تمایز در CRM نگه داشته می‌شود.',
      icon: 'IconCategory',
      isNullable: false,
      defaultValue: `'COMPANY'`,
      options: [
        {
          id: SELECT_OPTION_IDS.accountingPartyTypePerson,
          value: 'PERSON',
          label: 'شخص',
          color: 'blue',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.accountingPartyTypeCompany,
          value: 'COMPANY',
          label: 'شرکت',
          color: 'purple',
          position: 1,
        },
      ],
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.internalPartyId,
      type: FieldType.TEXT,
      name: 'internalPartyId',
      label: 'شناسه طرف داخلی',
      description:
        'شناسه شخص یا شرکت CRM. متن است چون جدول هدف به partyType وابسته است.',
      icon: 'IconId',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.connection,
      type: FieldType.RELATION,
      name: 'connection',
      label: 'اتصال حسابداری',
      description: 'مقصدی که این پیوند به آن اشاره دارد.',
      icon: 'IconPlugConnected',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.accountingConnectionPartyLinks,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'connectionId',
      },
    },
  ],
});
