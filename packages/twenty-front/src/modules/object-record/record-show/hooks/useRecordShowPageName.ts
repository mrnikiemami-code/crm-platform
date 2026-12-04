import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { formatExactPriceForDisplay } from '@/localization/utils/formatExactPriceForDisplay';
import { useLabelIdentifierFieldMetadataItem } from '@/object-metadata/hooks/useLabelIdentifierFieldMetadataItem';
import { useObjectMetadataItem } from '@/object-metadata/hooks/useObjectMetadataItem';
import { getLabelIdentifierFieldValue } from '@/object-metadata/utils/getLabelIdentifierFieldValue';
import { recordStoreFamilyState } from '@/object-record/record-store/states/recordStoreFamilyState';
import { useAtomFamilyStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { isDefined } from 'twenty-shared/utils';

// The record panel's own header and the side panel top bar must agree on what
// this record is called; both read it from here rather than the URL.
export const useRecordShowPageName = ({
  objectNameSingular,
  objectRecordId,
}: {
  objectNameSingular: string;
  objectRecordId: string;
}) => {
  const { labelIdentifierFieldMetadataItem } =
    useLabelIdentifierFieldMetadataItem({ objectNameSingular });

  const { objectMetadataItem } = useObjectMetadataItem({ objectNameSingular });
  const locale =
    useAtomStateValue(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;

  const recordStore = useAtomFamilyStateValue(
    recordStoreFamilyState,
    objectRecordId,
  );

  if (!isDefined(recordStore)) {
    return objectMetadataItem.labelSingular;
  }

  const rawRecordName = getLabelIdentifierFieldValue(
    recordStore,
    labelIdentifierFieldMetadataItem,
  ).trim();

  const recordName =
    objectNameSingular === 'price' &&
    labelIdentifierFieldMetadataItem?.name === 'unitPriceExact' &&
    rawRecordName !== ''
      ? formatExactPriceForDisplay(
          rawRecordName,
          recordStore.priceList?.currencyCode,
          locale,
        )
      : rawRecordName;

  return recordName === '' ? objectMetadataItem.labelSingular : recordName;
};
