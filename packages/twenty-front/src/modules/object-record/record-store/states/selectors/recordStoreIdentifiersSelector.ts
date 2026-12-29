import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { objectMetadataItemsSelector } from '@/object-metadata/states/objectMetadataItemsSelector';
import { getObjectRecordIdentifier } from '@/object-metadata/utils/getObjectRecordIdentifier';
import { recordStoreFamilyState } from '@/object-record/record-store/states/recordStoreFamilyState';
import { type ObjectRecordIdentifier } from '@/object-record/types/ObjectRecordIdentifier';
import { createAtomFamilySelector } from '@/ui/utilities/state/jotai/utils/createAtomFamilySelector';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { isDefined, uncapitalize } from 'twenty-shared/utils';

export const recordStoreIdentifiersFamilySelector = createAtomFamilySelector<
  ObjectRecordIdentifier[],
  {
    recordIds: string[];
    allowExternalCompanyIcons?: boolean;
    /** @deprecated Compatibility only; external icon lookup is disabled. */
    allowRequestsToTwentyIcons?: boolean;
  }
>({
  key: 'recordStoreIdentifiersFamilySelector',
  get:
    ({ recordIds, allowExternalCompanyIcons = false }) =>
    ({ get }) => {
      const objectMetadataItems = get(objectMetadataItemsSelector);
      const locale =
        get(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;

      return recordIds
        .map((recordId) => {
          const recordFromStore = get(recordStoreFamilyState, recordId);
          const objectNameSingular = uncapitalize(
            recordFromStore?.__typename ?? '',
          );

          const objectMetadataItem = objectMetadataItems.find(
            (item) => item.nameSingular === objectNameSingular,
          );

          if (!objectMetadataItem || !recordFromStore) {
            return null;
          }

          return getObjectRecordIdentifier({
            objectMetadataItem: objectMetadataItem,
            record: recordFromStore,
            allowExternalCompanyIcons,
            locale,
          });
        })
        .filter(isDefined);
    },
});
