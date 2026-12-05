import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_FIELDS,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
} from 'src/constants/universal-identifiers';

// The price of one item in one price list for one period.
//
// ONE AMOUNT COLUMN, AND IT IS TEXT. The exact decimal is the amount; there is no second
// copy in a numeric column. A numeric column would go through Twenty's GraphQL `BigFloat`
// scalar, which parses with `parseFloat`, so a price above 2^53-1 micros (about 9 billion
// rial) comes back as a different number — silently. Sorting still works: the stored form is
// fixed-width (see `formatMicrosSortable`), so text ordering equals numeric ordering.
export default defineObject({
  universalIdentifier: PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'price',
  namePlural: 'prices',
  labelSingular: 'قیمت',
  labelPlural: 'قیمت‌ها',
  description: 'قیمت یک کالا/خدمت در یک فهرست قیمت در یک بازهٔ زمانی.',
  icon: 'IconPercentage',
  labelIdentifierFieldMetadataUniversalIdentifier: PRICE_FIELDS.unitPriceExact,
  fields: [
    {
      universalIdentifier: PRICE_FIELDS.unitPriceExact,
      type: FieldType.TEXT,
      name: 'unitPriceExact',
      label: 'قیمت واحد (دقیق)',
      description:
        'مبلغ دقیق با شش رقم اعشار در ارز فهرست قیمت. تنها نسخهٔ مرجع.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: "'0.000000'",
    },
    {
      universalIdentifier: PRICE_FIELDS.validFrom,
      type: FieldType.DATE,
      name: 'validFrom',
      label: 'معتبر از',
      description: 'اولین روز اعمال این قیمت. خالی یعنی از ابتدا.',
      icon: 'IconCalendarStats',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_FIELDS.validTo,
      type: FieldType.DATE,
      name: 'validTo',
      label: 'معتبر تا',
      description: 'آخرین روز اعمال این قیمت. خالی یعنی تا جایگزینی.',
      icon: 'IconCalendarStats',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_FIELDS.item,
      type: FieldType.RELATION,
      name: 'item',
      label: 'کالا / خدمت',
      description: 'آیتمی که این قیمت متعلق به آن است.',
      icon: 'IconBox',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.catalogItemPrices,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'itemId',
      },
    },
    {
      universalIdentifier: PRICE_FIELDS.priceList,
      type: FieldType.RELATION,
      name: 'priceList',
      label: 'فهرست قیمت',
      description: 'فهرستی که ارز این قیمت را تعیین می‌کند.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.priceListPrices,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'priceListId',
      },
    },
  ],
});
