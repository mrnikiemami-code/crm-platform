import { defineView, ViewType } from 'twenty-sdk/define';

import {
  ACCOUNTING_CONNECTION_FIELDS,
  ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_CONNECTIONS_VIEW_FIELDS,
  ACCOUNTING_CONNECTIONS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineView({
  universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_UNIVERSAL_IDENTIFIER,
  name: 'همهٔ اتصال‌های حسابداری',
  objectUniversalIdentifier: ACCOUNTING_CONNECTION_OBJECT_UNIVERSAL_IDENTIFIER,
  type: ViewType.TABLE,
  icon: 'IconPlugConnected',
  position: 0,
  fields: [
    {
      universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_FIELDS.name,
      fieldMetadataUniversalIdentifier: ACCOUNTING_CONNECTION_FIELDS.name,
      position: 0,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_FIELDS.adapterId,
      fieldMetadataUniversalIdentifier: ACCOUNTING_CONNECTION_FIELDS.adapterId,
      position: 1,
      isVisible: true,
      size: 140,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_FIELDS.isActive,
      fieldMetadataUniversalIdentifier: ACCOUNTING_CONNECTION_FIELDS.isActive,
      position: 2,
      isVisible: true,
      size: 90,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_FIELDS.isDefault,
      fieldMetadataUniversalIdentifier: ACCOUNTING_CONNECTION_FIELDS.isDefault,
      position: 3,
      isVisible: true,
      size: 110,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_FIELDS.healthState,
      fieldMetadataUniversalIdentifier: ACCOUNTING_CONNECTION_FIELDS.healthState,
      position: 4,
      isVisible: true,
      size: 120,
    },
    {
      universalIdentifier: ACCOUNTING_CONNECTIONS_VIEW_FIELDS.lastHealthCheckAt,
      fieldMetadataUniversalIdentifier:
        ACCOUNTING_CONNECTION_FIELDS.lastHealthCheckAt,
      position: 5,
      isVisible: true,
      size: 170,
    },
  ],
});
