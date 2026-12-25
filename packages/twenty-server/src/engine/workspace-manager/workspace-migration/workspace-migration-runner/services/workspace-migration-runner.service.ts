import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { acquireWorkspaceMetadataWriteLock } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/acquire-workspace-metadata-write-lock.util';
import { getWorkspaceMigrationRecordAccessDependency } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/get-workspace-migration-record-access-dependency.util';
import {
  getChangedWorkspaceMigrationSource,
  getProtectedWorkspaceMigrationMetadataNames,
  type ProtectedWorkspaceMigrationSource,
} from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/verify-protected-workspace-migration-source.util';
import { WorkspaceMigrationRefusal } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/exceptions/workspace-migration-refusal.exception';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { type AllMetadataName } from 'twenty-shared/metadata';
import { isDefined } from 'twenty-shared/utils';
import { DataSource } from 'typeorm';

import { LoggerService } from 'src/engine/core-modules/logger/logger.service';
import { WORKSPACE_MIGRATION_DURATION_MS_BUCKET_BOUNDARIES } from 'src/engine/core-modules/metrics/constants/workspace-migration-duration-ms-bucket-boundaries.constant';
import { MetricsService } from 'src/engine/core-modules/metrics/metrics.service';
import { MetricsKeys } from 'src/engine/core-modules/metrics/types/metrics-keys.type';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { WorkspaceManyOrAllFlatEntityMapsCacheService } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service';
import { AllFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/all-flat-entity-maps.type';
import { getFlatEntityMapsExceptionContext } from 'src/engine/metadata-modules/flat-entity/utils/get-flat-entity-maps-exception-context.util';
import { getMetadataFlatEntityMapsKey } from 'src/engine/metadata-modules/flat-entity/utils/get-metadata-flat-entity-maps-key.util';
import { getMetadataRelatedMetadataNamesForValidation } from 'src/engine/metadata-modules/flat-entity/utils/get-metadata-related-metadata-names-for-validation.util';
import { getMetadataRelatedMetadataNames } from 'src/engine/metadata-modules/flat-entity/utils/get-metadata-related-metadata-names.util';
import { getMetadataSerializedRelationNames } from 'src/engine/metadata-modules/flat-entity/utils/get-metadata-serialized-relation-names.util';
import { withDerivedFieldMetadataMaps } from 'src/engine/metadata-modules/flat-entity/utils/with-derived-field-metadata-maps.util';
import { createSearchFieldMetadatasByTsVectorFieldIdAccessor } from 'src/engine/metadata-modules/flat-search-field-metadata/utils/create-search-field-metadatas-by-ts-vector-field-id-accessor.util';
import { WorkspaceMetadataVersionService } from 'src/engine/metadata-modules/workspace-metadata-version/services/workspace-metadata-version.service';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { type WorkspaceCacheKeyName } from 'src/engine/workspace-cache/types/workspace-cache-key.type';
import { WorkspaceMigration } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/types/workspace-migration.type';
import {
  WorkspaceMigrationRunnerException,
  WorkspaceMigrationRunnerExceptionCode,
} from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/exceptions/workspace-migration-runner.exception';
import { WorkspaceMigrationRunnerActionHandlerRegistryService } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/registry/workspace-migration-runner-action-handler-registry.service';
import { type AfterCommitSideEffect } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/types/after-commit-side-effect.type';
import { type MetadataEvent } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/types/metadata-event';
import { buildPreallocatedIdByUniversalIdentifierFromActions } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/build-preallocated-id-by-universal-identifier-from-actions.util';

@Injectable()
export class WorkspaceMigrationRunnerService {
  constructor(
    private readonly flatEntityMapsCacheService: WorkspaceManyOrAllFlatEntityMapsCacheService,
    @InjectDataSource()
    private readonly coreDataSource: DataSource,
    private readonly workspaceMigrationRunnerActionHandlerRegistry: WorkspaceMigrationRunnerActionHandlerRegistryService,
    private readonly workspaceMetadataVersionService: WorkspaceMetadataVersionService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly metricsService: MetricsService,
    private readonly logger: LoggerService,
    private readonly twentyConfigService: TwentyConfigService,
  ) {}

  private getLegacyCacheInvalidation(
    allFlatEntityMapsKeys: (keyof AllFlatEntityMaps)[],
  ): {
    shouldIncrementMetadataGraphqlSchemaVersion: boolean;
    legacyCacheKeyNames: WorkspaceCacheKeyName[];
  } {
    const flatMapsKeysSet = new Set(allFlatEntityMapsKeys);
    const legacyCacheKeyNames: WorkspaceCacheKeyName[] = [];

    const shouldIncrementMetadataGraphqlSchemaVersion =
      flatMapsKeysSet.has('flatObjectMetadataMaps') ||
      flatMapsKeysSet.has('flatFieldMetadataMaps');

    if (shouldIncrementMetadataGraphqlSchemaVersion) {
      legacyCacheKeyNames.push('ORMEntityMetadatas', 'graphQLResolverNameMap');
    }

    const shouldInvalidateRoleMapCache =
      flatMapsKeysSet.has('flatRoleMaps') ||
      flatMapsKeysSet.has('flatRoleTargetMaps');

    const shouldInvalidateRolesPermissionsCache =
      flatMapsKeysSet.has('flatObjectPermissionMaps') ||
      flatMapsKeysSet.has('flatFieldPermissionMaps') ||
      flatMapsKeysSet.has('flatRolePermissionFlagMaps');

    if (shouldInvalidateRoleMapCache || shouldInvalidateRolesPermissionsCache) {
      legacyCacheKeyNames.push(
        'rolesPermissions',
        'userWorkspaceRoleMap',
        'flatRoleTargetMaps',
        'apiKeyRoleMap',
        'flatRoleTargetByAgentIdMaps',
      );
    }

    if (flatMapsKeysSet.has('flatApplicationVariableMaps')) {
      legacyCacheKeyNames.push('applicationVariableMaps');
    }

    return {
      shouldIncrementMetadataGraphqlSchemaVersion,
      legacyCacheKeyNames,
    };
  }

  async invalidateCache({
    allFlatEntityMapsKeys,
    workspaceId,
  }: {
    allFlatEntityMapsKeys: (keyof AllFlatEntityMaps)[];
    workspaceId: string;
  }): Promise<void> {
    this.logger.perfTime(
      'Runner',
      `Cache invalidation ${allFlatEntityMapsKeys.join()}`,
    );

    const { shouldIncrementMetadataGraphqlSchemaVersion, legacyCacheKeyNames } =
      this.getLegacyCacheInvalidation(allFlatEntityMapsKeys);

    const cacheKeyNamesToInvalidate = [
      ...new Set([
        ...withDerivedFieldMetadataMaps(allFlatEntityMapsKeys),
        ...legacyCacheKeyNames,
      ]),
    ];

    await this.workspaceCacheService.invalidateAndRecompute(
      workspaceId,
      cacheKeyNamesToInvalidate,
    );

    if (shouldIncrementMetadataGraphqlSchemaVersion) {
      await this.workspaceMetadataVersionService.incrementMetadataVersion(
        workspaceId,
      );
    }

    this.logger.perfTimeEnd(
      'Runner',
      `Cache invalidation ${allFlatEntityMapsKeys.join()}`,
    );
  }

  private recordRunPhaseMetric({
    phase,
    status,
    value,
  }: {
    phase:
      | 'initial-cache-retrieval'
      | 'flat-maps-clone'
      | 'action-execution'
      | 'commit'
      | 'cache-invalidation';
    status: 'success' | 'fail';
    value: number;
  }): void {
    this.metricsService.recordHistogram({
      key: MetricsKeys.WorkspaceMigrationRunPhaseDurationMs,
      value,
      unit: 'ms',
      attributes: { phase, status },
      bucketBoundaries: WORKSPACE_MIGRATION_DURATION_MS_BUCKET_BOUNDARIES,
    });
  }

  private async logBlockingDbActivity(): Promise<void> {
    try {
      // Metadata only (no query text) to avoid logging literals from other sessions.
      const rows = await this.coreDataSource.query(
        `SELECT pid, state, wait_event_type, wait_event,
                now() - query_start AS running_for, pg_blocking_pids(pid) AS blocked_by
         FROM pg_stat_activity
         WHERE datname = current_database()
           AND state <> 'idle'
           AND pid <> pg_backend_pid()
         ORDER BY query_start ASC`,
      );

      this.logger.error(
        `[install-perf] active DB sessions at failure: ${JSON.stringify(rows)}`,
        'Runner',
      );
    } catch (snapshotError) {
      this.logger.error(
        `[install-perf] could not snapshot pg_stat_activity: ${
          snapshotError instanceof Error
            ? snapshotError.message
            : String(snapshotError)
        }`,
        'Runner',
      );
    }
  }

  run = async (args: {
    workspaceMigration: WorkspaceMigration;
    source?: ProtectedWorkspaceMigrationSource;
    workspaceId: string;
  }): Promise<{
    allFlatEntityMaps: AllFlatEntityMaps;
    metadataEvents: MetadataEvent[];
    hasSchemaMetadataChanged: boolean;
  }> => {
    const runStart = performance.now();

    try {
      const result = await this.executeRun(args);

      this.metricsService.recordHistogram({
        key: MetricsKeys.WorkspaceMigrationRunDurationMs,
        value: performance.now() - runStart,
        unit: 'ms',
        attributes: { status: 'success' },
        bucketBoundaries: WORKSPACE_MIGRATION_DURATION_MS_BUCKET_BOUNDARIES,
      });

      return result;
    } catch (error) {
      this.metricsService.recordHistogram({
        key: MetricsKeys.WorkspaceMigrationRunDurationMs,
        value: performance.now() - runStart,
        unit: 'ms',
        attributes: { status: 'fail' },
        bucketBoundaries: WORKSPACE_MIGRATION_DURATION_MS_BUCKET_BOUNDARIES,
      });

      throw error;
    }
  };

  private executeRun = async ({
    workspaceMigration: { actions, applicationUniversalIdentifier },
    source,
    workspaceId,
  }: {
    workspaceMigration: WorkspaceMigration;
    source?: ProtectedWorkspaceMigrationSource;
    workspaceId: string;
  }): Promise<{
    allFlatEntityMaps: AllFlatEntityMaps;
    metadataEvents: MetadataEvent[];
    hasSchemaMetadataChanged: boolean;
  }> => {
    if (this.twentyConfigService.get('WORKSPACE_SCHEMA_DDL_LOCKED')) {
      throw new WorkspaceMigrationRunnerException({
        message:
          'Workspace schema DDL changes are locked. This is typically set during hot upgrades.',
        code: WorkspaceMigrationRunnerExceptionCode.DDL_LOCKED,
      });
    }

    this.logger.perfTime('Runner', 'Total execution');
    this.logger.perfTime('Runner', 'Initial cache retrieval');

    const initialCacheRetrievalStart = performance.now();

    const queryRunner = this.coreDataSource.createQueryRunner();

    const actionMetadataNames = [
      ...new Set(actions.flatMap((action) => action.metadataName)),
    ];

    const hasSearchVectorRebuildAction = actions.some(
      (action) =>
        action.metadataName === 'fieldMetadata' &&
        action.type === 'update' &&
        action.rebuildSearchVector === true,
    );

    const searchVectorRebuildMetadataNames: AllMetadataName[] =
      hasSearchVectorRebuildAction ? ['index'] : [];

    const actionsMetadataAndRelatedMetadataNames: AllMetadataName[] = [
      ...new Set([
        ...actionMetadataNames,
        ...actionMetadataNames.flatMap(getMetadataRelatedMetadataNames),
        ...actionMetadataNames.flatMap(getMetadataSerializedRelationNames),
        ...actionMetadataNames.flatMap(
          getMetadataRelatedMetadataNamesForValidation,
        ),
        ...searchVectorRebuildMetadataNames,
      ]),
    ];
    const allFlatEntityMapsKeys = actionsMetadataAndRelatedMetadataNames.map(
      getMetadataFlatEntityMapsKey,
    );

    const protectedNames = getProtectedWorkspaceMigrationMetadataNames(
      actions,
      source,
    );
    const searchVectorOnly =
      !source &&
      actions.length > 0 &&
      actions.every(
        (action) =>
          action.metadataName === 'fieldMetadata' &&
          action.type === 'update' &&
          action.rebuildSearchVector === true &&
          Object.entries(action.update).every(
            ([key, value]) => key === 'universalSettings' && value === null,
          ),
      );
    const protectedApply = protectedNames.length > 0 && !searchVectorOnly;
    const cachedAllFlatEntityMaps =
      await this.flatEntityMapsCacheService.getOrRecomputeManyOrAllFlatEntityMaps<
        typeof allFlatEntityMapsKeys
      >({
        workspaceId,
        flatMapsKeys: allFlatEntityMapsKeys,
      });

    this.logger.perfTimeEnd('Runner', 'Initial cache retrieval');

    const initialCacheRetrievalMs =
      performance.now() - initialCacheRetrievalStart;

    this.recordRunPhaseMetric({
      phase: 'initial-cache-retrieval',
      status: 'success',
      value: initialCacheRetrievalMs,
    });

    this.logger.perf(
      `[install-perf] Runner initial cache retrieval (getOrRecomputeManyOrAllFlatEntityMaps) took ${initialCacheRetrievalMs.toFixed(1)}ms for ${allFlatEntityMapsKeys.length} flat-maps keys`,
      'Runner',
    );

    const cloneStart = performance.now();

    let allFlatEntityMaps = structuredClone(cachedAllFlatEntityMaps);

    const cloneMs = performance.now() - cloneStart;

    this.recordRunPhaseMetric({
      phase: 'flat-maps-clone',
      status: 'success',
      value: cloneMs,
    });

    this.logger.perf(
      `[install-perf] Runner flat-maps clone took ${cloneMs.toFixed(1)}ms for ${allFlatEntityMapsKeys.length} flat-maps keys`,
      'Runner',
    );

    const { flatApplicationMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatApplicationMaps',
      ]);

    const applicationId =
      flatApplicationMaps.idByUniversalIdentifier[
        applicationUniversalIdentifier
      ];
    let flatApplication = isDefined(applicationId)
      ? flatApplicationMaps.byId[applicationId]
      : undefined;

    if (!isDefined(applicationId) || !isDefined(flatApplication)) {
      throw new WorkspaceMigrationRunnerException({
        message: `Could not find application for application with universal identifier: ${applicationUniversalIdentifier}`,
        code: WorkspaceMigrationRunnerExceptionCode.APPLICATION_NOT_FOUND,
      });
    }

    const preallocatedIdByUniversalIdentifierByMetadataName =
      buildPreallocatedIdByUniversalIdentifierFromActions(actions);

    this.logger.perfTime('Runner', 'Transaction execution');

    let dispatched = false;

    const allMetadataEvents: MetadataEvent[] = [];
    const allAfterCommitSideEffects: AfterCommitSideEffect[] = [];

    const transactionStart = performance.now();
    let slowestActionMs = 0;
    let slowestActionLabel = 'n/a';
    let actionCount = 0;

    const searchFieldMetadatasByTsVectorFieldIdAccessor =
      createSearchFieldMetadatasByTsVectorFieldIdAccessor(
        () => allFlatEntityMaps.flatSearchFieldMetadataMaps,
      );

    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();
      await queryRunner.query(`SET LOCAL lock_timeout = '8s'`);

      if (protectedApply) {
        await acquireWorkspaceMetadataWriteLock(queryRunner, workspaceId);

        const workspace = await queryRunner.manager.findOne(WorkspaceEntity, {
          where: { id: workspaceId },
        });
        const rebind = source?.callerSource?.rebind;

        if (
          !source ||
          !workspace ||
          (rebind && workspace.defaultRoleId !== rebind.defaultRoleId)
        ) {
          throw new WorkspaceMigrationRefusal(
            'conflict',
            applicationUniversalIdentifier,
          );
        }

        const keys = [
          ...new Set([
            ...allFlatEntityMapsKeys,
            ...(source.callerSource ? ['flatRoleMaps' as const] : []),
            ...(rebind ? ['flatRoleTargetMaps' as const] : []),
            ...protectedNames.map(getMetadataFlatEntityMapsKey),
            ...(Object.keys(
              source.dependencyAllFlatEntityMaps ?? {},
            ) as (keyof AllFlatEntityMaps)[]),
            'flatObjectMetadataMaps',
            'flatFieldMetadataMaps',
            'flatObjectPermissionMaps',
            'flatApplicationMaps',
          ] as const),
        ];
        const committed = await this.workspaceCacheService.readCommittedMaps(
          queryRunner.manager,
          workspaceId,
          keys,
        );
        const changed = getChangedWorkspaceMigrationSource({
          actions,
          applicationUniversalIdentifier,
          committedMaps: committed,
          source,
        });

        if (
          changed ||
          committed.flatApplicationMaps.idByUniversalIdentifier[
            applicationUniversalIdentifier
          ] !== applicationId
        ) {
          throw new WorkspaceMigrationRefusal(
            'conflict',
            changed ?? applicationUniversalIdentifier,
          );
        }

        const dependency = await getWorkspaceMigrationRecordAccessDependency({
          actions,
          committedMaps: committed,
          queryRunner,
          workspaceId,
        });

        if (dependency) {
          throw new WorkspaceMigrationRefusal(
            'dependency',
            dependency.universalIdentifier,
          );
        }

        allFlatEntityMaps = committed;
        flatApplication = committed.flatApplicationMaps.byId[applicationId];
        if (!flatApplication) {
          throw new WorkspaceMigrationRefusal(
            'conflict',
            applicationUniversalIdentifier,
          );
        }
        if (rebind) {
          const updates = actions.filter(
            (action) =>
              action.metadataName === 'roleTarget' && action.type === 'update',
          );
          const firstDelete = actions.findIndex(
            (action) =>
              action.metadataName === 'role' && action.type === 'delete',
          );
          if (firstDelete < 0) {
            throw new WorkspaceMigrationRefusal(
              'conflict',
              rebind.defaultRoleId,
            );
          }
          const remaining = actions.filter(
            (action) => !updates.some((update) => update === action),
          );
          const insertion = remaining.findIndex(
            (action) =>
              action.metadataName === 'role' && action.type === 'delete',
          );
          actions.splice(
            0,
            actions.length,
            ...remaining.slice(0, insertion),
            ...updates,
            ...remaining.slice(insertion),
          );
        }
      }

      for (const action of actions) {
        dispatched = true;
        const actionStart = performance.now();
        const {
          partialOptimisticCache,
          metadataEvents,
          afterCommitSideEffects,
        } =
          await this.workspaceMigrationRunnerActionHandlerRegistry.executeActionHandler(
            {
              action,
              context: {
                flatApplication,
                action,
                allFlatEntityMaps,
                queryRunner,
                workspaceId,
                preallocatedIdByUniversalIdentifierByMetadataName,
                getSearchFieldMetadatasByTsVectorFieldId:
                  searchFieldMetadatasByTsVectorFieldIdAccessor.get,
              },
            },
          );

        const actionMs = performance.now() - actionStart;

        actionCount += 1;

        if (actionMs > slowestActionMs) {
          slowestActionMs = actionMs;
          slowestActionLabel = `${action.type}:${action.metadataName}`;
        }

        if (actionMs > 50) {
          this.logger.perf(
            `[install-perf] slow action ${action.type}:${action.metadataName} took ${actionMs.toFixed(1)}ms`,
            'Runner',
          );
        }

        allFlatEntityMaps = {
          ...allFlatEntityMaps,
          ...partialOptimisticCache,
        } as typeof allFlatEntityMaps;

        if (action.metadataName === 'searchFieldMetadata') {
          searchFieldMetadatasByTsVectorFieldIdAccessor.invalidate();
        }

        allMetadataEvents.push(...metadataEvents);
        allAfterCommitSideEffects.push(...afterCommitSideEffects);
      }

      const commitStart = performance.now();

      await queryRunner.commitTransaction();

      const commitMs = performance.now() - commitStart;
      const transactionMs = performance.now() - transactionStart;

      this.recordRunPhaseMetric({
        phase: 'action-execution',
        status: 'success',
        value: transactionMs - commitMs,
      });

      this.recordRunPhaseMetric({
        phase: 'commit',
        status: 'success',
        value: commitMs,
      });

      this.logger.perf(
        `[install-perf] Runner transaction summary: ${actionCount} actions, total transaction ${transactionMs.toFixed(1)}ms (commit ${commitMs.toFixed(1)}ms), slowest action ${slowestActionLabel} ${slowestActionMs.toFixed(1)}ms`,
        'Runner',
      );

      this.logger.perfTimeEnd('Runner', 'Transaction execution');
    } catch (error) {
      this.recordRunPhaseMetric({
        phase: 'action-execution',
        status: 'fail',
        value: performance.now() - transactionStart,
      });

      this.logger.error(
        `[install-perf] migration failed after ${actionCount} action(s): ${
          error instanceof Error ? error.message : String(error)
        }`,
        'Runner',
      );
      if (dispatched) {
        await this.logBlockingDbActivity();
      }

      if (queryRunner.isTransactionActive && !queryRunner.isReleased) {
        await queryRunner
          .rollbackTransaction()
          .catch((rollbackError) =>
            this.logger.error(
              `[install-perf] rollback failed: ${rollbackError.message}`,
              'Runner',
            ),
          );
      } else {
        this.logger.error(
          `[install-perf] skipping rollback (txnActive=${queryRunner.isTransactionActive} released=${queryRunner.isReleased})`,
          'Runner',
        );
      }

      if (!dispatched) {
        if (protectedApply && error?.code === '55P03') {
          throw new WorkspaceMigrationRefusal(
            'conflict',
            applicationUniversalIdentifier,
          );
        }

        throw error;
      }

      const invertedActions = [...actions].reverse();

      for (const invertedAction of invertedActions) {
        await this.workspaceMigrationRunnerActionHandlerRegistry.executeActionRollbackHandler(
          {
            action: invertedAction,
            context: {
              flatApplication,
              action: invertedAction,
              allFlatEntityMaps,
              workspaceId,
            },
          },
        );
      }

      try {
        await this.invalidateCache({
          allFlatEntityMapsKeys,
          workspaceId,
        });
      } catch (cacheError) {
        this.logger.error(
          `Cache invalidation failed after rollback: ${cacheError}`,
          'Runner',
        );
      }

      if (error instanceof WorkspaceMigrationRunnerException) {
        throw error;
      }

      throw new WorkspaceMigrationRunnerException({
        message: error.message,
        code: WorkspaceMigrationRunnerExceptionCode.INTERNAL_SERVER_ERROR,
        context: getFlatEntityMapsExceptionContext(error),
      });
    } finally {
      await queryRunner.release();
    }

    if (actions.length === 0) {
      return {
        allFlatEntityMaps,
        metadataEvents: [],
        hasSchemaMetadataChanged: false,
      };
    }

    const postCommitInvalidateStart = performance.now();

    try {
      await this.invalidateCache({
        allFlatEntityMapsKeys,
        workspaceId,
      });

      this.recordRunPhaseMetric({
        phase: 'cache-invalidation',
        status: 'success',
        value: performance.now() - postCommitInvalidateStart,
      });
    } catch (cacheError) {
      this.recordRunPhaseMetric({
        phase: 'cache-invalidation',
        status: 'fail',
        value: performance.now() - postCommitInvalidateStart,
      });

      this.logger.error(
        `Cache invalidation failed after committed transaction: ${cacheError}`,
        'Runner',
      );
    }

    const postCommitInvalidateMs =
      performance.now() - postCommitInvalidateStart;

    this.logger.perf(
      `[install-perf] Runner post-commit invalidateCache took ${postCommitInvalidateMs.toFixed(1)}ms for ${allFlatEntityMapsKeys.length} flat-maps keys`,
      'Runner',
    );

    const sideEffectResults = await Promise.allSettled(
      allAfterCommitSideEffects.map((sideEffect) =>
        Promise.resolve().then(() => sideEffect.run()),
      ),
    );

    sideEffectResults.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.warn(
          `After-commit side effect failed (${allAfterCommitSideEffects[index].description}): ${
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason)
          }`,
          'Runner',
        );
      }
    });

    const hasSchemaMetadataChanged =
      allFlatEntityMapsKeys.includes('flatObjectMetadataMaps') ||
      allFlatEntityMapsKeys.includes('flatFieldMetadataMaps');

    this.logger.perfTimeEnd('Runner', 'Total execution');

    return {
      allFlatEntityMaps,
      metadataEvents: allMetadataEvents,
      hasSchemaMetadataChanged,
    };
  };
}
