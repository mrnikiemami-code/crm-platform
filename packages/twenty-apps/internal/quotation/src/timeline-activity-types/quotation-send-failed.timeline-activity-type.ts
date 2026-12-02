import { defineTimelineActivityType } from 'twenty-sdk/define';

import { QUOTATION_TIMELINE_SEND_FAILED } from 'src/constants/universal-identifiers';

// No emit: a quotation has two parents (person, company) and emit.through routes
// through a single relation. The server writes these rows explicitly instead.
export default defineTimelineActivityType({
  universalIdentifier: QUOTATION_TIMELINE_SEND_FAILED,
  name: 'quotationSendFailed',
  label: 'ارسال ناموفق پیش‌فاکتور',
  icon: 'IconAlertTriangle',
});
