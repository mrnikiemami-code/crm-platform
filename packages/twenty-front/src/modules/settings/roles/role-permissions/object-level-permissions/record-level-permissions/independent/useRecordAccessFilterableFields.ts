import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { isHiddenSystemField } from '@/object-metadata/utils/isHiddenSystemField';
import { useFilterableFieldMetadataItems } from '@/object-record/record-filter/hooks/useFilterableFieldMetadataItems';
import { useMemo } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';
import { isRecordOwnershipRoleField } from 'twenty-shared/utils';

export const useRecordAccessFilterableFields = ({
  id,
  readableFields,
}: EnrichedObjectMetadataItem) => {
  const { filterableFieldMetadataItems } = useFilterableFieldMetadataItems(id);

  return useMemo(() => {
    const fieldIds = new Set(
      filterableFieldMetadataItems.map((field) => field.id),
    );
    const additionalFields = readableFields.filter(
      (field) =>
        field.isActive &&
        !fieldIds.has(field.id) &&
        (isRecordOwnershipRoleField(field) ||
          (field.type === FieldMetadataType.NUMERIC &&
            (!isHiddenSystemField(field) || field.name === 'id'))),
    );

    return [...filterableFieldMetadataItems, ...additionalFields];
  }, [filterableFieldMetadataItems, readableFields]);
};
