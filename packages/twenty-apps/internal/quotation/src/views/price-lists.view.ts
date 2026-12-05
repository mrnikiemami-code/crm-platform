import { defineView, ViewType } from 'twenty-sdk/define';

import {
  PRICE_LIST_FIELDS,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_LISTS_VIEW_FIELDS,
  PRICE_LISTS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineView({
  universalIdentifier: PRICE_LISTS_VIEW_UNIVERSAL_IDENTIFIER,
  name: 'همهٔ فهرست‌های قیمت',
  objectUniversalIdentifier: PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  type: ViewType.TABLE,
  icon: 'IconCurrencyIranianRial',
  position: 0,
  fields: [
    {
      universalIdentifier: PRICE_LISTS_VIEW_FIELDS.name,
      fieldMetadataUniversalIdentifier: PRICE_LIST_FIELDS.name,
      position: 0,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: PRICE_LISTS_VIEW_FIELDS.currencyCode,
      fieldMetadataUniversalIdentifier: PRICE_LIST_FIELDS.currencyCode,
      position: 1,
      isVisible: true,
      size: 120,
    },
    {
      universalIdentifier: PRICE_LISTS_VIEW_FIELDS.isDefault,
      fieldMetadataUniversalIdentifier: PRICE_LIST_FIELDS.isDefault,
      position: 2,
      isVisible: true,
      size: 110,
    },
  ],
});
