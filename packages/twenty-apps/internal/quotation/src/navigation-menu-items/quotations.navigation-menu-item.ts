import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';

import {
  QUOTATION_OBJECT_UNIVERSAL_IDENTIFIER,
  QUOTATIONS_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  QUOTATIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// OBJECT under «اسناد حسابداری» — same clean single-label pattern as همایش‌ها.
export default defineNavigationMenuItem({
  universalIdentifier: QUOTATIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  type: NavigationMenuItemType.OBJECT,
  targetObjectUniversalIdentifier: QUOTATION_OBJECT_UNIVERSAL_IDENTIFIER,
  folderUniversalIdentifier:
    QUOTATIONS_FOLDER_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER,
  icon: 'IconFileInvoice',
  position: 0,
});
