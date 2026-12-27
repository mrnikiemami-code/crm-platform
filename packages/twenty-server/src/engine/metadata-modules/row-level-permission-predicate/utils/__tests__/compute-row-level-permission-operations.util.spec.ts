import {
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';

import { type FlatApplication } from 'src/engine/core-modules/application/types/flat-application.type';
import { createEmptyAllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/constant/create-empty-all-flat-entity-maps.constant';
import { addFlatEntityToFlatEntityMapsOrThrow } from 'src/engine/metadata-modules/flat-entity/utils/add-flat-entity-to-flat-entity-maps-or-throw.util';
import {
  computePredicateGroupOperations,
  computePredicateOperations,
} from 'src/engine/metadata-modules/row-level-permission-predicate/utils/compute-row-level-permission-operations.util';

const roleId = 'role-id';
const objectMetadataId = 'object-id';
const fieldMetadataId = 'field-id';
const parent = {
  id: 'parent-id',
  objectMetadataId,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
};
const child = {
  ...parent,
  id: 'child-id',
  parentRowLevelPermissionPredicateGroupId: parent.id,
};

const createContext = () => {
  const maps = createEmptyAllFlatEntityMaps();

  maps.flatRoleMaps.universalIdentifierById[roleId] = 'role-identifier';
  maps.flatObjectMetadataMaps.universalIdentifierById[objectMetadataId] =
    'object-identifier';
  maps.flatFieldMetadataMaps.universalIdentifierById[fieldMetadataId] =
    'field-identifier';

  return {
    ...maps,
    flatApplication: {
      id: 'application-id',
      universalIdentifier: 'application-identifier',
    } as FlatApplication,
    roleId,
    objectMetadataId,
    workspaceId: 'workspace-id',
  };
};

describe('row-level permission operations', () => {
  it('resolves added groups in input order without mutating the input maps', () => {
    const context = createContext();
    const originalMaps = context.flatRowLevelPermissionPredicateGroupMaps;
    const result = computePredicateGroupOperations({
      ...context,
      inputGroups: [parent, child],
      existingGroups: [],
    });

    expect(result.groupsToCreate.map(({ id }) => id)).toEqual([
      parent.id,
      child.id,
    ]);
    expect(
      result.groupsToCreate[1]
        .parentRowLevelPermissionPredicateGroupUniversalIdentifier,
    ).toBe(parent.id);
    expect(
      result.flatRowLevelPermissionPredicateGroupMaps
        .universalIdentifiersByApplicationId[context.flatApplication.id],
    ).toEqual([parent.id, child.id]);
    expect(originalMaps.byUniversalIdentifier).toEqual({});
    expect(originalMaps.universalIdentifierById).toEqual({});
    expect(originalMaps.universalIdentifiersByApplicationId).toEqual({});
    expect(() =>
      computePredicateGroupOperations({
        ...context,
        inputGroups: [child, parent],
        existingGroups: [],
      }),
    ).toThrow();
    expect(() =>
      computePredicateGroupOperations({
        ...context,
        inputGroups: [parent, child, child],
        existingGroups: [],
      }),
    ).toThrow(/flat entity to add already exists/);
  });

  it('updates retained groups and deletes omitted groups without rebuilding the lookup', () => {
    const context = createContext();
    const created = computePredicateGroupOperations({
      ...context,
      inputGroups: [parent, child],
      existingGroups: [],
    });
    const result = computePredicateGroupOperations({
      ...context,
      inputGroups: [
        { ...parent, positionInRowLevelPermissionPredicateGroup: 2 },
      ],
      existingGroups: created.groupsToCreate,
      flatRowLevelPermissionPredicateGroupMaps:
        created.flatRowLevelPermissionPredicateGroupMaps,
    });

    expect(result.groupsToCreate).toEqual([]);
    expect(result.groupsToUpdate).toEqual([
      expect.objectContaining({
        id: parent.id,
        positionInRowLevelPermissionPredicateGroup: 2,
      }),
    ]);
    expect(result.groupsToDelete).toEqual([created.groupsToCreate[1]]);
    expect(result.flatRowLevelPermissionPredicateGroupMaps).toBe(
      created.flatRowLevelPermissionPredicateGroupMaps,
    );
  });

  it('creates, updates and deletes predicates using the computed group map', () => {
    const context = createContext();
    const { flatRowLevelPermissionPredicateGroupMaps } =
      computePredicateGroupOperations({
        ...context,
        inputGroups: [parent, child],
        existingGroups: [],
      });
    const args = { ...context, flatRowLevelPermissionPredicateGroupMaps };
    const predicate = {
      id: 'predicate-id',
      fieldMetadataId,
      operand: RowLevelPermissionPredicateOperand.CONTAINS,
      value: 'before',
      rowLevelPermissionPredicateGroupId: parent.id,
    };
    const { predicatesToCreate } = computePredicateOperations({
      ...args,
      inputPredicates: [predicate, { ...predicate, id: 'omitted-id' }],
      existingPredicates: [],
    });
    const result = computePredicateOperations({
      ...args,
      flatRowLevelPermissionPredicateMaps: predicatesToCreate.reduce(
        (flatEntityMaps, flatEntity) =>
          addFlatEntityToFlatEntityMapsOrThrow({ flatEntityMaps, flatEntity }),
        args.flatRowLevelPermissionPredicateMaps,
      ),
      inputPredicates: [
        {
          ...predicate,
          value: 'after',
          rowLevelPermissionPredicateGroupId: child.id,
        },
      ],
      existingPredicates: predicatesToCreate,
    });

    expect(result.predicatesToCreate).toEqual([]);
    expect(result.predicatesToUpdate).toEqual([
      expect.objectContaining({
        id: predicate.id,
        value: 'after',
        rowLevelPermissionPredicateGroupUniversalIdentifier: child.id,
      }),
    ]);
    expect(result.predicatesToDelete).toEqual([predicatesToCreate[1]]);
    expect(predicatesToCreate[0].value).toBe('before');
  });
});
