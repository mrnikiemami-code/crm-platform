import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { isMetadataWritabilityRestricted } from '@/object-record/read-only/utils/internal/isMetadataWritabilityRestricted';

export const canUseRecordTableWriteActions = (
  objectMetadataItem: Pick<
    EnrichedObjectMetadataItem,
    'isActive' | 'isSystem' | 'isRemote' | 'isUIEditable' | 'writability'
  >,
) =>
  objectMetadataItem.isActive &&
  !objectMetadataItem.isSystem &&
  !objectMetadataItem.isRemote &&
  objectMetadataItem.isUIEditable &&
  !isMetadataWritabilityRestricted(objectMetadataItem.writability);
