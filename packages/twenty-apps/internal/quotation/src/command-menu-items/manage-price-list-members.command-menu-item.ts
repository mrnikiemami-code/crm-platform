import { defineCommandMenuItem, numberOfSelectedRecords, objectMetadataItem, objectPermissions } from 'twenty-sdk/define';
import { PRICE_LIST_MEMBERS_COMMAND_UNIVERSAL_IDENTIFIER, PRICE_LIST_MEMBERS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';

export default defineCommandMenuItem({
  universalIdentifier: PRICE_LIST_MEMBERS_COMMAND_UNIVERSAL_IDENTIFIER,
  label: 'مدیریت کالاها و قیمت‌ها',
  shortLabel: 'مدیریت قیمت‌ها',
  isPinned: true,
  availabilityType: 'RECORD_SELECTION',
  conditionalAvailabilityExpression:
    objectMetadataItem.nameSingular === 'priceList' &&
    numberOfSelectedRecords === 1 &&
    objectPermissions.canReadObjectRecords,
  frontComponentUniversalIdentifier: PRICE_LIST_MEMBERS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
});
