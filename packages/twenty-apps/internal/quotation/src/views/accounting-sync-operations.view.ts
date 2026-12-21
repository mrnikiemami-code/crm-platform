import { defineView, ViewType } from 'twenty-sdk/define';

import {
  ACCOUNTING_SYNC_OPERATION_FIELDS,
  ACCOUNTING_SYNC_OPERATION_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS,
  ACCOUNTING_SYNC_OPERATIONS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// Supervisory grid: object is not UI-creatable/editable, so operators observe only.
export default defineView({
  universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_UNIVERSAL_IDENTIFIER,
  name: 'سوابق تبادل اطلاعات حسابداری',
  objectUniversalIdentifier:
    ACCOUNTING_SYNC_OPERATION_OBJECT_UNIVERSAL_IDENTIFIER,
  type: ViewType.TABLE,
  icon: 'IconArrowsExchange',
  position: 0,
  fields: [
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS.name,
      fieldMetadataUniversalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.name,
      position: 0,
      isVisible: true,
      size: 240,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS.kind,
      fieldMetadataUniversalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.kind,
      position: 1,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS.state,
      fieldMetadataUniversalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.state,
      position: 2,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS.connection,
      fieldMetadataUniversalIdentifier:
        ACCOUNTING_SYNC_OPERATION_FIELDS.connection,
      position: 3,
      isVisible: true,
      size: 180,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS.attempts,
      fieldMetadataUniversalIdentifier: ACCOUNTING_SYNC_OPERATION_FIELDS.attempts,
      position: 4,
      isVisible: true,
      size: 90,
    },
    {
      universalIdentifier: ACCOUNTING_SYNC_OPERATIONS_VIEW_FIELDS.errorCode,
      fieldMetadataUniversalIdentifier:
        ACCOUNTING_SYNC_OPERATION_FIELDS.errorCode,
      position: 5,
      isVisible: true,
      size: 150,
    },
  ],
});
