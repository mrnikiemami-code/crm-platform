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

  // Older generated catalog form layouts may omit the existing classification.
  // Keep the native field editor and the original actor's field permissions.
  const catalogKindField =
    objectMetadataItem.nameSingular === 'catalogItem'
      ? objectMetadataItem.updatableFields.find(
          (field) =>
            field.name === 'kind' &&
            field.isActive &&
            !field.isSystem &&
            field.isUIEditable !== false &&
            objectMetadataItem.readableFields.some(
              (readableField) => readableField.id === field.id,
            ) &&
            objectPermissions.restrictedFields[field.id]?.canRead !== false &&
            objectPermissions.restrictedFields[field.id]?.canUpdate !== false,
        )
      : undefined;

  if (
    isDefined(catalogKindField) &&
    !recordFormFieldMetadataItems.some(
      (field) => field.id === catalogKindField.id,
    )
  ) {
    const nameIndex = recordFormFieldMetadataItems.findIndex(
      (field) => field.name === 'name',
    );

    recordFormFieldMetadataItems.splice(nameIndex + 1, 0, catalogKindField);
  }

  return { recordFormFieldMetadataItems };
};
