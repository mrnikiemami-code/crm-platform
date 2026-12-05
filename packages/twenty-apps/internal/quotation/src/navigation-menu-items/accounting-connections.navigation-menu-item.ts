import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_CONNECTIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_CONNECTIONS_VIEW_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineNavigationMenuItem({
  universalIdentifier:
    ACCOUNTING_CONNECTIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  type: NavigationMenuItemType.VIEW,
  viewUniversalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    ACCOUNTING_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  icon: 'IconPlugConnected',
  position: 2,
});
