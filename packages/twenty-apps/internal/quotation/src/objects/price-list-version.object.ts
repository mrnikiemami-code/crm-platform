import {
  defineObject,
  FieldType,
  OnDeleteAction,
  RelationType,
} from 'twenty-sdk/define';

import {
  PRICE_FIELDS,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_VERSION_FIELDS,
  PRICE_LIST_VERSION_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  RELATION_FIELDS,
  SELECT_OPTION_IDS,
} from 'src/constants/universal-identifiers';

// Validity belongs to the version, not to each price. The record is created by the
// pricing workspace; the generic form must not publish or retarget a list.
export default defineObject({
  universalIdentifier: PRICE_LIST_VERSION_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'priceListVersion',
  namePlural: 'priceListVersions',
  labelSingular: 'نسخه فهرست قیمت',
  labelPlural: 'نسخه‌های فهرست قیمت',
  description:
    'بازهٔ اعتبار یک فهرست قیمت. هویت فهرست و پیوند مشتریان با انتشار نسخه عوض نمی‌شود.',
  icon: 'IconVersions',
  isUICreatable: false,
  isUIEditable: false,
  labelIdentifierFieldMetadataUniversalIdentifier: PRICE_LIST_VERSION_FIELDS.name,
  fields: [
    {
      universalIdentifier: PRICE_LIST_VERSION_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام نسخه',
      description: 'مثلاً نسخه ۱. فضای قیمت‌گذاری آن را می‌سازد.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: PRICE_LIST_VERSION_FIELDS.versionNumber,
      type: FieldType.NUMBER,
      name: 'versionNumber',
      label: 'شماره نسخه',
      description: 'از یک برای هر فهرست؛ فقط زیاد می‌شود.',
      icon: 'IconHash',
      isNullable: false,
      defaultValue: 1,
    },
    {
      universalIdentifier: PRICE_LIST_VERSION_FIELDS.state,
      type: FieldType.SELECT,
      name: 'state',
      label: 'وضعیت',
      description: 'پیش‌نویس قابل ویرایش است. نسخهٔ منتشرشده قفل است.',
      icon: 'IconProgress',
      isNullable: false,
      defaultValue: `'DRAFT'`,
      options: [
        {
          id: SELECT_OPTION_IDS.priceListVersionStateDraft,
          value: 'DRAFT',
          label: 'پیش‌نویس',
          color: 'gray',
          position: 0,
        },
        {
          id: SELECT_OPTION_IDS.priceListVersionStatePublished,
          value: 'PUBLISHED',
          label: 'منتشر شده',
          color: 'green',
          position: 1,
        },
      ],
    },
    {
      universalIdentifier: PRICE_LIST_VERSION_FIELDS.effectiveFrom,
      type: FieldType.DATE,
      name: 'effectiveFrom',
      label: 'معتبر از',
      description: 'اولین روز اعمال این نسخه. هنگام انتشار تعیین می‌شود.',
      icon: 'IconCalendarStats',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_LIST_VERSION_FIELDS.effectiveTo,
      type: FieldType.DATE,
      name: 'effectiveTo',
      label: 'معتبر تا',
      description: 'آخرین روز اعمال این نسخه. خالی یعنی بدون پایان.',
      icon: 'IconCalendarStats',
      isNullable: true,
    },
    {
      universalIdentifier: PRICE_LIST_VERSION_FIELDS.priceList,
      type: FieldType.RELATION,
      name: 'priceList',
      label: 'فهرست قیمت',
      description: 'فهرست پایدار. انتشار نسخه این شناسه را عوض نمی‌کند.',
      icon: 'IconCurrencyIranianRial',
      isNullable: false,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        RELATION_FIELDS.priceListVersions,
      universalSettings: {
        relationType: RelationType.MANY_TO_ONE,
        onDelete: OnDeleteAction.CASCADE,
        joinColumnName: 'priceListId',
      },
    },
    {
      universalIdentifier: RELATION_FIELDS.priceListVersionPrices,
      type: FieldType.RELATION,
      name: 'prices',
      label: 'قیمت‌ها',
      description: 'قیمت‌های این نسخه. هر کالا یک قیمت دارد.',
      icon: 'IconCurrencyIranianRial',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier:
        PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
      relationTargetFieldMetadataUniversalIdentifier:
        PRICE_FIELDS.priceListVersion,
      universalSettings: {
        relationType: RelationType.ONE_TO_MANY,
      },
    },
  ],
});
