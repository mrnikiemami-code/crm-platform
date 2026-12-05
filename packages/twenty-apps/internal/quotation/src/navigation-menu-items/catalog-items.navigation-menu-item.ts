import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  CATALOG_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  CATALOG_ITEMS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  CATALOG_ITEMS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// Expose the existing CRM catalog, not the external accounting import screen.
export default defineNavigationMenuItem({
  universalIdentifier: CATALOG_ITEMS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  type: NavigationMenuItemType.VIEW,
  viewUniversalIdentifier: CATALOG_ITEMS_VIEW_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    CATALOG_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  icon: 'IconBox',
  position: 0,
});
