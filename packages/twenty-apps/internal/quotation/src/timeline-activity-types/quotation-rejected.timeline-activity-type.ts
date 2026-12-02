import { defineTimelineActivityType } from 'twenty-sdk/define';

import { QUOTATION_TIMELINE_REJECTED } from 'src/constants/universal-identifiers';

// No emit: a quotation has two parents (person, company) and emit.through routes
// through a single relation. The server writes these rows explicitly instead.
export default defineTimelineActivityType({
  universalIdentifier: QUOTATION_TIMELINE_REJECTED,
  name: 'quotationRejected',
  label: 'رد پیش‌فاکتور',
  icon: 'IconThumbDown',
});
