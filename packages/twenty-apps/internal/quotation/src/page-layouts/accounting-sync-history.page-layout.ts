import {
  type PageLayoutWidgetManifest,
  definePageLayout,
  PageLayoutTabLayoutMode,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_SYNC_HISTORY_PAGE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// The pinned app SDK (2.35.0) predates heightBehavior; the 2.42 server validates and
// stores it, and the register owns its scroll container instead of the page.
type ViewportWidgetManifest = PageLayoutWidgetManifest & {
  heightBehavior?: 'TAB_VIEWPORT';
};

const ACCOUNTING_SYNC_HISTORY_WIDGET: ViewportWidgetManifest = {
  universalIdentifier:
    ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER,
  title: 'سوابق تبادل اطلاعات حسابداری',
  type: 'FRONT_COMPONENT',
  heightBehavior: 'TAB_VIEWPORT',
  configuration: {
    configurationType: 'FRONT_COMPONENT',
    frontComponentUniversalIdentifier:
      ACCOUNTING_SYNC_HISTORY_PAGE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  },
};

export default definePageLayout({
  universalIdentifier: ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER,
  name: 'سوابق تبادل اطلاعات حسابداری',
  type: 'STANDALONE_PAGE',
  tabs: [
    {
      universalIdentifier:
        ACCOUNTING_SYNC_HISTORY_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER,
      title: 'سوابق تبادل اطلاعات حسابداری',
      position: 0,
      icon: 'IconArrowsExchange',
      layoutMode: PageLayoutTabLayoutMode.VERTICAL_LIST,
      widgets: [ACCOUNTING_SYNC_HISTORY_WIDGET],
    },
  ],
});
