import { defineView, ViewType } from 'twenty-sdk/define';

import {
  PRICE_FIELDS,
  PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICES_VIEW_FIELDS,
  PRICES_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineView({
  universalIdentifier: PRICES_VIEW_UNIVERSAL_IDENTIFIER,
  name: 'همهٔ قیمت‌ها',
  objectUniversalIdentifier: PRICE_OBJECT_UNIVERSAL_IDENTIFIER,
  type: ViewType.TABLE,
  icon: 'IconTag',
  position: 0,
  fields: [
    {
      universalIdentifier: PRICES_VIEW_FIELDS.unitPriceExact,
      fieldMetadataUniversalIdentifier: PRICE_FIELDS.unitPriceExact,
      position: 0,
      isVisible: true,
      size: 160,
    },
    {
      universalIdentifier: PRICES_VIEW_FIELDS.item,
      fieldMetadataUniversalIdentifier: PRICE_FIELDS.item,
      position: 1,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: PRICES_VIEW_FIELDS.priceList,
      fieldMetadataUniversalIdentifier: PRICE_FIELDS.priceList,
      position: 2,
      isVisible: true,
      size: 180,
    },
    {
      universalIdentifier: PRICES_VIEW_FIELDS.validFrom,
      fieldMetadataUniversalIdentifier: PRICE_FIELDS.validFrom,
      position: 3,
      isVisible: true,
      size: 130,
    },
    {
      universalIdentifier: PRICES_VIEW_FIELDS.validTo,
      fieldMetadataUniversalIdentifier: PRICE_FIELDS.validTo,
      position: 4,
      isVisible: true,
      size: 130,
    },
  ],
});
