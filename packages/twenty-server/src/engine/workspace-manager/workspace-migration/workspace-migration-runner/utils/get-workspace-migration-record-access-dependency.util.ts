import { type QueryRunner } from 'typeorm';
import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { type AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { getRecordAccessRelationType } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-relation-step.util';
import { type AllUniversalWorkspaceMigrationAction } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/types/workspace-migration-action-common';
import { getCommittedRecordAccessDependency } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/get-committed-record-access-dependency.util';

export const getWorkspaceMigrationRecordAccessDependency = async ({
  actions,
  committedMaps,
  queryRunner,
  workspaceId,
}: {
  actions: AllUniversalWorkspaceMigrationAction[];
  committedMaps: AllFlatEntityMaps;
  queryRunner: QueryRunner;
  workspaceId: string;
}) => {
  const objectUniversalIdentifiers = new Set<string>();
  const fieldUniversalIdentifiers = new Set<string>();
  const deletedObjectUniversalIdentifiers = new Set<string>();
  const deletedRoleUniversalIdentifiers = new Set<string>();
  const deletedPermissionUniversalIdentifiers = new Set<string>();
  const fieldRows = committedMaps.flatFieldMetadataMaps.byUniversalIdentifier;

  const addMorphGroup = (morphId: string | null | undefined) => {
    if (!isDefined(morphId)) {
      return;
    }

    for (const field of Object.values(fieldRows)) {
      if (field?.morphId === morphId) {
        fieldUniversalIdentifiers.add(field.universalIdentifier);
      }
    }
  };

  for (const action of actions) {
    if (action.type === 'delete') {
      switch (action.metadataName) {
        case 'objectMetadata':
          deletedObjectUniversalIdentifiers.add(action.universalIdentifier);
          break;
        case 'fieldMetadata':
          fieldUniversalIdentifiers.add(action.universalIdentifier);
          break;
        case 'role':
          deletedRoleUniversalIdentifiers.add(action.universalIdentifier);
          break;
        case 'objectPermission':
          deletedPermissionUniversalIdentifiers.add(action.universalIdentifier);
          break;
      }
    }

    if (action.metadataName === 'fieldMetadata') {
      if (action.type === 'create') {
        if (action.flatEntity.type === FieldMetadataType.MORPH_RELATION) {
          addMorphGroup(action.flatEntity.morphId);
        }
      } else if (action.type === 'update') {
        const previous = fieldRows[action.universalIdentifier];
        const { update } = action;

        if (
          'name' in update ||
          'type' in update ||
          'isActive' in update ||
          'objectMetadataUniversalIdentifier' in update ||
          'relationTargetObjectMetadataUniversalIdentifier' in update ||
          'relationTargetFieldMetadataUniversalIdentifier' in update ||
          ('universalSettings' in update &&
            (previous?.type === FieldMetadataType.RELATION ||
              previous?.type === FieldMetadataType.MORPH_RELATION)) ||
          'morphId' in update
        ) {
          fieldUniversalIdentifiers.add(action.universalIdentifier);
        }

        if ('morphId' in update && typeof update.morphId === 'string') {
          addMorphGroup(update.morphId);
        }
      }
    }

    if (
      action.metadataName === 'objectMetadata' &&
      action.type === 'update' &&
      ('nameSingular' in action.update ||
        'isActive' in action.update ||
        'readability' in action.update ||
        'readabilityParentFieldUniversalIdentifiers' in action.update)
    ) {
      objectUniversalIdentifiers.add(action.universalIdentifier);
    }
  }

  if (
    objectUniversalIdentifiers.size === 0 &&
    fieldUniversalIdentifiers.size === 0 &&
    deletedObjectUniversalIdentifiers.size === 0 &&
    deletedRoleUniversalIdentifiers.size === 0 &&
    deletedPermissionUniversalIdentifiers.size === 0
  ) {
    return undefined;
  }

  const jsonNullPermissions: { id: string }[] = await queryRunner.query(
    `SELECT id FROM "core"."objectPermission"
     WHERE "workspaceId" = $1 AND "recordAccessPolicy" = 'null'::jsonb`,
    [workspaceId],
  );
  const jsonNullPermissionIds = new Set(
    jsonNullPermissions.map(({ id }) => id),
  );

  return getCommittedRecordAccessDependency({
    committed: {
      objects: Object.values(
        committedMaps.flatObjectMetadataMaps.byUniversalIdentifier,
      ).filter(isDefined),
      fields: Object.values(fieldRows)
        .filter(isDefined)
        .map((field) => ({
          ...field,
          relationType: getRecordAccessRelationType(field.settings),
        })),
      permissions: Object.values(
        committedMaps.flatObjectPermissionMaps.byUniversalIdentifier,
      )
        .filter(isDefined)
        .map((permission) => ({
          ...permission,
          isRecordAccessPolicyJsonNull: jsonNullPermissionIds.has(
            permission.id,
          ),
        })),
    },
    changes: {
      objectUniversalIdentifiers,
      fieldUniversalIdentifiers,
      deletedObjectUniversalIdentifiers,
      deletedRoleUniversalIdentifiers,
      deletedPermissionUniversalIdentifiers,
    },
  });
};
