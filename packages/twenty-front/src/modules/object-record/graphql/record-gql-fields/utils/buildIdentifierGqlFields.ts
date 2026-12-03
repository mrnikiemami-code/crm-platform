import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getImageIdentifierFieldMetadataItem } from '@/object-metadata/utils/getImageIdentifierFieldMetadataItem';
import { getLabelIdentifierFieldMetadataItem } from '@/object-metadata/utils/getLabelIdentifierFieldMetadataItem';
import { type RecordGqlFields } from '@/object-record/graphql/record-gql-fields/types/RecordGqlFields';
import { isDefined } from 'twenty-shared/utils';

export const buildIdentifierGqlFields = (
  objectMetadata: Pick<
    EnrichedObjectMetadataItem,
    | 'fields'
    | 'labelIdentifierFieldMetadataId'
    | 'imageIdentifierFieldMetadataId'
    | 'nameSingular'
  >,
): RecordGqlFields => {
  const labelIdentifierField =
    getLabelIdentifierFieldMetadataItem(objectMetadata);
  const imageIdentifierField =
    getImageIdentifierFieldMetadataItem(objectMetadata);

  // Price labels need the currency of their own list, not the workspace default.
  // This is a bounded to-one projection in the existing query, never a per-chip fetch.
  const priceListRelation = objectMetadata.fields.find(
    (field) => field.name === 'priceList' &&
      field.isActive &&
      field.relation?.targetObjectMetadata.nameSingular === 'priceList',
  );
  const hasCurrencyCode = objectMetadata.fields.some(
    (field) => field.name === 'currencyCode' && field.isActive,
  );

  return {
    id: true,
    ...(objectMetadata.nameSingular === 'price' && priceListRelation && {
      priceList: { id: true, currencyCode: true },
    }),
    ...(objectMetadata.nameSingular === 'priceList' && hasCurrencyCode && {
      currencyCode: true,
    }),
    ...(isDefined(labelIdentifierField) && {
      [labelIdentifierField.name]: true,
    }),
    ...(isDefined(imageIdentifierField) && {
      [imageIdentifierField.name]: true,
    }),
  };
};
