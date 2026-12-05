import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_OPERATIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_OPERATIONS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineNavigationMenuItem({
  universalIdentifier:
    ACCOUNTING_SYNC_OPERATIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  type: NavigationMenuItemType.VIEW,
  viewUniversalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    ACCOUNTING_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  icon: 'IconArrowsExchange',
  position: 5,
});
