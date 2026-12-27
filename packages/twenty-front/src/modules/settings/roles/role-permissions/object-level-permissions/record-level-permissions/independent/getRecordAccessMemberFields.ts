import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';

// Use the current user's field permissions for suggestions, including
// relations. Existing rules are never removed when a field is unavailable.
export const getRecordAccessMemberFields = (
  member: Pick<EnrichedObjectMetadataItem, 'readableFields'>,
) => member.readableFields.filter((field) => field.isActive);
