import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { objectMetadataItemsSelector } from '@/object-metadata/states/objectMetadataItemsSelector';
import { getObjectRecordIdentifier } from '@/object-metadata/utils/getObjectRecordIdentifier';
import { type ObjectRecordIdentifier } from '@/object-record/types/ObjectRecordIdentifier';
import { recordStoreFamilyState } from '@/object-record/record-store/states/recordStoreFamilyState';
import { createAtomFamilySelector } from '@/ui/utilities/state/jotai/utils/createAtomFamilySelector';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { uncapitalize } from 'twenty-shared/utils';

type RecordStoreIdentifierFamilyKey = {
  recordId: string;
  allowExternalCompanyIcons?: boolean;
  /** @deprecated Compatibility only; external icon lookup is disabled. */
  allowRequestsToTwentyIcons?: boolean;
};

export const recordStoreIdentifierFamilySelector = createAtomFamilySelector<
  ObjectRecordIdentifier | null,
  RecordStoreIdentifierFamilyKey
>({
  key: 'recordStoreIdentifierFamilySelector',
  get:
    ({
      recordId,
      allowExternalCompanyIcons = false,
    }: RecordStoreIdentifierFamilyKey) =>
    ({ get }) => {
      const recordFromStore = get(recordStoreFamilyState, recordId);
      const objectNameSingular = uncapitalize(
        recordFromStore?.__typename ?? '',
      );

      const objectMetadataItems = get(objectMetadataItemsSelector);
      const locale =
        get(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;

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
    },
});
