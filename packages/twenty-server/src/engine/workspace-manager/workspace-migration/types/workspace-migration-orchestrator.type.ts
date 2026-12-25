import { type FlatRole } from 'src/engine/metadata-modules/flat-role/types/flat-role.type';
import { type FlatRoleTarget } from 'src/engine/metadata-modules/flat-role-target/types/flat-role-target.type';
import { type FlatObjectPermission } from 'src/engine/metadata-modules/flat-object-permission/types/flat-object-permission.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type AllMetadataName } from 'twenty-shared/metadata';
import { type FromTo } from 'twenty-shared/types';

import {
  type MetadataUniversalWorkspaceMigrationActionsRecord,
  type WorkspaceMigrationActionType,
} from 'src/engine/metadata-modules/flat-entity/types/metadata-workspace-migration-action.type';
import { type WorkspaceMigrationBuilderAdditionalCacheDataMaps } from 'src/engine/workspace-manager/workspace-migration/types/workspace-migration-builder-additional-cache-data-maps.type';
import { type AllUniversalFlatEntityMaps } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/all-universal-flat-entity-maps.type';
import { type FailedFlatEntityValidation } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/builders/types/failed-flat-entity-validation.type';
import { type WorkspaceMigrationBuilderOptions } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/types/workspace-migration-builder-options.type';
import { type WorkspaceMigration } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/types/workspace-migration.type';

export type FromToAllUniversalFlatEntityMaps = {
  [P in keyof AllUniversalFlatEntityMaps]?: FromTo<
    AllUniversalFlatEntityMaps[P]
  >;
};

export type WorkspaceMigrationOrchestratorBuildArgs = {
  workspaceId: string;
  callerSource?: {
    roles: FlatRole[];
    objects?: FlatObjectMetadata[];
    permissions?: { roleId: string; rows: FlatObjectPermission[] };
    rebind?: {
      defaultRoleId: string;
      roleIds: string[];
      targets: FlatRoleTarget[];
    };
  };
  sourceCoverage?: 'workspace' | 'application' | 'selected';
  buildOptions: WorkspaceMigrationBuilderOptions;
  fromToAllFlatEntityMaps: FromToAllUniversalFlatEntityMaps;
  additionalCacheDataMaps: WorkspaceMigrationBuilderAdditionalCacheDataMaps;
  /**
   * Dependency maps must contain current application and its dependent app app flat entity maps
   */
  dependencyAllFlatEntityMaps?: Partial<AllUniversalFlatEntityMaps>;
};

export type OrchestratorFailureReport = {
  [P in AllMetadataName]: FailedFlatEntityValidation<
    P,
    WorkspaceMigrationActionType
  >[];
};

export type OrchestratorActionsReport = {
  [P in AllMetadataName]: MetadataUniversalWorkspaceMigrationActionsRecord<P>;
};

export type WorkspaceMigrationOrchestratorFailedResult = {
  status: 'fail';
  report: OrchestratorFailureReport;
};

export type WorkspaceMigrationOrchestratorSuccessfulResult = {
  status: 'success';
  workspaceMigration: WorkspaceMigration;
};
