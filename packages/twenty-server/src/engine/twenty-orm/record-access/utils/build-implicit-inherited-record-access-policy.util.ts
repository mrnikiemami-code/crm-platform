import {
  MetadataReadability,
  type RecordAccessPolicy,
} from 'twenty-shared/types';
import { isNonEmptyArray } from 'twenty-shared/utils';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';

// objects such as note, task, attachment and timeline activity follow the
// records they are attached to without any configuration; a record without a
// parent link stays visible to its creator
export const buildImplicitInheritedRecordAccessPolicy = (
  flatObjectMetadata: FlatObjectMetadata,
): RecordAccessPolicy | undefined => {
  const parentFieldUniversalIdentifiers =
    flatObjectMetadata.readabilityParentFieldUniversalIdentifiers;

  if (
    flatObjectMetadata.readability !== MetadataReadability.INHERITED ||
    !isNonEmptyArray(parentFieldUniversalIdentifiers)
  ) {
    return undefined;
  }

  return {
    version: 1,
    read: {
      match: 'any',
      rules: [
        ...parentFieldUniversalIdentifiers.map((fieldUniversalIdentifier) => ({
          kind: 'inherit' as const,
          path: [{ fieldUniversalIdentifier }],
        })),
        { kind: 'creator' as const },
      ],
    },
  };
};
