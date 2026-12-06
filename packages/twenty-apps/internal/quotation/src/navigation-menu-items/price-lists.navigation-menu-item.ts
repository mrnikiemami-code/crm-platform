import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  CATALOG_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  PRICE_LISTS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineNavigationMenuItem({
  universalIdentifier: PRICE_LISTS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  type: NavigationMenuItemType.OBJECT,
  targetObjectUniversalIdentifier: PRICE_LIST_OBJECT_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    CATALOG_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  icon: 'IconCurrencyIranianRial',
  position: 1,
});
