import { isDefined } from 'twenty-shared/utils';
import { v4 } from 'uuid';

import { type FlatApplication } from 'src/engine/core-modules/application/types/flat-application.type';
import { type AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { addFlatEntityToFlatEntityMapsOrThrow } from 'src/engine/metadata-modules/flat-entity/utils/add-flat-entity-to-flat-entity-maps-or-throw.util';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { resolveEntityRelationUniversalIdentifiers } from 'src/engine/metadata-modules/flat-entity/utils/resolve-entity-relation-universal-identifiers.util';
import { fromCreateRowLevelPermissionPredicateGroupInputToFlatRowLevelPermissionPredicateGroup } from 'src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-create-row-level-permission-predicate-group-input-to-flat-row-level-permission-predicate-group.util';
import { fromCreateRowLevelPermissionPredicateInputToFlatRowLevelPermissionPredicate } from 'src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-create-row-level-permission-predicate-input-to-flat-row-level-permission-predicate.util';
import { fromUpdateRowLevelPermissionPredicateGroupInputToFlatRowLevelPermissionPredicateGroup } from 'src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-update-row-level-permission-predicate-group-input-to-flat-row-level-permission-predicate-group.util';
import { fromUpdateRowLevelPermissionPredicateInputToFlatRowLevelPermissionPredicate } from 'src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-update-row-level-permission-predicate-input-to-flat-row-level-permission-predicate.util';
import {
  type RowLevelPermissionPredicateGroupInput,
  type RowLevelPermissionPredicateInput,
} from 'src/engine/metadata-modules/row-level-permission-predicate/dtos/inputs/upsert-row-level-permission-predicates.input';
import { type FlatRowLevelPermissionPredicateGroup } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-group.type';
import { type FlatRowLevelPermissionPredicate } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate.type';

type OperationContext = Pick<
  AllFlatEntityMaps,
  'flatRoleMaps' | 'flatObjectMetadataMaps'
> & {
  workspaceId: string;
  roleId: string;
  flatApplication: FlatApplication;
  flatRowLevelPermissionPredicateGroupMaps: FlatEntityMaps<FlatRowLevelPermissionPredicateGroup>;
};

export const computePredicateGroupOperations = (
  args: OperationContext & {
    existingGroups: FlatRowLevelPermissionPredicateGroup[];
    inputGroups: RowLevelPermissionPredicateGroupInput[];
  },
) => {
  const originalGroupMaps = args.flatRowLevelPermissionPredicateGroupMaps;
  const { roleUniversalIdentifier } = resolveEntityRelationUniversalIdentifiers(
    {
      metadataName: 'rowLevelPermissionPredicateGroup',
      foreignKeyValues: { roleId: args.roleId },
      flatEntityMaps: { flatRoleMaps: args.flatRoleMaps },
    },
  );
  const groupsToCreate: FlatRowLevelPermissionPredicateGroup[] = [];
  const groupsToUpdate: FlatRowLevelPermissionPredicateGroup[] = [];
  const retainedGroupIds = new Set<string>();
  const createdGroupIdentifiers = new Set<string>();
  const applicationId = args.flatApplication.id;
  let groupMapsForRelations = originalGroupMaps;

  for (const input of args.inputGroups) {
    const id = input.id ?? v4();
    const existingGroup = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: id,
      flatEntityMaps: originalGroupMaps,
    });

    retainedGroupIds.add(id);

    if (existingGroup?.deletedAt === null) {
      groupsToUpdate.push(
        fromUpdateRowLevelPermissionPredicateGroupInputToFlatRowLevelPermissionPredicateGroup(
          {
            input,
            existingGroup,
            flatRowLevelPermissionPredicateGroupMaps: groupMapsForRelations,
          },
        ),
      );
      continue;
    }

    const createdGroup =
      fromCreateRowLevelPermissionPredicateGroupInputToFlatRowLevelPermissionPredicateGroup(
        {
          input: { ...input, id },
          roleId: args.roleId,
          workspaceId: args.workspaceId,
          flatApplication: args.flatApplication,
          flatObjectMetadataMaps: args.flatObjectMetadataMaps,
          roleUniversalIdentifier,
          flatRowLevelPermissionPredicateGroupMaps: groupMapsForRelations,
        },
      );
    const { universalIdentifier } = createdGroup;

    // Later inputs can reference earlier creates, but the shared maps must stay unchanged.
    if (
      groupMapsForRelations === originalGroupMaps ||
      isDefined(
        groupMapsForRelations.byUniversalIdentifier[universalIdentifier],
      )
    ) {
      groupMapsForRelations = addFlatEntityToFlatEntityMapsOrThrow({
        flatEntity: createdGroup,
        flatEntityMaps: groupMapsForRelations,
      });
      for (const identifier of groupMapsForRelations
        .universalIdentifiersByApplicationId[applicationId] ?? []) {
        createdGroupIdentifiers.add(identifier);
      }
    } else {
      groupMapsForRelations.byUniversalIdentifier[universalIdentifier] =
        createdGroup;
      groupMapsForRelations.universalIdentifierById[id] = universalIdentifier;
      createdGroupIdentifiers.add(universalIdentifier);
    }

    groupsToCreate.push(createdGroup);
  }

  if (groupMapsForRelations !== originalGroupMaps) {
    groupMapsForRelations.universalIdentifiersByApplicationId[applicationId] = [
      ...createdGroupIdentifiers,
    ];
  }

  return {
    groupsToCreate,
    groupsToUpdate,
    groupsToDelete: args.existingGroups.filter(
      ({ id }) => !retainedGroupIds.has(id),
    ),
    flatRowLevelPermissionPredicateGroupMaps: groupMapsForRelations,
  };
};

