import isEqual from 'lodash.isequal';
import { isDefined } from 'twenty-shared/utils';
import { type AllMetadataName } from 'twenty-shared/metadata';

import { type AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { getMetadataFlatEntityMapsKey } from 'src/engine/metadata-modules/flat-entity/utils/get-metadata-flat-entity-maps-key.util';
import { type WorkspaceMigrationOrchestratorBuildArgs } from 'src/engine/workspace-manager/workspace-migration/types/workspace-migration-orchestrator.type';
import { type AllUniversalWorkspaceMigrationAction } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/types/workspace-migration-action-common';

const PROTECTED_METADATA_NAMES = [
  'objectMetadata',
  'fieldMetadata',
  'objectPermission',
  'fieldPermission',
  'role',
  'roleTarget',
  'permissionFlag',
  'rolePermissionFlag',
  'rowLevelPermissionPredicate',
  'rowLevelPermissionPredicateGroup',
  'agent',
] as const satisfies readonly AllMetadataName[];

export type ProtectedWorkspaceMigrationSource = Pick<
  WorkspaceMigrationOrchestratorBuildArgs,
  | 'fromToAllFlatEntityMaps'
  | 'dependencyAllFlatEntityMaps'
  | 'sourceCoverage'
  | 'callerSource'
>;

export const getProtectedWorkspaceMigrationMetadataNames = (
  actions: AllUniversalWorkspaceMigrationAction[],
  source?: ProtectedWorkspaceMigrationSource,
): AllMetadataName[] =>
  PROTECTED_METADATA_NAMES.filter(
    (name) =>
      (name === 'objectPermission' &&
        isDefined(source?.callerSource?.permissions)) ||
      actions.some((action) => action.metadataName === name) ||
      isDefined(
        source?.fromToAllFlatEntityMaps[getMetadataFlatEntityMapsKey(name)],
      ),
  );

const matchesExpectedRow = (expected: object, current: object) =>
  Object.entries(expected).every(([key, value]) =>
    isEqual(value, (current as Record<string, unknown>)[key]),
  );

export const getChangedWorkspaceMigrationSource = ({
  actions,
  applicationUniversalIdentifier,
  committedMaps,
  source,
}: {
  actions: AllUniversalWorkspaceMigrationAction[];
  applicationUniversalIdentifier: string;
  committedMaps: AllFlatEntityMaps;
  source: ProtectedWorkspaceMigrationSource;
}): string | undefined => {
  const caller = source.callerSource;

  if (caller) {
    for (const role of caller.roles) {
      if (
        !isEqual(
          role,
          committedMaps.flatRoleMaps.byUniversalIdentifier[
            role.universalIdentifier
          ],
        )
      ) {
        return role.universalIdentifier;
      }
    }
    for (const object of caller.objects ?? []) {
      if (
        !isEqual(
          object,
          committedMaps.flatObjectMetadataMaps.byUniversalIdentifier[
            object.universalIdentifier
          ],
        )
      ) {
        return object.universalIdentifier;
      }
    }
    if (caller.permissions) {
      const { roleId, rows } = caller.permissions;
      const current = Object.values(
        committedMaps.flatObjectPermissionMaps.byUniversalIdentifier,
      ).filter((permission) => permission?.roleId === roleId);
      if (
        current.length !== rows.length ||
        rows.some(
          (row) =>
            !isEqual(
              row,
              committedMaps.flatObjectPermissionMaps.byUniversalIdentifier[
                row.universalIdentifier
              ],
            ),
        )
      ) {
        return roleId;
      }
    }
    if (caller.rebind) {
      const { roleIds, targets, defaultRoleId } = caller.rebind;
      const current = Object.values(
        committedMaps.flatRoleTargetMaps.byUniversalIdentifier,
      ).filter(
        (target) => isDefined(target) && roleIds.includes(target.roleId),
      );
      const destination =
        committedMaps.flatRoleMaps.universalIdentifierById[defaultRoleId];
      const updates = actions.filter(
        (action) =>
          action.metadataName === 'roleTarget' && action.type === 'update',
      );
      if (
        !destination ||
        roleIds.includes(defaultRoleId) ||
        current.length !== targets.length ||
        updates.length !== targets.length ||
        targets.some(
          (target) =>
            !isEqual(
              target,
              committedMaps.flatRoleTargetMaps.byUniversalIdentifier[
                target.universalIdentifier
              ],
            ) ||
            !updates.some(
              (update) =>
                update.metadataName === 'roleTarget' &&
                update.type === 'update' &&
                update.universalIdentifier === target.universalIdentifier &&
                update.update.roleUniversalIdentifier === destination,
            ),
        )
      ) {
        return defaultRoleId;
      }
    }
  }

  for (const name of getProtectedWorkspaceMigrationMetadataNames(
    actions,
    source,
  )) {
    const key = getMetadataFlatEntityMapsKey(name);
    const maps = source.fromToAllFlatEntityMaps[key];
    const current = committedMaps[key].byUniversalIdentifier;
    const from = maps?.from.byUniversalIdentifier;
    const to = maps?.to.byUniversalIdentifier;

    if (!isDefined(from) || !isDefined(to)) {
      if (
        name === 'objectPermission' &&
        source.callerSource?.permissions &&
        !actions.some((action) => action.metadataName === name)
      ) {
        continue;
      }
      return name;
    }

    for (const [identifier, expected] of Object.entries(from)) {
      const row = current[identifier];

      if (
        isDefined(expected) &&
        (!isDefined(row) || !matchesExpectedRow(expected, row))
      ) {
        return identifier;
      }
    }

    if (source.sourceCoverage !== 'selected') {
      for (const [identifier, row] of Object.entries(current)) {
        if (
          isDefined(row) &&
          (source.sourceCoverage === 'workspace' ||
            row.applicationUniversalIdentifier ===
              applicationUniversalIdentifier) &&
          !isDefined(from[identifier])
        ) {
          return identifier;
        }
      }
    }

    for (const identifier of Object.keys(to)) {
      if (!isDefined(from[identifier]) && isDefined(current[identifier])) {
        return identifier;
      }
    }
  }

  for (const name of PROTECTED_METADATA_NAMES) {
    const key = getMetadataFlatEntityMapsKey(name);
    const dependencies = source.dependencyAllFlatEntityMaps?.[key];

    if (!isDefined(dependencies)) {
      continue;
    }

    const current = committedMaps[key]?.byUniversalIdentifier;

    for (const [identifier, expected] of Object.entries(
      dependencies.byUniversalIdentifier,
    )) {
      const row = current?.[identifier];

      if (
        isDefined(expected) &&
        (!isDefined(row) || !matchesExpectedRow(expected, row))
      ) {
        return identifier;
      }
    }
  }

  return undefined;
};
