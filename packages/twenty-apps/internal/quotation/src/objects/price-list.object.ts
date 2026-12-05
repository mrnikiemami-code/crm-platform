import {
  defineObject,
  FieldType,
  RelationType,
} from 'twenty-sdk/define';

import {
  PRICE_FIELDS,
  PRICE_LIST_FIELDS,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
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
      label: 'کد ارز',
      description:
        'کد ISO 4217 همهٔ قیمت‌های این فهرست، مثلاً IRR. متن است چون مجموعهٔ ارزهای فضای کاری کوچک و پایدار است.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: PRICE_LIST_FIELDS.isDefault,
      type: FieldType.BOOLEAN,
      name: 'isDefault',
      label: 'فهرست پیش‌فرض',
      description: 'فهرستی که ردیف جدید پیش‌فاکتور از آن شروع می‌شود.',
      icon: 'IconCircleCheck',
      isNullable: false,
      defaultValue: false,
    },
    {
      universalIdentifier: RELATION_FIELDS.priceListPrices,
      type: FieldType.RELATION,
      name: 'prices',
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
  ],
});
