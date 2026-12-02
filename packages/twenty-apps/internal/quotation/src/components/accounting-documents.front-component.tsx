import { defineFrontComponent } from 'twenty-sdk/define';

import { AccountingDocuments } from 'src/components/accounting-documents';
import { ACCOUNTING_DOCUMENTS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';

export default defineFrontComponent({
  universalIdentifier: ACCOUNTING_DOCUMENTS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  name: 'accounting-documents',
  description: 'لیست اسناد حسابداری مرتبط',
  component: AccountingDocuments,
});
