import { useMemo } from 'react';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getRecordAccessMemberFields } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/getRecordAccessMemberFields';

// Keep the filtered array stable for the editor's target-id lookup.
export const useRecordAccessMemberMetadata = ({
  readableFields,
}: Pick<EnrichedObjectMetadataItem, 'readableFields'>) =>
  useMemo(
    () => ({ fields: getRecordAccessMemberFields({ readableFields }) }),
    [readableFields],
  );
