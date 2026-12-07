import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_ITEM_LINK_FIELDS,
  ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  CATALOG_ITEM_FIELDS,
  CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_FIELDS,
  PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  QUOTATION_LINE_FIELDS,
  QUOTATION_LINE_OBJECT_UNIVERSAL_IDENTIFIER,
  QUOTATION_UNIT_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// A product or a service that can appear on a quotation line.
//
// NO INVENTORY FIELD, ON PURPOSE: stock and valuation stay in the accounting or
// inventory system by the agreed boundary. A CRM-side quantity would be a second
// answer to "how many are left" and it would drift from the first.
//
// T04: one independent base selling price on the item, as exact decimal text.
// Named-list prices retain their existing separate Price records. No backfill.
export default defineObject({
  universalIdentifier: CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'catalogItem',
  namePlural: 'catalogItems',
  labelSingular: 'کالا / خدمت',
  labelPlural: 'کالا و خدمات',
  description:
    'کالا یا خدمت قابل افزودن به پیش‌فاکتور. موجودی و ارزش‌گذاری در سیستم حسابداری است، نه در CRM.',
  icon: 'IconBox',
  labelIdentifierFieldMetadataUniversalIdentifier: CATALOG_ITEM_FIELDS.name,
  fields: [
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام',
      description: 'عنوانی که روی پیش‌فاکتور دیده می‌شود.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.kind,
      type: FieldType.SELECT,
      name: 'kind',
      label: 'نوع کالا / خدمت',
      isUIEditable: true,
      description:
        'کالا یا خدمت. برای اتصال حسابداری مشخص می‌کند آیا ردیف موجودی‌دار است.',
      icon: 'IconCategory',
      isNullable: false,
      defaultValue: `'PRODUCT'`,
      options: [
        {
          id: SELECT_OPTION_IDS.catalogItemKindProduct,
          value: 'PRODUCT',
          label: 'کالا',
          color: 'blue',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.catalogItemKindService,
          value: 'SERVICE',
          label: 'خدمت',
          color: 'green',
          position: 1,
        },
      ],
    },
    {
      // CRM ledger code on the item itself. Matching to a destination still uses
      // accountingItemLink.externalItemId — this field must never become that key.
      universalIdentifier: CATALOG_ITEM_FIELDS.accountingCode,
      type: FieldType.TEXT,
      name: 'accountingCode',
      label: 'کد حسابداری',
      description:
        'کد دفتر کل کالا/خدمت در CRM (اختیاری). با شناسهٔ مقصد در پیوند حسابداری یکی نیست.',
      icon: 'IconHash',
      isNullable: true,
      defaultValue: "''",
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.sku,
      type: FieldType.TEXT,
      name: 'sku',
      label: 'کد کالا',
      description:
        'کد اختیاری. هویت رکورد نیست؛ تطبیق حسابداری فقط از طریق پیوند صریح انجام می‌شود.',
      icon: 'IconHash',
      isNullable: true,
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.unit,
      type: FieldType.TEXT,
      name: 'unit',
      label: 'واحد (قدیمی)',
      isUIEditable: false,
      description:
        'متن نمایشی واحد (سازگاری با ردیف‌های قدیمی). همراه با ارجاع unitRecord نگه‌داری می‌شود.',
      icon: 'IconRuler',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.unitRecord,
      type: FieldType.RELATION,
      name: 'unitRecord',
      label: 'واحد اندازه‌گیری',
      description: 'ارجاع به فهرست رسمی واحدهای فضای کاری.',
      icon: 'IconRulerMeasure',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        QUOTATION_UNIT_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.quotationUnitCatalogItems,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.SET_NULL,
        joinColumnName: 'unitRecordId',
      },
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.secondaryName,
      type: FieldType.TEXT,
      name: 'secondaryName',
      label: 'نام ثانویه',
      description: 'نام جایگزین از مقصد حسابداری، جدا از نام اصلی CRM.',
      icon: 'IconFileText',
      isNullable: true,
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.description,
      type: FieldType.TEXT,
      name: 'description',
      label: 'توضیح',
      description: 'متن پیش‌فرض ردیف هنگام افزودن به پیش‌فاکتور.',
      icon: 'IconFileText',
      isNullable: true,
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.isActive,
      type: FieldType.BOOLEAN,
      name: 'isActive',
      label: 'فعال',
      description:
        'آیتم غیرفعال در پیش‌فاکتورهای قبلی می‌ماند ولی به ردیف جدید اضافه نمی‌شود.',
      icon: 'IconCircleCheck',
      isNullable: false,
      defaultValue: true,
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.basePriceExact,
      type: FieldType.TEXT,
      name: 'basePriceExact',
      label: 'قیمت پایه',
      description: 'قیمت مستقل کالا یا خدمت در ارز قیمت پایه. خالی یعنی تعیین نشده؛ صفر یک قیمت معتبر است.',
      icon: 'IconCurrencyIranianRial',
      isNullable: true,
    },
    {
      universalIdentifier: CATALOG_ITEM_FIELDS.basePriceCurrencyCode,
      type: FieldType.TEXT,
      name: 'basePriceCurrencyCode',
      label: 'ارز قیمت پایه',
      description: 'کد سه‌حرفی ارز فعال فضای کاری؛ مبلغ به همین ارز است و تبدیل خودکار نمی‌شود.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: "'IRR'",
    },
    {
      universalIdentifier: RELATION_FIELDS.catalogItemQuotationLines,
      type: FieldType.RELATION,
      name: 'quotationLines',
      label: 'ردیف‌های پیش‌فاکتور',
      description: 'فقط برای گزارش؛ مبلغ از اینجا خوانده نمی‌شود.',
      icon: 'IconListDetails',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        QUOTATION_LINE_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        QUOTATION_LINE_FIELDS.item,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
    {
      universalIdentifier: RELATION_FIELDS.catalogItemPrices,
      type: FieldType.RELATION,
      name: 'prices',
      label: 'قیمت‌ها',
      description: 'قیمت این آیتم در هر فهرست قیمت.',
      icon: 'IconCurrencyIranianRial',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier: PRICE_FIELDS.item,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
    {
      universalIdentifier: RELATION_FIELDS.catalogItemAccountingLinks,
      type: FieldType.RELATION,
      name: 'accountingLinks',
      label: 'پیوند حسابداری',
      description: 'معادل این آیتم در سیستم‌های حسابداری متصل (جدا از پیش‌فاکتور).',
      icon: 'IconLink',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        ACCOUNTING_ITEM_LINK_FIELDS.item,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
  ],
});
