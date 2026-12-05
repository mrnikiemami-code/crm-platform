import { defineView, ViewType } from 'twenty-sdk/define';

import {
  ACCOUNTING_ITEM_LINK_FIELDS,
  ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  ACCOUNTING_ITEM_LINKS_VIEW_FIELDS,
  ACCOUNTING_ITEM_LINKS_VIEW_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineView({
  universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_UNIVERSAL_IDENTIFIER,
  name: 'همهٔ نگاشت کالاها',
  objectUniversalIdentifier: ACCOUNTING_ITEM_LINK_OBJECT_UNIVERSAL_IDENTIFIER,
  type: ViewType.TABLE,
  icon: 'IconLink',
  position: 0,
  fields: [
    {
      universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_FIELDS.name,
      fieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.name,
      position: 0,
      isVisible: true,
      size: 200,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_FIELDS.item,
      fieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.item,
      position: 1,
      isVisible: true,
      size: 200,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_FIELDS.connection,
      fieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.connection,
      position: 2,
      isVisible: true,
      size: 180,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_FIELDS.externalItemId,
      fieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.externalItemId,
      position: 3,
      isVisible: true,
      size: 160,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_FIELDS.syncStatus,
      fieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.syncStatus,
      position: 4,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: ACCOUNTING_ITEM_LINKS_VIEW_FIELDS.lastSyncedAt,
      fieldMetadataUniversalIdentifier: ACCOUNTING_ITEM_LINK_FIELDS.lastSyncedAt,
      position: 5,
      isVisible: true,
      size: 160,
    },
  ],
});
