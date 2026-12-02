import { defineTimelineActivityType } from 'twenty-sdk/define';

import { QUOTATION_TIMELINE_VIEWED } from 'src/constants/universal-identifiers';

// No emit: a quotation has two parents (person, company) and emit.through routes
// through a single relation. The server writes these rows explicitly instead.
export default defineTimelineActivityType({
  universalIdentifier: QUOTATION_TIMELINE_VIEWED,
  name: 'quotationViewed',
  label: 'مشاهده پیش‌فاکتور توسط مشتری',
  icon: 'IconEye',
});
