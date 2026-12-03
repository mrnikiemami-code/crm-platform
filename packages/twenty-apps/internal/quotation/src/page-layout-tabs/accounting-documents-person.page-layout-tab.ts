import {
  definePageLayoutTab,
  PageLayoutTabLayoutMode,
  STANDARD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIERS,
} from 'twenty-sdk/define';

import {
  ACCOUNTING_DOCUMENTS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_DOCUMENTS_PERSON_TAB_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_DOCUMENTS_PERSON_WIDGET_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// Accounting documents sit last on the record page, after the native calendar tab.
export default definePageLayoutTab({
  universalIdentifier: ACCOUNTING_DOCUMENTS_PERSON_TAB_UNIVERSAL_IDENTIFIER,
  pageLayoutUniversalIdentifier:
    STANDARD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIERS.personRecordPage.universalIdentifier,
  title: 'اسناد حسابداری',
  position: 80,
  icon: 'IconFileInvoice',
  layoutMode: PageLayoutTabLayoutMode.VERTICAL_LIST,
  widgets: [
    {
      universalIdentifier: ACCOUNTING_DOCUMENTS_PERSON_WIDGET_UNIVERSAL_IDENTIFIER,
      title: 'اسناد حسابداری',
      type: 'FRONT_COMPONENT',
      configuration: {
        configurationType: 'FRONT_COMPONENT',
        frontComponentUniversalIdentifier:
          ACCOUNTING_DOCUMENTS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
      },
    },
  ],
});
