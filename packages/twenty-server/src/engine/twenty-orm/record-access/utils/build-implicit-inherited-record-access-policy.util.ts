import {
  MetadataReadability,
  type RecordAccessPolicy,
} from 'twenty-shared/types';
import { isNonEmptyArray } from 'twenty-shared/utils';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';

type ImplicitReadabilityMetadata = {
  readability: string;
  readabilityParentFieldUniversalIdentifiers: string[] | null;
};

export type ImplicitInheritedRecordAccessPolicy =
  | { kind: 'none' }
  | { kind: 'broken'; reason: string }
  | { kind: 'active'; policy: RecordAccessPolicy };

// objects such as note, task, attachment and timeline activity follow the
// records they are attached to without any configuration; a record without a
// parent link stays visible to its creator
export const resolveImplicitInheritedRecordAccessPolicy = (
  flatObjectMetadata: ImplicitReadabilityMetadata &
    Partial<Pick<FlatObjectMetadata, 'id'>>,
): ImplicitInheritedRecordAccessPolicy => {
  if (flatObjectMetadata.readability !== MetadataReadability.INHERITED) {
    return { kind: 'none' };
  }

  const parentFieldUniversalIdentifiers =
    flatObjectMetadata.readabilityParentFieldUniversalIdentifiers;

  // declared as following its parents but naming none is broken metadata, not
  // a free object
  if (!isNonEmptyArray(parentFieldUniversalIdentifiers)) {
    return { kind: 'broken', reason: 'no parent field declared' };
  }

  return {
    kind: 'active',
    policy: {
      version: 1,
      read: {
        match: 'any',
        rules: [
          ...parentFieldUniversalIdentifiers.map(
            (fieldUniversalIdentifier) => ({
              kind: 'inherit' as const,
              path: [{ fieldUniversalIdentifier }],
            }),
          ),
          { kind: 'creator' as const },
        ],
      },
    },
  };
};
