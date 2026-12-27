import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { isHiddenSystemField } from '@/object-metadata/utils/isHiddenSystemField';
import { useFilterableFieldMetadataItems } from '@/object-record/record-filter/hooks/useFilterableFieldMetadataItems';
import { useMemo } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';

export const useRecordAccessFilterableFields = ({
  id,
  readableFields,
}: EnrichedObjectMetadataItem) => {
  const { filterableFieldMetadataItems } = useFilterableFieldMetadataItems(id);

  return useMemo(() => {
    // The generic filter menu does not expose NUMERIC; Record Access has its own exact input.
    if (
      filterableFieldMetadataItems.some(
        ({ type }) => type === FieldMetadataType.NUMERIC,
      )
    ) {
      return filterableFieldMetadataItems;
    }

    const numericFields = readableFields.filter(
      (field) =>
        field.type === FieldMetadataType.NUMERIC &&
        field.isActive &&
        (!isHiddenSystemField(field) || field.name === 'id'),
    );

    return numericFields.length > 0
      ? [...filterableFieldMetadataItems, ...numericFields]
      : filterableFieldMetadataItems;
  }, [filterableFieldMetadataItems, readableFields]);
};
