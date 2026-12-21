import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_HISTORY_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// The raw ledger object page showed technical titles; the sidebar opens the read-only
// register that names the item, customer or document behind each exchange instead.
export default defineNavigationMenuItem({
  universalIdentifier:
    ACCOUNTING_SYNC_HISTORY_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  name: 'سوابق تبادل اطلاعات حسابداری',
  icon: 'IconArrowsExchange',
  position: 5,
  type: NavigationMenuItemType.PAGE_LAYOUT,
  pageLayoutUniversalIdentifier:
    ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    ACCOUNTING_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
});
