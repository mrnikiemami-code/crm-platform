import { definePageLayout, PageLayoutTabLayoutMode } from 'twenty-sdk/define';

import {
  PRICE_LIST_MEMBERS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_RECORD_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_RECORD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_RECORD_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// Opening a price list lands in the pricing workspace. Prices are not typed
// one record at a time from the generic form.
export default definePageLayout({
  universalIdentifier: PRICE_LIST_RECORD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER,
  name: 'صفحه فهرست قیمت',
  type: 'RECORD_PAGE',
  objectUniversalIdentifier: PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  tabs: [
    {
      universalIdentifier: PRICE_LIST_RECORD_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER,
      title: 'قیمت‌ها',
      position: 0,
      icon: 'IconCurrencyIranianRial',
      layoutMode: PageLayoutTabLayoutMode.VERTICAL_LIST,
      widgets: [
        {
          universalIdentifier: PRICE_LIST_RECORD_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER,
          title: 'کالاها و قیمت‌ها',
          type: 'FRONT_COMPONENT',
          configuration: {
            configurationType: 'FRONT_COMPONENT',
            frontComponentUniversalIdentifier:
              PRICE_LIST_MEMBERS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
          },
        },
      ],
    },
  ],
});
