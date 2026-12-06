import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  QUOTATION_OBJECT_UNIVERSAL_IDENTIFIER,
  QUOTATION_REVISION_FIELDS,
  QUOTATION_REVISION_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// The immutable record of what a customer was shown.
//
// `snapshotJson` holds the canonical snapshot and `snapshotHash` is the sha256 of its
// canonical form. The platform offers no immutability guarantee, so the guarantee is
// the hash: a stored revision is never edited, and any proposed change is compared
// against the hash and refused (see checkRevisionUnchanged).
//
// Not editable and not creatable from the UI: a revision is produced by issuing the
// quotation, never typed.
export default defineObject({
  universalIdentifier: QUOTATION_REVISION_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'quotationRevision',
  namePlural: 'quotationRevisions',
  labelSingular: 'نسخه پیش‌فاکتور',
  labelPlural: 'نسخه‌های پیش‌فاکتور',
  description:
    'نسخهٔ صادر و مهرشدهٔ پیش‌فاکتور: اسنپ‌شات استاندارد به‌همراه هش. هرگز ویرایش نمی‌شود.',
  icon: 'IconVersions',
  isUICreatable: false,
  isUIEditable: false,
  labelIdentifierFieldMetadataUniversalIdentifier: QUOTATION_REVISION_FIELDS.name,
  fields: [
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'عنوان',
      description: 'مثلاً QT-1403-000123 v2.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.version,
      type: FieldType.NUMBER,
      name: 'version',
      label: 'شماره نسخه',
      description: 'از یک شروع می‌شود؛ یک واحد بیشتر از بالاترین نسخهٔ موجود.',
      icon: 'IconHash',
      isNullable: false,
      defaultValue: 0,
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.status,
      type: FieldType.SELECT,
      name: 'status',
      label: 'وضعیت',
      description:
        'صادر شده تا وقتی نسخهٔ در اختیار مشتری است؛ پس از صدور نسخهٔ جدیدتر جایگزین می‌شود.',
      icon: 'IconProgress',
      isNullable: false,
      defaultValue: `'ISSUED'`,
      options: [
        {
          id: SELECT_OPTION_IDS.revisionStatusIssued,
          value: 'ISSUED',
          label: 'صادر شده',
          color: 'blue',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.revisionStatusSuperseded,
          value: 'SUPERSEDED',
          label: 'جایگزین شده',
          color: 'gray',
          position: 1,
        },
      ],
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.snapshotJson,
      type: FieldType.RAW_JSON,
      name: 'snapshotJson',
      label: 'اسنپ‌شات',
      description:
        'اسنپ‌شات استاندارد محتوای پیش‌فاکتور؛ همهٔ مبالغ به‌صورت رشتهٔ اعشار دقیق.',
      icon: 'IconBraces',
      isNullable: false,
      // SDK rejects defaultValue:null on NOT NULL RAW_JSON. Keep a schema placeholder
      // only; Nest sealIfMissing is the sole writer and refuses incomplete seals, and
      // GraphQL revision create/update hooks refuse every generic mutation.
      defaultValue: {},
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.snapshotHash,
      type: FieldType.TEXT,
      name: 'snapshotHash',
      label: 'هش اسنپ‌شات',
      description:
        'هش sha256 اسنپ‌شات استاندارد. هر تلاش برای تغییر نسخهٔ ذخیره‌شده در برابر این مقدار قابل تشخیص است.',
      icon: 'IconFingerprint',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.totalExact,
      type: FieldType.TEXT,
      name: 'totalExact',
      label: 'جمع کل (دقیق)',
      description: 'جمع کل در زمان صدور، به‌صورت اعشار دقیق.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.issuedAt,
      type: FieldType.DATE_TIME,
      name: 'issuedAt',
      label: 'زمان صدور',
      description: 'زمان مهر شدن این نسخه.',
      icon: 'IconClock',
      // SDK rejects NOT NULL DATE_TIME without a non-null default. Fail-closed:
      // Nest always sets issuedAt on seal; readSealedQuotation rejects missing
      // issuedAt; GraphQL revision writes are refused. No historical nulls exist.
      isNullable: true,
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.issuedBy,
      type: FieldType.TEXT,
      name: 'issuedBy',
      label: 'صادرکننده',
      description:
        'شناسه عضو فضای کاری که نسخه را صادر کرده. متن است نه رابطه، تا با حذف عضو رکورد باقی بماند.',
      icon: 'IconUser',
      isNullable: true,
    },
    {
      universalIdentifier: QUOTATION_REVISION_FIELDS.quotation,
      type: FieldType.RELATION,
      name: 'quotation',
      label: 'پیش‌فاکتور',
      description: 'پیش‌فاکتوری که این نسخه متعلق به آن است.',
      icon: 'IconFileInvoice',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        QUOTATION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.quotationRevisions,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'quotationId',
      },
    },
  ],
});
