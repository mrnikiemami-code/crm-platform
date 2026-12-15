import {
  defineObject,
  FieldType,
  RelationType,
} from 'twenty-sdk/define';

import {
  PRICE_FIELDS,
  PRICE_LIST_FIELDS,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_VERSION_FIELDS,
  PRICE_LIST_VERSION_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
} from 'src/constants/universal-identifiers';

// A named price list in ONE currency. Keeping the currency on the list rather than on
// each price is what prevents an implicit conversion: a price is meaningful only
// inside its list's currency, and there is no exchange rate anywhere in this app.
export default defineObject({
  universalIdentifier: PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'priceList',
  namePlural: 'priceLists',
  labelSingular: 'فهرست قیمت',
  labelPlural: 'فهرست‌های قیمت',
  description:
    'مجموعهٔ نام‌دار قیمت‌ها در یک ارز. هیچ تبدیل ارزی در این ماژول انجام نمی‌شود.',
  icon: 'IconCurrencyIranianRial',
  labelIdentifierFieldMetadataUniversalIdentifier: PRICE_LIST_FIELDS.name,
  fields: [
    // Existing lists keep NULL until an operator assigns an explicit code.
    // No automatic mapping to accounting price levels.
    {
      universalIdentifier: PRICE_LIST_FIELDS.code,
      type: FieldType.TEXT,
      name: 'code',
      label: 'کد فهرست',
      description: 'کد یکتای فضای کاری؛ برای فهرست قدیمی به صورت صریح تعیین شود.',
      icon: 'IconHash',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.isActive,
      type: FieldType.BOOLEAN,
      name: 'isActive',
      label: 'فعال',
      description: 'غیرفعال کردن فهرست، قیمت‌ها و سوابق قبلی را حذف نمی‌کند.',
      icon: 'IconCircleCheck',
      isNullable: false,
      defaultValue: true,
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.validFrom,
      type: FieldType.DATE,
      name: 'validFrom',
      isUIEditable: false,
      description: 'سابقه قدیمی؛ اعتبار فقط در نسخه فهرست قیمت تعیین می‌شود.',
      label: 'معتبر از',
      icon: 'IconCalendarStats',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.validTo,
      type: FieldType.DATE,
      name: 'validTo',
      isUIEditable: false,
      description: 'سابقه قدیمی؛ اعتبار فقط در نسخه فهرست قیمت تعیین می‌شود.',
      label: 'معتبر تا',
      icon: 'IconCalendarStats',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام',
      description: 'مثلاً نرخ فروش ۱۴۰۳.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.currencyCode,
      type: FieldType.TEXT,
      name: 'currencyCode',
      label: 'ارز',
      description:
        'ارز فعال فضای کاری برای همهٔ قیمت‌های این فهرست؛ کد پایدار آن در رکورد نگه‌داری می‌شود.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.isDefault,
      type: FieldType.BOOLEAN,
      name: 'isDefault',
      label: 'فهرست پیش‌فرض',
      description: 'نشانگر قدیمی پیش‌فرض؛ در این مرحله فقط خواندنی است. سیاست انتخاب پیش‌فاکتور در مرحله بعد تغییر می‌کند.',
      icon: 'IconCircleCheck',
      isUIEditable: false,
      isNullable: false,
      defaultValue: false,
    },
    {
      universalIdentifier: RELATION_FIELDS.priceListPrices,
      type: FieldType.RELATION,
      name: 'prices',
      isUIEditable: false,
      label: 'قیمت‌ها',
      description: 'همهٔ قیمت‌های این فهرست.',
      icon: 'IconCurrencyIranianRial',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier: PRICE_FIELDS.priceList,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
    {
      universalIdentifier: RELATION_FIELDS.priceListVersions,
      type: FieldType.RELATION,
      name: 'versions',
      isUIEditable: false,
      label: 'نسخه‌ها',
      description: 'نسخه‌های مؤثر این فهرست. شناسهٔ فهرست با نسخه عوض نمی‌شود.',
      icon: 'IconVersions',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_LIST_VERSION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        PRICE_LIST_VERSION_FIELDS.priceList,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
  ],
});
