import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  CATALOG_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
  CATALOG_ITEMS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// OBJECT (not VIEW) so the sidebar matches همایش‌ها: one label, no « · plural»
// suffix — including on the Docker-served Host that cannot pick up front HMR.
export default defineNavigationMenuItem({
  universalIdentifier: CATALOG_ITEMS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  type: NavigationMenuItemType.OBJECT,
  targetObjectUniversalIdentifier: CATALOG_ITEM_OBJECT_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    CATALOG_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  icon: 'IconBox',
  position: 0,
});
