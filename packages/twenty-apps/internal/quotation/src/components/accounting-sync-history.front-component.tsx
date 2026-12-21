import { defineFrontComponent } from 'twenty-sdk/define';

import { AccountingSyncHistoryPanel } from 'src/components/accounting/accounting-sync-history-panel';
import { ACCOUNTING_SYNC_HISTORY_PAGE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';

export default defineFrontComponent({
  universalIdentifier:
    ACCOUNTING_SYNC_HISTORY_PAGE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  name: 'accounting-sync-history-page',
  description:
    'سوابق تبادل اطلاعات با نرم‌افزار حسابداری: فقط خواندنی، با جست‌وجو، فیلتر و جزئیات هر عملیات',
  component: AccountingSyncHistoryPanel,
});
