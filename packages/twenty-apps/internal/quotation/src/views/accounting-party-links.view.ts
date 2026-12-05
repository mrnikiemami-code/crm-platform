import { defineView, ViewType } from 'twenty-sdk/define';

import {
  ACCOUNTING_PARTY_LINK_FIELDS,
  ACCOUNTING_PARTY_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_PARTY_LINKS_VIEW_FIELDS,
  ACCOUNTING_PARTY_LINKS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineView({
  universalIdentifier: ACCOUNTING_PARTY_LINKS_VIEW_UNIVERSAL_IDENTIFIER,
  name: 'همهٔ نگاشت اشخاص',
  objectUniversalIdentifier: ACCOUNTING_PARTY_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  type: ViewType.TABLE,
  icon: 'IconUsers',
  position: 0,
  fields: [
    {
      universalIdentifier: ACCOUNTING_PARTY_LINKS_VIEW_FIELDS.name,
      fieldMetadataUniversalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.name,
      position: 0,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINKS_VIEW_FIELDS.connection,
      fieldMetadataUniversalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.connection,
      position: 1,
      isVisible: true,
      size: 180,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINKS_VIEW_FIELDS.externalPartyId,
      fieldMetadataUniversalIdentifier:
        ACCOUNTING_PARTY_LINK_FIELDS.externalPartyId,
      position: 2,
      isVisible: true,
      size: 160,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINKS_VIEW_FIELDS.syncStatus,
      fieldMetadataUniversalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.syncStatus,
      position: 3,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: ACCOUNTING_PARTY_LINKS_VIEW_FIELDS.lastSyncedAt,
      fieldMetadataUniversalIdentifier: ACCOUNTING_PARTY_LINK_FIELDS.lastSyncedAt,
      position: 4,
      isVisible: true,
      size: 160,
    },
  ],
});
