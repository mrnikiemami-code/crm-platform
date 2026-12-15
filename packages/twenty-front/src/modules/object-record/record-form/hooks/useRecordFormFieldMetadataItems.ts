import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { computeRecordFormFieldMetadataItems } from '@/object-record/record-form/utils/computeRecordFormFieldMetadataItems';
import { recordFormPageLayoutByObjectMetadataIdFamilySelector } from '@/page-layout/states/selectors/recordFormPageLayoutByObjectMetadataIdFamilySelector';
import { useAtomFamilySelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilySelectorValue';
import { isDefined } from 'twenty-shared/utils';

export const useRecordFormFieldMetadataItems = ({
  objectMetadataItem,
}: {
  objectMetadataItem: EnrichedObjectMetadataItem;
}): { recordFormFieldMetadataItems: FieldMetadataItem[] } => {
  const recordFormPageLayout = useAtomFamilySelectorValue(
    recordFormPageLayoutByObjectMetadataIdFamilySelector,
    { objectMetadataId: objectMetadataItem.id },
  );

  const objectPermissions = useObjectPermissionsForObject(
    objectMetadataItem.id,
  );

  if (!isDefined(recordFormPageLayout)) {
    return { recordFormFieldMetadataItems: [] };
  }

  const recordFormFieldMetadataItems = computeRecordFormFieldMetadataItems({
    recordFormPageLayout,
    fieldMetadataItems: objectMetadataItem.fields,
    restrictedFields: objectPermissions.restrictedFields,
  });

  // Existing workspace form layouts can predate the app metadata fields.
  // Append only active, native fields that this actor can actually read/write.
  const extraFieldNames =
    objectMetadataItem.nameSingular === 'catalogItem'
      ? ['kind', 'basePriceExact', 'basePriceCurrencyCode']
      : objectMetadataItem.nameSingular === 'priceList'
        ? ['code', 'currencyCode', 'isActive']
        : objectMetadataItem.nameSingular === 'price'
          ? ['item', 'priceList', 'unitPriceExact']
          : [];
  if (extraFieldNames.length > 0) {
    for (const fieldName of extraFieldNames) {
      const field = objectMetadataItem.updatableFields.find(
        (candidate) =>
          candidate.name === fieldName &&
          candidate.isActive &&
          !candidate.isSystem &&
          candidate.isUIEditable !== false &&
          objectMetadataItem.readableFields.some((readable) => readable.id === candidate.id) &&
          objectPermissions.restrictedFields[candidate.id]?.canRead !== false &&
          objectPermissions.restrictedFields[candidate.id]?.canUpdate !== false,
      );
      if (!field || recordFormFieldMetadataItems.some((existing) => existing.id === field.id)) continue;
      if (fieldName === 'kind') {
        const nameIndex = recordFormFieldMetadataItems.findIndex((existing) => existing.name === 'name');
        recordFormFieldMetadataItems.splice(nameIndex + 1, 0, field);
      } else {
        recordFormFieldMetadataItems.push(field);
      }
    }
  }

  // Price is identified by its catalog item, list and amount. Per-price dates are
  // legacy evidence; the version workspace owns validity, so the form must not edit them.
  return {
    recordFormFieldMetadataItems: objectMetadataItem.nameSingular === 'price'
      ? recordFormFieldMetadataItems.filter((field) => field.name !== 'name' && field.name !== 'validFrom' && field.name !== 'validTo')
      : objectMetadataItem.nameSingular === 'priceList'
        ? recordFormFieldMetadataItems.filter((field) => ['name', 'code', 'currencyCode', 'isActive'].includes(field.name))
        : recordFormFieldMetadataItems,
  };
};
