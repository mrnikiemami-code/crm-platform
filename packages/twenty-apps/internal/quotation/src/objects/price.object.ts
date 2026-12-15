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
  PRICE_LIST_VERSION_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
} from 'src/constants/universal-identifiers';

// The price of one item on one price-list version.
// validFrom/validTo stay as legacy evidence. New writes take their dates from the version.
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
  description: 'قیمت یک کالا یا خدمت در یک نسخهٔ فهرست قیمت.',
  icon: 'IconPercentage',
  isUICreatable: false,
  isUIEditable: false,
  labelIdentifierFieldMetadataUniversalIdentifier: PRICE_FIELDS.unitPriceExact,
  fields: [
    {
      universalIdentifier: PRICE_FIELDS.unitPriceExact,
      type: FieldType.TEXT,
      name: 'unitPriceExact',
      label: 'قیمت واحد',
      description:
        'مبلغ دقیق با شش رقم اعشار در ارز فهرست قیمت. تنها نسخهٔ مرجع.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      defaultValue: "'0.000000'",
    },
    {
      // Legacy evidence only. The version interval is authoritative for new writes.
      universalIdentifier: PRICE_FIELDS.validFrom,
      type: FieldType.DATE,
      name: 'validFrom',
      label: 'معتبر از',
      description: 'سابقهٔ قدیمی. اعتبار قیمت‌های جدید روی نسخهٔ فهرست است.',
      icon: 'IconCalendarStats',
      isNullable: true,
      isUIEditable: false,
    },
    {
      universalIdentifier: PRICE_FIELDS.validTo,
      type: FieldType.DATE,
      name: 'validTo',
      label: 'معتبر تا',
      description: 'سابقهٔ قدیمی. اعتبار قیمت‌های جدید روی نسخهٔ فهرست است.',
      icon: 'IconCalendarStats',
      isNullable: true,
      isUIEditable: false,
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
    {
      universalIdentifier: PRICE_FIELDS.priceListVersion,
      type: FieldType.RELATION,
      name: 'priceListVersion',
      label: 'نسخه فهرست قیمت',
      description: 'نسخه‌ای که این مبلغ به آن تعلق دارد. خالی فقط برای ردیف‌های قبل از انتقال است.',
      icon: 'IconVersions',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_LIST_VERSION_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.priceListVersionPrices,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.SET_NULL,
        joinColumnName: 'priceListVersionId',
      },
    },
  ],
});
