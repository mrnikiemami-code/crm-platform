import {
  FieldMetadataType,
  RelationType,
  type RowLevelPermissionPredicateValue,
} from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { computeMorphOrRelationFieldJoinColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-morph-or-relation-field-join-column-name.util';
import { isCompositeFieldMetadataType } from 'src/engine/metadata-modules/field-metadata/utils/is-composite-field-metadata-type.util';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { isFlatFieldMetadataOfType } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-flat-field-metadata-of-type.util';

export const resolveWorkspaceMemberPredicateValue = ({
  workspaceMember,
  workspaceMemberFieldMetadata: field,
  workspaceMemberSubFieldName: subFieldName,
}: {
  workspaceMember: NonNullable<UserWorkspaceAuthContext['workspaceMember']>;
  workspaceMemberFieldMetadata: OrmFlatFieldMetadata;
  workspaceMemberSubFieldName: string | null;
}): RowLevelPermissionPredicateValue => {
  const values = workspaceMember as unknown as Record<string, unknown>;

  if (isFlatFieldMetadataOfType(field, FieldMetadataType.RELATION)) {
    if (field.settings?.relationType !== RelationType.MANY_TO_ONE) {
      return null;
    }

    const relatedId =
      values[
        field.settings.joinColumnName ??
          computeMorphOrRelationFieldJoinColumnName({ name: field.name })
      ];

    return typeof relatedId === 'string' && relatedId.length > 0
      ? relatedId
      : null;
  }

  if (field.type === FieldMetadataType.MORPH_RELATION) {
    return null;
  }

  const storedValue = values[field.name];
  const value =
    isDefined(subFieldName) && isCompositeFieldMetadataType(field.type)
      ? isPlainObject(storedValue)
        ? storedValue[subFieldName]
        : undefined
      : storedValue;

  if (typeof value === 'string') {
    return field.type === FieldMetadataType.SELECT ||
      field.type === FieldMetadataType.MULTI_SELECT
      ? [value]
      : value;
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }

  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value;
  }

  return isPlainObject(value) ? value : null;
};