export const computePredicateOperations = (
  args: OperationContext &
    Pick<AllFlatEntityMaps, 'flatFieldMetadataMaps'> & {
      existingPredicates: FlatRowLevelPermissionPredicate[];
      inputPredicates: RowLevelPermissionPredicateInput[];
      objectMetadataId: string;
      flatRowLevelPermissionPredicateMaps: FlatEntityMaps<FlatRowLevelPermissionPredicate>;
    },
) => {
  const {
    roleId,
    objectMetadataId,
    flatRoleMaps,
    flatObjectMetadataMaps,
    flatFieldMetadataMaps,
    flatRowLevelPermissionPredicateGroupMaps,
  } = args;
  const relationIdentifiers = resolveEntityRelationUniversalIdentifiers({
    metadataName: 'rowLevelPermissionPredicate',
    foreignKeyValues: { roleId, objectMetadataId },
    flatEntityMaps: { flatRoleMaps, flatObjectMetadataMaps },
  });
  const retainedPredicateIds = new Set<string>();
  const predicatesToCreate: FlatRowLevelPermissionPredicate[] = [];
  const predicatesToUpdate: FlatRowLevelPermissionPredicate[] = [];
  const conversionContext = {
    flatFieldMetadataMaps,
    flatRowLevelPermissionPredicateGroupMaps,
  };

  for (const input of args.inputPredicates) {
    const id = input.id ?? v4();
    const existingPredicate = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: id,
      flatEntityMaps: args.flatRowLevelPermissionPredicateMaps,
    });

    retainedPredicateIds.add(id);

    if (existingPredicate?.deletedAt === null) {
      predicatesToUpdate.push(
        fromUpdateRowLevelPermissionPredicateInputToFlatRowLevelPermissionPredicate(
          {
            ...conversionContext,
            input,
            existingPredicate,
          },
        ),
      );
      continue;
    }

    predicatesToCreate.push(
      fromCreateRowLevelPermissionPredicateInputToFlatRowLevelPermissionPredicate(
        {
          ...conversionContext,
          ...relationIdentifiers,
          input: { ...input, id },
          roleId,
          objectMetadataId,
          workspaceId: args.workspaceId,
          flatApplication: args.flatApplication,
        },
      ),
    );
  }

  return {
    predicatesToCreate,
    predicatesToUpdate,
    predicatesToDelete: args.existingPredicates.filter(
      ({ id }) => !retainedPredicateIds.has(id),
    ),
  };
};
