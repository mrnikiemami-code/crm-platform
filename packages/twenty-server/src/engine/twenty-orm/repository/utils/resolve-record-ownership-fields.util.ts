import {
  FieldMetadataType,
  type ObjectsPermissions,
} from 'twenty-shared/types';
import {
  findRecordOwnershipMemberField,
  isDefined,
  isRecordOwnershipRoleField,
} from 'twenty-shared/utils';

import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { isFlatFieldMetadataOfType } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-flat-field-metadata-of-type.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';

export const resolveRecordOwnershipFields = (
  objectMetadata: FlatObjectMetadata,
  {
    flatFieldMetadataMaps,
    objectIdByNameSingular,
  }: Pick<
    WorkspaceInternalContext,
    'flatFieldMetadataMaps' | 'objectIdByNameSingular'
  >,
) => {
  const fields = objectMetadata.fieldIds
    .map((fieldId) =>
      findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: fieldId,
        flatEntityMaps: flatFieldMetadataMaps,
      }),
    )
    .filter(isDefined);
  const role = fields.find(isRecordOwnershipRoleField);

  if (!isDefined(role)) {
    return undefined;
  }

  const workspaceMemberObjectId = objectIdByNameSingular.workspaceMember;
  const member = findRecordOwnershipMemberField(
    fields.filter((field) =>
      isFlatFieldMetadataOfType(field, FieldMetadataType.RELATION),
    ),
    (field) =>
      isDefined(workspaceMemberObjectId) &&
      field.relationTargetObjectMetadataId === workspaceMemberObjectId &&
      field.settings?.relationType === RelationType.MANY_TO_ONE &&
      isDefined(field.settings.joinColumnName),
  );

  return { role, member };
};

export const hasRecordOwnershipWritePermission = (
  permissions: ObjectsPermissions[string] | undefined,
  fieldIds: string[],
): boolean =>
  permissions?.canUpdateObjectRecords === true &&
  fieldIds.every(
    (fieldId) => permissions.restrictedFields[fieldId]?.canUpdate !== false,
  );
