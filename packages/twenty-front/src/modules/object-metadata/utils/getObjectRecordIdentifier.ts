import { formatExactPriceForDisplay } from '@/localization/utils/formatExactPriceForDisplay';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getImageIdentifierFieldMetadataItem } from '@/object-metadata/utils/getImageIdentifierFieldMetadataItem';
import { getLabelIdentifierFieldMetadataItem } from '@/object-metadata/utils/getLabelIdentifierFieldMetadataItem';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { type ObjectRecordIdentifier } from '@/object-record/types/ObjectRecordIdentifier';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { getAvatarShape } from './getAvatarShape';
import { getAvatarUrl } from './getAvatarUrl';
import { getLabelIdentifierFieldValue } from './getLabelIdentifierFieldValue';
import { getLinkToShowPage } from './getLinkToShowPage';

export const getObjectRecordIdentifier = ({
  objectMetadataItem,
  record,
  allowRequestsToTwentyIcons,
  locale = SOURCE_LOCALE,
}: {
  objectMetadataItem: Pick<
    EnrichedObjectMetadataItem,
    | 'fields'
    | 'labelIdentifierFieldMetadataId'
    | 'nameSingular'
    | 'imageIdentifierFieldMetadataId'
  >;
  record: ObjectRecord;
  allowRequestsToTwentyIcons: boolean;
  locale?: string;
}): ObjectRecordIdentifier => {
  const labelIdentifierFieldMetadataItem =
    getLabelIdentifierFieldMetadataItem(objectMetadataItem);

  const rawLabelIdentifierFieldValue = getLabelIdentifierFieldValue(
    record,
    labelIdentifierFieldMetadataItem,
  );

  // Display-only: timeline/identifier consumers must not show six exact digits.
  const labelIdentifierFieldValue =
    objectMetadataItem.nameSingular === 'price' &&
    labelIdentifierFieldMetadataItem?.name === 'unitPriceExact' &&
    typeof record.unitPriceExact === 'string'
      ? formatExactPriceForDisplay(
          record.unitPriceExact,
          record.priceList?.currencyCode,
          locale,
        )
      : rawLabelIdentifierFieldValue;

  const imageIdentifierFieldMetadata =
    getImageIdentifierFieldMetadataItem(objectMetadataItem);

  const avatarShape = getAvatarShape(objectMetadataItem);

  const avatarUrl = getAvatarUrl(
    objectMetadataItem.nameSingular,
    record,
    imageIdentifierFieldMetadata,
    allowRequestsToTwentyIcons,
  );

  const linkToShowPage = getLinkToShowPage(
    objectMetadataItem.nameSingular,
    record,
  );

  return {
    id: record.id,
    name: `${labelIdentifierFieldValue}`,
    avatarUrl,
    avatarShape,
    linkToShowPage,
  };
};
