import { msg } from '@lingui/core/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import {
  MetadataReadability,
  type ObjectRecord,
  type ObjectsPermissions,
} from 'twenty-shared/types';
import {
  assertUnreachable,
  isDefined,
  isRecordOwnershipObjectEligible,
  isValidUuid,
} from 'twenty-shared/utils';
import {
  DeleteResult,
  In,
  InsertResult,
  IsNull,
  type ObjectLiteral,
  UpdateResult,
} from 'typeorm';

import { DatabaseEventAction } from 'src/engine/api/graphql/graphql-query-runner/enums/database-event-action';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { isRecordStockTrackedObject } from 'src/engine/core-modules/usage-limit/utils/is-record-stock-tracked-object.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  PermissionsException,
  PermissionsExceptionCode,
  PermissionsExceptionMessage,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import { FilesFieldSync } from 'src/engine/twenty-orm/field-operations/files-field-sync/files-field-sync';
import {
  type OperationType,
  validateOperationIsPermittedOrThrow,
} from 'src/engine/twenty-orm/repository/permissions.utils';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';
import { type InheritedReadabilityChildRecords } from 'src/engine/core-modules/record-share/types/inherited-readability-child-records.type';
import { type InheritedReadabilityChildrenParent } from 'src/engine/core-modules/record-share/types/inherited-readability-children-parent.type';
import { type InheritedReadabilityColumnParent } from 'src/engine/core-modules/record-share/types/inherited-readability-column-parent.type';
import { type InheritedReadabilityParent } from 'src/engine/core-modules/record-share/types/inherited-readability-parent.type';
import { type InheritedReadabilityParentLink } from 'src/engine/core-modules/record-share/types/inherited-readability-parent-link.type';
import {
  type RowAccessPolicy,
  type RowAccessPolicyEnvironment,
  type RowAccessPolicySubject,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { buildRowAccessPolicy } from 'src/engine/twenty-orm/utils/build-row-access-policy.util';
import {
  renderRowLevelPermissionFilterToSql,
  renderUpdatedRowPermissionFilter,
} from 'src/engine/twenty-orm/utils/independent-record-access/render-row-level-permission-filter-to-sql.util';
import { resolveRowLevelPermissionRecordFilter } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-row-level-permission-record-filter.util';
import {
  validateRecordsAgainstRLSFilter,
  validateRLSPredicatesForRecords,
} from 'src/engine/twenty-orm/utils/independent-record-access/validate-rls-predicates-for-records.util';
import { isObjectOperationPermitted } from 'src/engine/twenty-orm/utils/is-object-operation-permitted.util';
import { formatData } from 'src/engine/twenty-orm/utils/format-data.util';
import { formatResult } from 'src/engine/twenty-orm/utils/format-result.util';
import { formatTwentyOrmEventToDatabaseBatchEvent } from 'src/engine/twenty-orm/utils/format-twenty-orm-event-to-database-batch-event.util';
import {
  getUpdateEventRecords,
  mergeRecordsWithUpdateValues,
} from 'src/engine/twenty-orm/utils/merge-records-with-update-values.util';
import { isChildRecordBoundAtDeletion } from 'src/engine/twenty-orm/utils/is-child-record-bound-at-deletion.util';
import { isOwningApplicationAuthContext } from 'src/engine/twenty-orm/utils/is-owning-application-auth-context.util';
import { resolvePrincipalIdsFromAuthContext } from 'src/engine/twenty-orm/utils/resolve-principal-ids-from-auth-context.util';
import { resolveInheritedReadabilityChildLinks } from 'src/engine/core-modules/record-share/utils/resolve-inherited-readability-child-links.util';
import { resolveInheritedReadabilityParents } from 'src/engine/core-modules/record-share/utils/resolve-inherited-readability-parents.util';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { type QueryExecutor } from 'src/engine/twenty-orm/executor/types/query-executor.type';
import {
  buildInsertStatement,
  type InsertRowValue,
} from 'src/engine/twenty-orm/sql/utils/build-insert-statement.util';
import { type MutationKind } from 'src/engine/twenty-orm/sql/utils/build-mutation-statement.util';
import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import {
  applyFindOptionsToQueryBuilder,
  normalizeFindOptionsRelations,
  splitFindOptionsOrder,
  type WorkspaceFindOptionsRelations,
  type WorkspaceFindOptions,
} from 'src/engine/twenty-orm/query-builder/utils/apply-find-options.util';
import {
  applyMutationCriteriaToQueryBuilder,
  type MutationCriteria,
} from 'src/engine/twenty-orm/query-builder/utils/apply-mutation-criteria.util';
import {
  type ObjectWhereLike,
  type OrderByConditionLike,
} from 'src/engine/twenty-orm/query-builder/types/query-builder.type';
import {
  attachToManyRelationToRecords,
  attachToOneRelationToRecords,
  collectForeignKeys,
  collectRecordIds,
} from 'src/engine/twenty-orm/repository/utils/attach-relations.util';
import {
  matchEntitiesForUpsert,
  partitionEntitiesForSave,
} from 'src/engine/twenty-orm/repository/utils/resolve-save-and-upsert.util';
import {
  getUpdateEventColumnsToReturn,
  mergeReturnedUpdateTimestamps,
} from 'src/engine/twenty-orm/repository/utils/update-event-records.util';
import {
  hasRecordOwnershipWritePermission,
  resolveRecordOwnershipFields,
} from 'src/engine/twenty-orm/repository/utils/resolve-record-ownership-fields.util';
import {
  DEPENDENT_OWNERSHIP_TRANSFER_SETTING,
  resolveDependentOwnershipTransfer,
} from 'src/engine/twenty-orm/repository/utils/resolve-dependent-ownership-transfer.util';
import { normalizeRecordOwnershipTargetIds } from 'src/engine/twenty-orm/repository/utils/resolve-record-ownership-target-ids.util';
import { WorkspaceSelectQueryBuilder } from 'src/engine/twenty-orm/query-builder/workspace-select-query-builder';
import { compileNamedParameters } from 'src/engine/twenty-orm/sql/utils/compile-named-parameters.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
import { serializeJsonbWriteValue } from 'src/engine/twenty-orm/sql/utils/serialize-jsonb-write-value.util';
import {
  type WorkspaceRelationShape,
  type WorkspaceTableShape,
} from 'src/engine/twenty-orm/table-shape/types/workspace-table-shape.type';

function throwRecordAccessDenied(): never {
  throw new PermissionsException(
    PermissionsExceptionMessage.PERMISSION_DENIED,
    PermissionsExceptionCode.PERMISSION_DENIED,
  );
}

const ALWAYS_FALSE_CONDITION = '1=0';
const MUTATION_EVENT_ACTIONS_BY_KIND: Record<
  MutationKind,
  DatabaseEventAction[]
> = {
  delete: [DatabaseEventAction.DESTROYED],
  restore: [DatabaseEventAction.RESTORED],
  'soft-delete': [DatabaseEventAction.DELETED],
  update: [DatabaseEventAction.UPDATED, DatabaseEventAction.UPSERTED],
};

type WorkspaceRepositoryOptions<TEntity extends ObjectLiteral> = {
  tableShape: WorkspaceTableShape;
  flatObjectMetadata: FlatObjectMetadata;
  internalContext: WorkspaceInternalContext;
  authContext: WorkspaceAuthContext;
  executor: QueryExecutor;
  objectRecordsPermissions: ObjectsPermissions;
  shouldBypassPermissionChecks: boolean;
  // Suppresses the CREATED/UPDATED/DELETED database events this repository
  // would otherwise emit, and with them the snapshot SELECT that reads every
  // written row back to build the event payload. Only for bulk system writes
  // whose rows no subscriber cares about (campaign materialisation, backfills):
  // webhooks, workflow triggers and timeline activities will NOT fire.
  shouldSkipEventEmission: boolean;
  tableShapeByObjectMetadataId: (
    objectMetadataId: string,
  ) => WorkspaceTableShape;
  flatObjectMetadataByObjectMetadataId: (
    objectMetadataId: string,
  ) => FlatObjectMetadata;
  getRepositoryForObjectMetadataId: <
    Entity extends ObjectLiteral = ObjectRecord,
  >(
    objectMetadataId: string,
  ) => WorkspaceRepository<Entity>;
  isTransactional: boolean;
  runInNewTransaction: <T>(
    work: (transactionalRepository: WorkspaceRepository<TEntity>) => Promise<T>,
  ) => Promise<T>;
};

export class WorkspaceRepository<TEntity extends ObjectLiteral = ObjectRecord> {
  readonly objectRecordsPermissions: ObjectsPermissions;

  private readonly options: WorkspaceRepositoryOptions<TEntity>;

  private _filesFieldSync?: FilesFieldSync;

  private ownershipFields?: ReturnType<
    typeof resolveRecordOwnershipFields
  > | null;

  constructor(options: WorkspaceRepositoryOptions<TEntity>) {
    this.options = options;
    this.objectRecordsPermissions = options.objectRecordsPermissions;
  }

  private get recordOwnershipFields() {
    if (this.ownershipFields === undefined) {
      this.ownershipFields =
        resolveRecordOwnershipFields(
          this.options.flatObjectMetadata,
          this.options.internalContext,
        ) ?? null;
    }

    return this.ownershipFields;
  }

  private getOwnershipWriteFieldIds(
    records: Record<string, unknown>[],
    isBulkUpdate: boolean,
  ): string[] {
    const fields = this.recordOwnershipFields;

    if (!isDefined(fields)) {
      return [];
    }

    const ids = [];

    if (records.some((record) => record[fields.role.name] !== undefined)) {
      ids.push(fields.role.id);
    }

    const member = fields.member;
    const memberColumn = member?.settings?.joinColumnName;

    if (
      isBulkUpdate &&
      isDefined(member) &&
      isDefined(memberColumn) &&
      records.some(
        (record) =>
          record[memberColumn] !== undefined ||
          record[member.name] !== undefined,
      )
    ) {
      ids.push(member.id);
    }

    return ids;
  }

  private assertOwnershipWritePermission(fieldIds: string[]): void {
    if (
      fieldIds.length > 0 &&
      !(
        this.options.shouldBypassPermissionChecks &&
        this.options.authContext.type === 'system'
      ) &&
      (!isRecordOwnershipObjectEligible(this.options.flatObjectMetadata) ||
        this.recordOwnershipFields?.role.isActive !== true ||
        !hasRecordOwnershipWritePermission(
          this.objectRecordsPermissions[this.options.flatObjectMetadata.id],
          fieldIds,
        ))
    ) {
      throwRecordAccessDenied();
    }
  }

  private async validateOwnershipRoleIds(
    records: Record<string, unknown>[],
  ): Promise<void> {
    const roleField = this.recordOwnershipFields?.role;

    if (!isDefined(roleField)) {
      return;
    }

    const roleIds = new Set<string>();

    for (const record of records) {
      const roleId = record[roleField.name];

      if (roleId === undefined || roleId === null) {
        continue;
      }

      if (typeof roleId !== 'string' || !isValidUuid(roleId)) {
        throwRecordAccessDenied();
      }

      roleIds.add(roleId.toLowerCase());
    }

    if (roleIds.size === 0) {
      return;
    }

    // A role can be deleted, so validate and hold its native row in the same
    // transaction as the record write. RoleEntity uses hard deletes.
    const rows = await this.executeRaw<{ id: string }>(
      `SELECT "id" FROM core."role"
       WHERE "workspaceId" = :workspaceId AND "id" IN (:...roleIds)
       ORDER BY "id" FOR KEY SHARE`,
      {
        workspaceId: this.options.internalContext.workspaceId,
        roleIds: [...roleIds],
      },
    );

    if (rows.length !== roleIds.size) {
      throwRecordAccessDenied();
    }
  }

  private get filesFieldSync(): FilesFieldSync {
    return (this._filesFieldSync ??= new FilesFieldSync(
      this.options.internalContext,
    ));
  }

  async executeRaw<T extends Record<string, unknown>>(
    sql: string,
    parameters: Record<string, unknown>,
  ): Promise<T[]> {
    const compiled = compileNamedParameters(sql, parameters);

    return this.options.executor.execute(compiled) as Promise<T[]>;
  }

  createQueryBuilder(alias?: string): WorkspaceSelectQueryBuilder {
    return this.buildQueryBuilder(alias);
  }

  private buildQueryBuilder(
    alias?: string,
    ownershipWriteValidated = false,
  ): WorkspaceSelectQueryBuilder {
    return new WorkspaceSelectQueryBuilder(
      alias ?? this.options.tableShape.nameSingular,
      {
        tableShape: this.options.tableShape,
        executor: this.options.executor,
        objectRecordsPermissions: this.options.objectRecordsPermissions,
        tableShapeByObjectMetadataId: this.options.tableShapeByObjectMetadataId,
        onBeforeExecute: (queryBuilder) => this.onBeforeExecute(queryBuilder),
        validateUpdate: (record) => {
          if (
            !ownershipWriteValidated &&
            this.getOwnershipWriteFieldIds([record], false).length > 0
          ) {
            throwRecordAccessDenied();
          }
        },
        formatResult: (records) => this.formatResult(records),
      },
    );
  }

  formatResult<T>(records: unknown): T {
    return formatResult<T>(
      records,
      this.options.flatObjectMetadata,
      this.options.internalContext.flatObjectMetadataMaps,
      this.options.internalContext.flatFieldMetadataMaps,
    );
  }

  // TypeORM drops undefined properties before it validates or writes anything;
  // strip them here so they neither throw on an unknown field nor bind as NULL
  private formatWriteData(
    data: Partial<ObjectRecord>,
  ): Record<string, unknown> {
    const definedData = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );

    return formatData(
      definedData,
      this.options.flatObjectMetadata,
      this.options.internalContext.flatFieldMetadataMaps,
    );
  }

  applyWriteRowLevelPermissions(
    queryBuilder: WorkspaceSelectQueryBuilder,
    kind: MutationKind,
  ): void {
    this.applyRowLevelPermissionPredicates(queryBuilder, kind);
  }

  getInternalContext(): WorkspaceInternalContext {
    return this.options.internalContext;
  }

  get internalContext(): WorkspaceInternalContext {
    return this.options.internalContext;
  }

  getRepositoryForObjectMetadataId<Entity extends ObjectLiteral = ObjectRecord>(
    objectMetadataId: string,
  ): WorkspaceRepository<Entity> {
    return this.options.getRepositoryForObjectMetadataId<Entity>(
      objectMetadataId,
    );
  }

  async find(options?: WorkspaceFindOptions): Promise<TEntity[]> {
    const records = await applyFindOptionsToQueryBuilder(
      this.createQueryBuilder(),
      options,
    ).getMany<ObjectRecord>();

    if (isDefined(options?.relations)) {
      await this.loadRelations(
        records,
        normalizeFindOptionsRelations(options.relations),
        options.withDeleted ?? false,
        splitFindOptionsOrder(this.options.tableShape, options.order)
          .orderByRelationFieldName,
      );
    }

    return records as unknown as TEntity[];
  }

  async findBy(where: ObjectWhereLike | ObjectWhereLike[]): Promise<TEntity[]> {
    return this.find({ where });
  }

  async findAndCount(
    options?: WorkspaceFindOptions,
  ): Promise<[TEntity[], number]> {
    const records = await this.find(options);
    const totalCount = await this.count(options);

    return [records, totalCount];
  }

  async findAndCountBy(
    where: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<[TEntity[], number]> {
    return this.findAndCount({ where });
  }

  async findOne(options?: WorkspaceFindOptions): Promise<TEntity | null> {
    if (!isDefined(options?.where)) {
      throw new TwentyOrmException(
        'findOne requires a "where" condition',
        TwentyOrmExceptionCode.INVALID_PARAMETER,
      );
    }

    const record = await applyFindOptionsToQueryBuilder(
      this.createQueryBuilder(),
      options,
    ).getOne<ObjectRecord>();

    if (isDefined(record) && isDefined(options?.relations)) {
      await this.loadRelations(
        [record],
        normalizeFindOptionsRelations(options.relations),
        options.withDeleted ?? false,
        splitFindOptionsOrder(this.options.tableShape, options.order)
          .orderByRelationFieldName,
      );
    }

    return record as unknown as TEntity | null;
  }

  async findOneBy(
    where: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<TEntity | null> {
    return this.findOne({ where });
  }

  async findOneOrFail(options?: WorkspaceFindOptions): Promise<TEntity> {
    const record = await this.findOne(options);

    if (!isDefined(record)) {
      throw new TwentyOrmException(
        `No "${this.options.tableShape.nameSingular}" record matches the given criteria`,
        TwentyOrmExceptionCode.ENTITY_NOT_FOUND,
      );
    }

    return record;
  }

  async findOneByOrFail(
    where: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<TEntity> {
    return this.findOneOrFail({ where });
  }

  async count(options?: WorkspaceFindOptions): Promise<number> {
    return applyFindOptionsToQueryBuilder(
      this.createQueryBuilder(),
      options,
    ).getCount();
  }

  async countBy(where: ObjectWhereLike | ObjectWhereLike[]): Promise<number> {
    return this.count({ where });
  }

  async exists(options?: WorkspaceFindOptions): Promise<boolean> {
    const queryBuilder = applyFindOptionsToQueryBuilder(
      this.createQueryBuilder(),
      {
        where: options?.where,
        withDeleted: options?.withDeleted,
      },
    );

    queryBuilder.select(['id']);

    return isDefined(await queryBuilder.getRawOne());
  }

  async existsBy(where: ObjectWhereLike | ObjectWhereLike[]): Promise<boolean> {
    return this.exists({ where });
  }

  async minimum(
    columnName: string,
    where?: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<number | null> {
    return this.aggregate('MIN', columnName, where);
  }

  async maximum(
    columnName: string,
    where?: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<number | null> {
    return this.aggregate('MAX', columnName, where);
  }

  async sum(
    columnName: string,
    where?: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<number | null> {
    return this.aggregate('SUM', columnName, where);
  }

  async average(
    columnName: string,
    where?: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<number | null> {
    return this.aggregate('AVG', columnName, where);
  }

  private async aggregate(
    sqlFunction: 'MIN' | 'MAX' | 'SUM' | 'AVG',
    columnName: string,
    where?: ObjectWhereLike | ObjectWhereLike[],
  ): Promise<number | null> {
    if (
      !isDefined(this.options.tableShape.columnShapeByColumnName[columnName])
    ) {
      throw new TwentyOrmException(
        `Column "${columnName}" does not exist on "${this.options.tableShape.nameSingular}"`,
        TwentyOrmExceptionCode.UNKNOWN_COLUMN,
      );
    }

    const queryBuilder = applyFindOptionsToQueryBuilder(
      this.createQueryBuilder(),
      isDefined(where) ? { where } : undefined,
    );

    queryBuilder.select([]);
    queryBuilder.addSelect(
      `${sqlFunction}(${escapeIdentifier(
        this.options.tableShape.nameSingular,
      )}.${escapeIdentifier(columnName)})`,
      'value',
    );

    const row = await queryBuilder.getRawOne<{
      value: string | number | null;
    }>();

    return isDefined(row?.value) ? Number(row.value) : null;
  }

  private async loadRelations(
    records: ObjectRecord[],
    relations: WorkspaceFindOptionsRelations,
    withDeleted: boolean,
    orderByRelationFieldName: Record<string, OrderByConditionLike> = {},
  ): Promise<void> {
    if (records.length === 0) {
      return;
    }

    for (const [fieldName, nested] of Object.entries(relations)) {
      if (nested === false) {
        continue;
      }

      const relationShape =
        this.options.tableShape.relationShapeByFieldName[fieldName];

      if (!isDefined(relationShape)) {
        throw new TwentyOrmException(
          `Relation "${fieldName}" does not exist on "${this.options.tableShape.nameSingular}"`,
          TwentyOrmExceptionCode.UNKNOWN_RELATION,
        );
      }

      const nestedRelations = typeof nested === 'object' ? nested : undefined;
      const targetRepository = this.options.getRepositoryForObjectMetadataId(
        relationShape.targetObjectMetadataId,
      );

      if (relationShape.relationType === RelationType.MANY_TO_ONE) {
        await this.attachToOneRelation({
          records,
          fieldName,
          joinColumnName: relationShape.joinColumnName,
          targetRepository,
          nestedRelations,
        });
      } else if (relationShape.relationType === RelationType.ONE_TO_MANY) {
        await this.attachToManyRelation({
          records,
          fieldName,
          relationShape,
          targetRepository,
          nestedRelations,
          withDeleted,
          order: orderByRelationFieldName[fieldName],
        });
      } else {
        throw new TwentyOrmException(
          `Loading "${relationShape.relationType}" relations through find is not supported yet`,
          TwentyOrmExceptionCode.UNSUPPORTED_OPERATION,
        );
      }
    }
  }

  private async attachToOneRelation({
    records,
    fieldName,
    joinColumnName,
    targetRepository,
    nestedRelations,
  }: {
    records: ObjectRecord[];
    fieldName: string;
    joinColumnName?: string;
    targetRepository: WorkspaceRepository;
    nestedRelations?: WorkspaceFindOptionsRelations;
  }): Promise<void> {
    if (!isDefined(joinColumnName)) {
      throw new TwentyOrmException(
        `Relation "${fieldName}" has no join column to resolve`,
        TwentyOrmExceptionCode.UNKNOWN_RELATION,
      );
    }

    const foreignKeys = collectForeignKeys(records, joinColumnName);

    const targets =
      foreignKeys.length > 0
        ? await targetRepository.find({
            where: { id: In(foreignKeys) },
            withDeleted: true,
            relations: nestedRelations,
          })
        : [];

    attachToOneRelationToRecords({
      records,
      fieldName,
      joinColumnName,
      targets,
    });
  }

  private async attachToManyRelation({
    records,
    fieldName,
    relationShape,
    targetRepository,
    nestedRelations,
    withDeleted,
    order,
  }: {
    records: ObjectRecord[];
    fieldName: string;
    relationShape: WorkspaceRelationShape;
    targetRepository: WorkspaceRepository;
    nestedRelations?: WorkspaceFindOptionsRelations;
    withDeleted: boolean;
    order?: OrderByConditionLike;
  }): Promise<void> {
    const inverseForeignKeyColumnName =
      this.resolveInverseForeignKeyColumnName(relationShape);

    const parentIds = collectRecordIds(records);

    const children =
      parentIds.length > 0
        ? await targetRepository.find({
            where: { [inverseForeignKeyColumnName]: In(parentIds) },
            relations: nestedRelations,
            withDeleted,
            order,
          })
        : [];

    attachToManyRelationToRecords({
      records,
      fieldName,
      inverseForeignKeyColumnName,
      children,
    });
  }

  private resolveInverseForeignKeyColumnName(
    relationShape: WorkspaceRelationShape,
  ): string {
    const targetTableShape = this.options.tableShapeByObjectMetadataId(
      relationShape.targetObjectMetadataId,
    );

    const inverseRelationShape = Object.values(
      targetTableShape.relationShapeByFieldName,
    ).find(
      (candidate) =>
        candidate.fieldMetadataId === relationShape.targetFieldMetadataId,
    );

    if (!isDefined(inverseRelationShape?.joinColumnName)) {
      throw new TwentyOrmException(
        `Could not resolve the inverse foreign key for a to-many relation on "${this.options.tableShape.nameSingular}"`,
        TwentyOrmExceptionCode.UNKNOWN_RELATION,
      );
    }

    return inverseRelationShape.joinColumnName;
  }

  async insert(
    entityOrEntities: Partial<ObjectRecord> | Partial<ObjectRecord>[],
    options?: { onConflictDoNothing?: boolean },
  ): Promise<InsertResult> {
    const records = Array.isArray(entityOrEntities)
      ? entityOrEntities
      : [entityOrEntities];

    const { identifiers, generatedMaps, raw } = await this.runInsert({
      records,
      columnsToReturn: this.options.shouldBypassPermissionChecks
        ? Object.keys(this.options.tableShape.columnShapeByColumnName)
        : ['id'],
      onConflictDoNothing: options?.onConflictDoNothing,
    });

    const insertResult = new InsertResult();

    insertResult.identifiers = identifiers;
    insertResult.generatedMaps = generatedMaps;
    insertResult.raw = raw;

    return insertResult;
  }

  async update(
    criteria: MutationCriteria,
    partialEntity: Partial<ObjectRecord>,
  ): Promise<UpdateResult> {
    const singleId =
      typeof criteria === 'string'
        ? criteria
        : !Array.isArray(criteria) && typeof criteria.id === 'string'
          ? criteria.id
          : undefined;
    const ownershipTargetIds = isDefined(singleId)
      ? [singleId]
      : Array.isArray(criteria) && criteria.every(isNonEmptyString)
        ? criteria
        : undefined;
    const records = await this.runMutation({
      selectQueryBuilder: applyMutationCriteriaToQueryBuilder(
        this.createQueryBuilder(),
        criteria,
      ),
      rowLevelPermissionsApplied: false,
      kind: 'update',
      columnsToReturn: ['id'],
      data: partialEntity,
      ownershipTargetIds,
      isBulkUpdate: !isDefined(singleId),
    });

    return this.buildUpdateResult(records);
  }

  async updateMany(
    inputs: { criteria: string; partialEntity: Partial<ObjectRecord> }[],
  ): Promise<UpdateResult> {
    if (inputs.length > QUERY_MAX_RECORDS) {
      throw new TwentyOrmException(
        `Cannot update more than ${QUERY_MAX_RECORDS} records at once`,
        TwentyOrmExceptionCode.TOO_MANY_RECORDS_TO_UPDATE,
        {
          userFriendlyMessage: msg`You can only update up to ${QUERY_MAX_RECORDS} records at once.`,
        },
      );
    }

    const { generatedMaps, raw } = await this.runBatchUpdate({
      inputs: inputs.map((input) => ({
        id: input.criteria,
        data: input.partialEntity,
      })),
      columnsToReturn: ['id'],
      isBulkUpdate: true,
    });

    const updateResult = new UpdateResult();

    updateResult.raw = raw;
    updateResult.affected = raw.length;
    updateResult.generatedMaps = generatedMaps;

    return updateResult;
  }

  async delete(criteria: MutationCriteria): Promise<DeleteResult> {
    const records = await this.runMutation({
      selectQueryBuilder: applyMutationCriteriaToQueryBuilder(
        this.createQueryBuilder(),
        criteria,
      ),
      rowLevelPermissionsApplied: false,
      kind: 'delete',
      columnsToReturn: ['id'],
    });

    const deleteResult = new DeleteResult();

    deleteResult.raw = records;
    deleteResult.affected = records.length;

    return deleteResult;
  }

  async softDelete(criteria: MutationCriteria): Promise<UpdateResult> {
    const records = await this.runMutation({
      selectQueryBuilder: applyMutationCriteriaToQueryBuilder(
        this.createQueryBuilder(),
        criteria,
      ),
      rowLevelPermissionsApplied: false,
      kind: 'soft-delete',
      columnsToReturn: ['id'],
    });

    return this.buildUpdateResult(records);
  }

  async restore(criteria: MutationCriteria): Promise<UpdateResult> {
    const records = await this.runMutation({
      selectQueryBuilder: applyMutationCriteriaToQueryBuilder(
        this.createQueryBuilder(),
        criteria,
      ),
      rowLevelPermissionsApplied: false,
      kind: 'restore',
      columnsToReturn: ['id'],
    });

    return this.buildUpdateResult(records);
  }

  private buildUpdateResult(records: ObjectRecord[]): UpdateResult {
    const updateResult = new UpdateResult();

    updateResult.raw = records;
    updateResult.affected = records.length;
    updateResult.generatedMaps = records;

    return updateResult;
  }

  private runAtomically<T>(
    work: (repository: WorkspaceRepository<TEntity>) => Promise<T>,
  ): Promise<T> {
    return this.options.isTransactional
      ? work(this)
      : this.options.runInNewTransaction(work);
  }

  private async findExistingIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set<string>();
    }

    const { schemaName, tableName } = this.options.tableShape;
    const rows = await this.executeRaw<{ id: string }>(
      `SELECT "id" FROM ${escapeIdentifier(schemaName)}.${escapeIdentifier(
        tableName,
      )} WHERE "id" IN (:...ids)`,
      { ids },
    );

    return new Set(rows.map((row) => row.id));
  }

  async save(
    entityOrEntities: Partial<ObjectRecord> | Partial<ObjectRecord>[],
  ): Promise<TEntity[]> {
    const entities = Array.isArray(entityOrEntities)
      ? entityOrEntities
      : [entityOrEntities];

    this.assertNoNestedRelationObjects(entities);

    if (entities.length === 0) {
      return [];
    }

    return this.runAtomically(async (repository) => {
      const existingIds = await repository.findExistingIds(
        entities.map((entity) => entity.id).filter(isNonEmptyString),
      );

      const { toUpdate, toInsert } = partitionEntitiesForSave(
        entities,
        existingIds,
      );

      if (toUpdate.length > 0) {
        await repository.runBatchUpdate({
          inputs: toUpdate.flatMap((entity) =>
            isNonEmptyString(entity.id)
              ? [{ id: entity.id, data: entity }]
              : [],
          ),
          columnsToReturn: ['id'],
        });
      }

      const insertedIds =
        toInsert.length > 0
          ? (
              await repository.runInsert({
                records: toInsert,
                columnsToReturn: ['id'],
              })
            ).identifiers.map((identifier) => identifier.id)
          : [];

      const savedIds = [
        ...toUpdate.map((entity) => entity.id).filter(isNonEmptyString),
        ...insertedIds.filter(isNonEmptyString),
      ];

      const savedById = new Map(
        savedIds.length > 0
          ? (
              await repository.find({
                where: { id: In(savedIds) },
                withDeleted: true,
              })
            ).map((record) => [record.id, record])
          : [],
      );

      let insertCursor = 0;

      return entities.flatMap((entity) => {
        const savedId =
          isNonEmptyString(entity.id) && existingIds.has(entity.id)
            ? entity.id
            : insertedIds[insertCursor++];
        const record = isNonEmptyString(savedId)
          ? savedById.get(savedId)
          : undefined;

        return isDefined(record) ? [record] : [];
      }) as unknown as TEntity[];
    });
  }

  async upsert(
    entityOrEntities: Partial<ObjectRecord> | Partial<ObjectRecord>[],
    conflictPathsOrOptions: string[] | { conflictPaths: string[] },
  ): Promise<InsertResult> {
    const entities = Array.isArray(entityOrEntities)
      ? entityOrEntities
      : [entityOrEntities];

    this.assertNoNestedRelationObjects(entities);

    const conflictPaths = Array.isArray(conflictPathsOrOptions)
      ? conflictPathsOrOptions
      : conflictPathsOrOptions.conflictPaths;

    if (conflictPaths.length === 0) {
      throw new TwentyOrmException(
        'upsert requires at least one conflict path',
        TwentyOrmExceptionCode.INVALID_PARAMETER,
      );
    }

    if (entities.length === 0) {
      return new InsertResult();
    }

    return this.runAtomically(async (repository) => {
      const conflictWhere = entities.map((entity) =>
        Object.fromEntries(
          conflictPaths.map((path) => [path, entity[path] ?? null]),
        ),
      );

      const existingRecords = await applyFindOptionsToQueryBuilder(
        repository.buildBypassingEventSelectQueryBuilder(
          repository.options.tableShape.nameSingular,
        ),
        { where: conflictWhere, withDeleted: true },
      ).getMany<ObjectRecord>();

      const { toUpdate, toInsert } = matchEntitiesForUpsert(
        entities,
        existingRecords,
        conflictPaths,
      );

      const emptyOutcome = { identifiers: [], generatedMaps: [], raw: [] };

      const updateOutcome =
        toUpdate.length > 0
          ? await repository.runBatchUpdate({
              inputs: toUpdate.map((match) => ({
                id: match.id,
                data: match.entity,
              })),
              columnsToReturn: ['id'],
            })
          : emptyOutcome;

      const insertOutcome =
        toInsert.length > 0
          ? await repository.runInsert({
              records: toInsert,
              columnsToReturn: ['id'],
            })
          : emptyOutcome;

      const insertResult = new InsertResult();

      insertResult.identifiers = [
        ...updateOutcome.identifiers,
        ...insertOutcome.identifiers,
      ];
      insertResult.generatedMaps = [
        ...updateOutcome.generatedMaps,
        ...insertOutcome.generatedMaps,
      ];
      insertResult.raw = [...updateOutcome.raw, ...insertOutcome.raw];

      return insertResult;
    });
  }

  private assertNoNestedRelationObjects(
    entities: Partial<ObjectRecord>[],
  ): void {
    for (const entity of entities) {
      for (const key of Object.keys(entity)) {
        const value = entity[key];

        if (
          isDefined(this.options.tableShape.relationShapeByFieldName[key]) &&
          typeof value === 'object' &&
          value !== null
        ) {
          throw new TwentyOrmException(
            `Writing nested relation "${key}" through the ORM v2 repository is not supported yet`,
            TwentyOrmExceptionCode.UNSUPPORTED_OPERATION,
          );
        }
      }
    }
  }

  async runInsert({
    records,
    columnsToReturn,
    onConflictDoNothing,
  }: {
    records: Partial<ObjectRecord>[];
    columnsToReturn: string[];
    onConflictDoNothing?: boolean;
  }): Promise<{
    identifiers: { id: string }[];
    generatedMaps: ObjectRecord[];
    raw: ObjectRecord[];
  }> {
    if (records.length === 0) {
      return { identifiers: [], generatedMaps: [], raw: [] };
    }

    const ownershipFieldIds = this.getOwnershipWriteFieldIds(records, false);

    this.assertOwnershipWritePermission(ownershipFieldIds);

    if (ownershipFieldIds.length > 0 && !this.options.isTransactional) {
      return this.runAtomically((repository) =>
        repository.runInsert({ records, columnsToReturn, onConflictDoNothing }),
      );
    }

    const filesFieldDiff =
      this.filesFieldSync.computeFilesFieldDiffBeforeInsert(
        records,
        this.options.tableShape.nameSingular,
      );

    let filesFieldFileIds = null;
    let recordsToInsert = records;

    if (isDefined(filesFieldDiff)) {
      const enriched = await this.filesFieldSync.enrichFilesFields({
        entities: records,
        filesFieldDiffByEntityIndex: filesFieldDiff,
        workspaceId: this.options.internalContext.workspaceId,
        target: this.options.tableShape.nameSingular,
      });

      filesFieldFileIds = enriched.fileIds;
      recordsToInsert = enriched.entities as Partial<ObjectRecord>[];
    }

    const { columnNames, rows, parameters, insertedColumns, formattedRecords } =
      this.buildInsertRows(recordsToInsert);

    this.validateWriteIsPermitted({
      operationType: 'insert',
      columnsToReturn,
      updatedColumns: insertedColumns,
    });

    if (ownershipFieldIds.length > 0) {
      await this.validateOwnershipRoleIds(formattedRecords);
    }

    this.validateRLSPredicatesForWrittenRecords(formattedRecords);

    await this.validateInheritedParentsAreWritableOrThrow({
      writtenRecords: formattedRecords,
      affectedRecords: formattedRecords,
    });

    await this.assertRecordStockAvailable(recordsToInsert.length);

    const sql = buildInsertStatement({
      tableShape: this.options.tableShape,
      columnNames,
      rows,
      returningColumns: columnsToReturn,
      onConflictDoNothing,
    });

    const rawRows = await this.executeRaw<ObjectRecord>(sql, parameters);

    await this.acquireRecordStock(rawRows.length);

    if (isDefined(filesFieldFileIds)) {
      await this.filesFieldSync.updateFileEntityRecords(filesFieldFileIds);
    }

    const generatedMaps = this.formatResult<ObjectRecord[]>(rawRows);
    const insertedIds = rawRows.map((row) => row.id).filter(isNonEmptyString);

    await this.emitCreateEvents(insertedIds);

    return {
      identifiers: insertedIds.map((id) => ({ id })),
      generatedMaps,
      raw: rawRows,
    };
  }

  async runBatchUpdate({
    inputs,
    columnsToReturn,
    isBulkUpdate = inputs.length > 1,
  }: {
    inputs: { id: string; data: Partial<ObjectRecord> }[];
    columnsToReturn: string[];
    isBulkUpdate?: boolean;
  }): Promise<{
    identifiers: { id: string }[];
    generatedMaps: ObjectRecord[];
    raw: ObjectRecord[];
  }> {
    if (inputs.length === 0) {
      return { identifiers: [], generatedMaps: [], raw: [] };
    }

    const root = this.options.flatObjectMetadata;
    const { rootFilter, subject: batchSubject } = this.resolveUpdatePolicy();

    const ownershipFieldIds = this.getOwnershipWriteFieldIds(
      inputs.map(({ data }) => data),
      isBulkUpdate,
    );
    const isOwnershipUpdate = ownershipFieldIds.length > 0;
    const requireCompleteMatch = isOwnershipUpdate || isDefined(rootFilter);

    this.assertOwnershipWritePermission(ownershipFieldIds);

    if (
      isOwnershipUpdate &&
      !isDefined(normalizeRecordOwnershipTargetIds(inputs.map(({ id }) => id)))
    ) {
      throwRecordAccessDenied();
    }

    if (!this.options.isTransactional && requireCompleteMatch) {
      return this.runAtomically((repository) =>
        repository.runBatchUpdate({ inputs, columnsToReturn, isBulkUpdate }),
      );
    }

    const writableRecordIds = await this.resolveWritableRecordIds({
      ids: inputs.map((input) => input.id),
      operationType: 'update',
      subject: batchSubject,
    });
    const writableInputs = inputs.filter((input) =>
      writableRecordIds.has(input.id),
    );

    if (requireCompleteMatch && writableInputs.length !== inputs.length) {
      throwRecordAccessDenied();
    }

    const recordsBefore: ObjectRecord[] = [];
    const recordsAfter: ObjectRecord[] = [];
    const generatedMaps: ObjectRecord[] = [];
    const updateEventColumnsToReturn = getUpdateEventColumnsToReturn(
      columnsToReturn,
      this.options.tableShape,
    );

    const rawBeforeByInputIndex: ObjectRecord[][] = [];
    const existingRecordsMapById: Record<string, ObjectRecord> = {};

    for (const input of writableInputs) {
      const rawBefore = await this.buildIdsEventSnapshotQueryBuilder([
        input.id,
      ]).getMany<ObjectRecord>({ noFormatting: true });

      if (
        requireCompleteMatch &&
        (rawBefore.length !== 1 ||
          (isOwnershipUpdate && isDefined(rawBefore[0].deletedAt)))
      ) {
        throwRecordAccessDenied();
      }

      rawBeforeByInputIndex.push(rawBefore);

      for (const formattedRecord of this.formatResult<ObjectRecord[]>(
        rawBefore,
      )) {
        if (isDefined(formattedRecord.id)) {
          existingRecordsMapById[formattedRecord.id] = formattedRecord;
        }
      }
    }

    let dataByInputIndex = writableInputs.map((input) => input.data);
    let filesFieldFileIds = null;

    const filesFieldDiff =
      this.filesFieldSync.computeFilesFieldDiffBeforeUpsert(
        dataByInputIndex,
        this.options.tableShape.nameSingular,
        existingRecordsMapById,
      );

    if (isDefined(filesFieldDiff)) {
      const enriched = await this.filesFieldSync.enrichFilesFields({
        entities: dataByInputIndex,
        filesFieldDiffByEntityIndex: filesFieldDiff,
        workspaceId: this.options.internalContext.workspaceId,
        target: this.options.tableShape.nameSingular,
      });

      filesFieldFileIds = enriched.fileIds;
      dataByInputIndex = enriched.entities as Partial<ObjectRecord>[];
    }

    const finalRecords: ObjectRecord[] = [];
    const affectedRecords: ObjectRecord[] = [];
    const latestById = new Map<string, ObjectRecord>();
    const writtenRecords = dataByInputIndex.map((data, index) => {
      const { id: _id, ...columns } = this.formatWriteData(data);

      this.validateWriteIsPermitted({
        operationType: 'update',
        columnsToReturn,
        updatedColumns: Object.keys(columns),
      });

      // Multiple patches for one id must be checked in execution order.
      const id = writableInputs[index].id;

      for (const original of rawBeforeByInputIndex[index]) {
        const before = latestById.get(id) ?? original;
        const after = { ...before, ...columns };

        latestById.set(id, after);
        affectedRecords.push(before, after);
        finalRecords.push(after);
      }

      return columns;
    });

    if (isOwnershipUpdate) {
      await this.validateOwnershipRoleIds(writtenRecords);
    }

    await this.validateInheritedParentsAreWritableOrThrow({
      writtenRecords,
      affectedRecords,
    });

    if (isDefined(rootFilter)) {
      validateRecordsAgainstRLSFilter({
        records: finalRecords,
        filter: rootFilter,
        objectMetadata: root,
        internalContext: this.options.internalContext,
        errorMessage:
          'Updated record does not satisfy row-level security constraints of your current role',
      });
    }

    for (const [index, input] of writableInputs.entries()) {
      const setColumns = writtenRecords[index];
      const rawBeforeForInput = rawBeforeByInputIndex[index];

      const selectQueryBuilder = this.buildQueryBuilder(undefined, true).where({
        id: input.id,
      });

      if (isOwnershipUpdate && this.options.tableShape.hasDeletedAtColumn) {
        selectQueryBuilder.andWhere({ deletedAt: IsNull() });
      }

      this.applyRowLevelPermissionPredicates(
        selectQueryBuilder,
        'update',
        batchSubject,
      );

      if (isDefined(rootFilter)) {
        this.applyUpdatedRowFilter(selectQueryBuilder, rootFilter, setColumns);
      }

      const result = await selectQueryBuilder
        .update()
        .set(setColumns)
        .returning(updateEventColumnsToReturn)
        .execute();

      generatedMaps.push(...(result.generatedMaps as ObjectRecord[]));

      if (result.generatedMaps.length === 0) {
        if (requireCompleteMatch) {
          throwRecordAccessDenied();
        }

        continue;
      }

      recordsBefore.push(...rawBeforeForInput);

      const recordsAfterWrite = this.options.shouldSkipEventEmission
        ? []
        : await this.buildIdsEventSnapshotQueryBuilder([
            input.id,
          ]).getMany<ObjectRecord>({
            noFormatting: true,
          });

      recordsAfter.push(
        ...mergeReturnedUpdateTimestamps(
          mergeRecordsWithUpdateValues(
            getUpdateEventRecords(rawBeforeForInput, recordsAfterWrite),
            setColumns,
          ),
          result.generatedMaps as ObjectRecord[],
        ),
      );
    }

    if (isDefined(filesFieldFileIds)) {
      await this.filesFieldSync.updateFileEntityRecords(filesFieldFileIds);
    }

    this.emitMutationEvent({ kind: 'update', recordsBefore, recordsAfter });

    return {
      identifiers: generatedMaps.map((record) => ({ id: String(record.id) })),
      generatedMaps,
      raw: generatedMaps,
    };
  }

  private buildInsertRows(records: Partial<ObjectRecord>[]): {
    columnNames: string[];
    rows: InsertRowValue[][];
    parameters: Record<string, unknown>;
    insertedColumns: string[];
    formattedRecords: Record<string, unknown>[];
  } {
    const formattedRecords = records.map((record) =>
      this.formatWriteData(record),
    );

    const columnNameSet = new Set<string>();

    for (const record of formattedRecords) {
      for (const columnName of Object.keys(record)) {
        if (
          !isDefined(
            this.options.tableShape.columnShapeByColumnName[columnName],
          )
        ) {
          throw new TwentyOrmException(
            `Column "${columnName}" does not exist on "${this.options.tableShape.nameSingular}"`,
            TwentyOrmExceptionCode.UNKNOWN_COLUMN,
          );
        }
        columnNameSet.add(columnName);
      }
    }

    const columnNames = [...columnNameSet];
    const parameters: Record<string, unknown> = {};
    let parameterSequence = 0;

    const rows = formattedRecords.map((record) => {
      const valueByColumnName: Record<string, unknown> = { ...record };

      return columnNames.map((columnName): InsertRowValue => {
        if (!(columnName in valueByColumnName)) {
          return { kind: 'default' };
        }

        const parameterName = `ormInsert_${parameterSequence++}`;

        parameters[parameterName] = serializeJsonbWriteValue(
          this.options.tableShape.columnShapeByColumnName[columnName],
          valueByColumnName[columnName],
        );

        return { kind: 'parameter', parameterName };
      });
    });

    return {
      columnNames,
      rows,
      parameters,
      insertedColumns: columnNames,
      formattedRecords,
    };
  }

  private async assertRecordStockAvailable(quantity: number): Promise<void> {
    if (!isRecordStockTrackedObject(this.options.flatObjectMetadata)) {
      return;
    }

    await this.options.internalContext.recordStock.assertRecordStockAvailable({
      workspaceId: this.options.internalContext.workspaceId,
      quantity,
      flatObjectMetadataMaps:
        this.options.internalContext.flatObjectMetadataMaps,
    });
  }

  private async acquireRecordStock(quantity: number): Promise<void> {
    if (!isRecordStockTrackedObject(this.options.flatObjectMetadata)) {
      return;
    }

    await this.options.internalContext.recordStock.acquireRecordStock({
      workspaceId: this.options.internalContext.workspaceId,
      quantity,
    });
  }

  private async releaseRecordStock(quantity: number): Promise<void> {
    if (!isRecordStockTrackedObject(this.options.flatObjectMetadata)) {
      return;
    }

    await this.options.internalContext.recordStock.releaseRecordStock({
      workspaceId: this.options.internalContext.workspaceId,
      quantity,
    });
  }

  private async emitCreateEvents(insertedIds: string[]): Promise<void> {
    if (insertedIds.length === 0 || this.options.shouldSkipEventEmission) {
      return;
    }

    const recordsAfter = await this.buildIdsEventSnapshotQueryBuilder(
      insertedIds,
    ).getMany<ObjectRecord>({ noFormatting: true });

    const formattedAfter = this.formatResult<ObjectRecord[]>(recordsAfter);

    for (const action of [
      DatabaseEventAction.CREATED,
      DatabaseEventAction.UPSERTED,
    ]) {
      const event = formatTwentyOrmEventToDatabaseBatchEvent({
        action,
        objectMetadataItem: this.options.flatObjectMetadata,
        flatFieldMetadataMaps:
          this.options.internalContext.flatFieldMetadataMaps,
        workspaceId: this.options.internalContext.workspaceId,
        recordsAfter: formattedAfter,
        authContext: this.options.authContext,
      });

      if (isDefined(event)) {
        this.options.internalContext.eventEmitterService.emitDatabaseBatchEvent(
          event,
        );
      }
    }
  }

  private buildBypassingEventSelectQueryBuilder(
    alias: string,
  ): WorkspaceSelectQueryBuilder {
    return new WorkspaceSelectQueryBuilder(alias, {
      tableShape: this.options.tableShape,
      executor: this.options.executor,
      objectRecordsPermissions: this.options.objectRecordsPermissions,
      tableShapeByObjectMetadataId: this.options.tableShapeByObjectMetadataId,
      onBeforeExecute: () => undefined,
      formatResult: (records) => this.formatResult(records),
    });
  }

  private buildIdsEventSnapshotQueryBuilder(
    ids: string[],
  ): WorkspaceSelectQueryBuilder {
    return this.buildBypassingEventSelectQueryBuilder(
      this.options.tableShape.nameSingular,
    )
      .where({ id: In(ids) })
      .withDeleted();
  }

  // Re-parenting a child, or creating one under a parent, is a write on that
  // parent: the destination must grant the caller at least READ_WRITE. The
  // records inheriting through a row are checked on the row before and after
  // the write, whatever the write is, since creating, changing, deleting or
  // restoring the row changes what they expose
  private async validateInheritedParentsAreWritableOrThrow({
    writtenRecords,
    affectedRecords,
  }: {
    writtenRecords: Record<string, unknown>[];
    affectedRecords: Record<string, unknown>[];
  }): Promise<void> {
    if (!this.shouldValidateInheritedParents()) {
      return;
    }

    for (const parent of this.resolveOwnParentLinks()) {
      await this.validateParentRecordsAreWritableOrThrow({
        parent,
        records: writtenRecords,
      });
    }

    for (const parent of this.resolveInheritingRecordLinks()) {
      await this.validateParentRecordsAreWritableOrThrow({
        parent,
        records: affectedRecords,
      });
    }
  }

  private shouldValidateInheritedParents(): boolean {
    return (
      !this.options.shouldBypassPermissionChecks &&
      this.isRecordSharingEnabled()
    );
  }

  private hasInheritingRecordLinks(): boolean {
    return (
      this.shouldValidateInheritedParents() &&
      this.resolveInheritingRecordLinks().length > 0
    );
  }

  private async validateParentRecordsAreWritableOrThrow({
    parent,
    records,
  }: {
    parent: InheritedReadabilityParentLink;
    records: Record<string, unknown>[];
  }): Promise<void> {
    const parentIds = [
      ...new Set(
        records
          .map((record) => record[parent.joinColumnName])
          .filter(isNonEmptyString),
      ),
    ];

    if (parentIds.length === 0) {
      return;
    }

    const parentRepository = this.options.getRepositoryForObjectMetadataId(
      parent.parentFlatObjectMetadata.id,
    );
    const queryBuilder = parentRepository
      .createQueryBuilder()
      .where({ id: In(parentIds) })
      .withDeleted();

    parentRepository.applyWriteRowLevelPermissions(queryBuilder, 'update');
    queryBuilder.select(['id']);

    const writableParentRows = await queryBuilder.getMany<ObjectRecord>({
      noFormatting: true,
    });

    if (writableParentRows.length !== parentIds.length) {
      throw new PermissionsException(
        `${PermissionsExceptionMessage.PERMISSION_DENIED}: the "${parent.parentFlatObjectMetadata.nameSingular}" record a "${this.options.flatObjectMetadata.nameSingular}" is attached to is not writable`,
        PermissionsExceptionCode.PERMISSION_DENIED,
      );
    }
  }

  private resolveOwnParentLinks(): InheritedReadabilityParentLink[] {
    const { flatObjectMetadata } = this.options;

    if (
      flatObjectMetadata.readability !== MetadataReadability.INHERITED ||
      isOwningApplicationAuthContext({
        authContext: this.options.authContext,
        owningApplicationId: flatObjectMetadata.applicationId,
      })
    ) {
      return [];
    }

    return this.resolveInheritedReadabilityParents(flatObjectMetadata).filter(
      (parent): parent is InheritedReadabilityColumnParent =>
        parent.kind === 'column',
    );
  }

  private resolveInheritingRecordLinks(): InheritedReadabilityParentLink[] {
    return resolveInheritedReadabilityChildLinks({
      flatObjectMetadata: this.options.flatObjectMetadata,
      flatFieldMetadataMaps: this.options.internalContext.flatFieldMetadataMaps,
      flatObjectMetadataMaps:
        this.options.internalContext.flatObjectMetadataMaps,
    });
  }

  private isRecordSharingEnabled(): boolean {
    return this.options.internalContext.isRecordSharingEnabled;
  }

  private async resolveWritableRecordIds({
    ids,
    operationType,
    subject,
  }: {
    ids: string[];
    operationType: OperationType;
    subject?: RowAccessPolicySubject;
  }): Promise<Set<string>> {
    if (this.options.shouldBypassPermissionChecks) {
      return new Set(ids);
    }

    const queryBuilder = this.createQueryBuilder()
      .where({ id: In(ids) })
      .withDeleted();

    this.applyRowLevelPermissionPredicates(
      queryBuilder,
      operationType,
      subject,
    );
    queryBuilder.select(['id']);

    const rows = await queryBuilder.getMany<ObjectRecord>({
      noFormatting: true,
    });

    return new Set(rows.map((row) => String(row.id)));
  }

  async runMutation({
    selectQueryBuilder,
    rowLevelPermissionsApplied,
    kind,
    columnsToReturn,
    data,
    ownershipTargetIds,
    isBulkUpdate = true,
  }: {
    selectQueryBuilder: WorkspaceSelectQueryBuilder;
    rowLevelPermissionsApplied: boolean;
    kind: MutationKind;
    columnsToReturn: string[];
    data?: Partial<ObjectRecord>;
    ownershipTargetIds?: string[];
    isBulkUpdate?: boolean;
  }): Promise<ObjectRecord[]> {
    const updatePolicy =
      kind === 'update' ? this.resolveUpdatePolicy() : undefined;

    const ownershipFieldIds =
      kind === 'update' && isDefined(data)
        ? this.getOwnershipWriteFieldIds([data], isBulkUpdate)
        : [];
    const isOwnershipUpdate = ownershipFieldIds.length > 0;
    const normalizedTargetIds = isOwnershipUpdate
      ? normalizeRecordOwnershipTargetIds(ownershipTargetIds ?? [])
      : undefined;

    this.assertOwnershipWritePermission(ownershipFieldIds);

    if (isOwnershipUpdate && !isDefined(normalizedTargetIds)) {
      throw new TwentyOrmException(
        'An explicit, bounded record id list is required for an ownership update',
        TwentyOrmExceptionCode.INVALID_PARAMETER,
        {
          userFriendlyMessage: msg`Select the records to update their ownership.`,
        },
      );
    }

    // The count check below must be able to roll back a partially matched update.
    if (
      (isOwnershipUpdate || isDefined(updatePolicy?.rootFilter)) &&
      !this.options.isTransactional
    ) {
      return this.runAtomically((repository) =>
        repository.runMutation({
          selectQueryBuilder: selectQueryBuilder.cloneInContextOf(
            repository.createQueryBuilder(selectQueryBuilder.alias),
          ),
          rowLevelPermissionsApplied,
          kind,
          columnsToReturn,
          data,
          ownershipTargetIds,
          isBulkUpdate,
        }),
      );
    }

    if (!rowLevelPermissionsApplied) {
      this.applyRowLevelPermissionPredicates(
        selectQueryBuilder,
        kind,
        updatePolicy?.subject,
      );
    }

    if (isDefined(normalizedTargetIds)) {
      selectQueryBuilder.andWhere({ id: In(normalizedTargetIds) });

      if (this.options.tableShape.hasDeletedAtColumn) {
        selectQueryBuilder.andWhere({ deletedAt: IsNull() });
      }
    }

    const eventSelectQueryBuilder =
      this.buildEventSnapshotQueryBuilder(selectQueryBuilder);

    const recordsBefore =
      kind === 'delete'
        ? [
            await eventSelectQueryBuilder.getOne<ObjectRecord>({
              noFormatting: true,
            }),
          ].filter(isDefined)
        : await eventSelectQueryBuilder.getMany<ObjectRecord>({
            noFormatting: true,
          });

    if (
      isDefined(normalizedTargetIds) &&
      recordsBefore.length !== normalizedTargetIds.length
    ) {
      throwRecordAccessDenied();
    }

    if (kind === 'update' && recordsBefore.length > QUERY_MAX_RECORDS) {
      throw new TwentyOrmException(
        `Cannot update more than ${QUERY_MAX_RECORDS} records at once`,
        TwentyOrmExceptionCode.TOO_MANY_RECORDS_TO_UPDATE,
        {
          userFriendlyMessage: msg`You can only update up to ${QUERY_MAX_RECORDS} records at once.`,
        },
      );
    }

    let filesFieldFileIds = null;
    let dataToWrite = data;

    if (kind === 'update' && isDefined(data)) {
      const formattedBefore = this.formatResult<ObjectRecord[]>(recordsBefore);
      const filesFieldDiff =
        this.filesFieldSync.computeFilesFieldDiffBeforeUpdateOne(
          data,
          this.options.tableShape.nameSingular,
          formattedBefore,
        );

      if (isDefined(filesFieldDiff)) {
        const enriched = await this.filesFieldSync.enrichFilesFields({
          entities: formattedBefore.map(() => data),
          filesFieldDiffByEntityIndex: filesFieldDiff,
          workspaceId: this.options.internalContext.workspaceId,
          target: this.options.tableShape.nameSingular,
        });

        filesFieldFileIds = enriched.fileIds;
        dataToWrite = enriched.entities[0] as Partial<ObjectRecord>;
      }
    }

    let setColumns: Record<string, unknown> | undefined;

    if (kind === 'update' && isDefined(dataToWrite)) {
      const { id: _id, ...columns } = this.formatWriteData(dataToWrite);

      setColumns = columns;
    }

    this.validateWriteIsPermitted({
      operationType: kind,
      columnsToReturn,
      updatedColumns: isDefined(setColumns) ? Object.keys(setColumns) : [],
    });

    if (isOwnershipUpdate && isDefined(setColumns)) {
      await this.validateOwnershipRoleIds([setColumns]);
    }

    if (isDefined(updatePolicy?.rootFilter) && isDefined(setColumns)) {
      validateRecordsAgainstRLSFilter({
        records: recordsBefore.map((record) => ({ ...record, ...setColumns })),
        filter: updatePolicy.rootFilter,
        objectMetadata: this.options.flatObjectMetadata,
        internalContext: this.options.internalContext,
        errorMessage:
          'Updated record does not satisfy row-level security constraints of your current role',
      });
      this.applyUpdatedRowFilter(
        selectQueryBuilder,
        updatePolicy.rootFilter,
        setColumns,
      );
    }

    // Limit a stored-rule UPDATE to rows whose before and after images were
    // validated. Newly qualifying rows must not enter between SELECT and UPDATE.
    let expectedUpdatedRecordCount: number | undefined;

    if (isDefined(updatePolicy?.rootFilter)) {
      const ids = recordsBefore.map((record) => record.id);

      if (!ids.every(isNonEmptyString)) {
        throwRecordAccessDenied();
      }

      const uniqueIds = [...new Set(ids)];

      expectedUpdatedRecordCount = uniqueIds.length;
      const validatedIdsCondition =
        uniqueIds.length === 0 ? ALWAYS_FALSE_CONDITION : { id: In(uniqueIds) };

      selectQueryBuilder.andWhere(validatedIdsCondition);
      eventSelectQueryBuilder.andWhere(validatedIdsCondition);
    }

    // The delete snapshot keeps a single row for the event while every deleted
    // row may be one some record inherits through
    const recordsBeforeInheritanceCheck =
      kind === 'delete' && this.hasInheritingRecordLinks()
        ? await eventSelectQueryBuilder.getMany<ObjectRecord>({
            noFormatting: true,
          })
        : recordsBefore;

    await this.validateInheritedParentsAreWritableOrThrow({
      writtenRecords: isDefined(setColumns) ? [setColumns] : [],
      affectedRecords: isDefined(setColumns)
        ? recordsBeforeInheritanceCheck.flatMap((record) => [
            record,
            { ...record, ...setColumns },
          ])
        : recordsBeforeInheritanceCheck,
    });

    const inheritedReadabilityChildRecordsByRecordId =
      kind === 'delete' || kind === 'soft-delete'
        ? await this.fetchInheritedReadabilityChildRecords(recordsBefore)
        : undefined;

    // The legacy database triggers still enforce customer ownership on
    // inserts and re-parenting. A native, authorized ownership-only UPDATE
    // may assign a different member to the explicitly selected records.
    const memberField = isDefined(normalizedTargetIds)
      ? this.recordOwnershipFields?.member
      : undefined;
    const memberColumn = memberField?.settings?.joinColumnName;
    const roleColumn = isDefined(memberField)
      ? this.recordOwnershipFields?.role.name
      : undefined;
    const transferScope =
      isDefined(normalizedTargetIds) &&
      isDefined(setColumns) &&
      isDefined(memberField) &&
      isDefined(memberColumn) &&
      isDefined(roleColumn) &&
      ownershipFieldIds.includes(memberField.id)
        ? resolveDependentOwnershipTransfer({
            tableShape: this.options.tableShape,
            setColumns,
            memberColumn,
            roleColumn,
            recordIds: normalizedTargetIds,
          })
        : undefined;

    const executeMutation = () =>
      this.morphAndExecute({
        selectQueryBuilder,
        kind,
        columnsToReturn:
          kind === 'update'
            ? getUpdateEventColumnsToReturn(
                columnsToReturn,
                this.options.tableShape,
              )
            : columnsToReturn,
        setColumns,
      });

    const mutationResult = isDefined(transferScope)
      ? await this.withDependentOwnershipTransfer(
          transferScope,
          executeMutation,
        )
      : await executeMutation();

    if (
      isDefined(normalizedTargetIds) &&
      mutationResult.generatedMaps.length !== normalizedTargetIds.length
    ) {
      throwRecordAccessDenied();
    }

    if (isDefined(expectedUpdatedRecordCount)) {
      const affected = mutationResult.generatedMaps.length;

      if (
        (expectedUpdatedRecordCount > 1 &&
          affected !== expectedUpdatedRecordCount) ||
        affected > expectedUpdatedRecordCount
      ) {
        // A concurrent writer removed eligibility for at least one validated
        // row. Throw inside the transaction before file and event effects.
        throwRecordAccessDenied();
      }

      if (affected === 0) {
        // Preserve the single-row refusal contract without emitting an event
        // for a row that was not actually updated.
        return [];
      }
    }

    if (kind === 'delete') {
      await this.releaseRecordStock(mutationResult.generatedMaps.length);
    }

    if (isDefined(filesFieldFileIds)) {
      await this.filesFieldSync.updateFileEntityRecords(filesFieldFileIds);
    }

    const recordsAfterWrite =
      kind === 'delete' || this.options.shouldSkipEventEmission
        ? undefined
        : await eventSelectQueryBuilder.getMany<ObjectRecord>({
            noFormatting: true,
          });

    const recordsAfter =
      kind === 'update' && isDefined(setColumns)
        ? mergeReturnedUpdateTimestamps(
            mergeRecordsWithUpdateValues(
              getUpdateEventRecords(recordsBefore, recordsAfterWrite ?? []),
              setColumns,
            ),
            mutationResult.generatedMaps,
          )
        : recordsAfterWrite;

    this.emitMutationEvent({
      kind,
      recordsBefore,
      recordsAfter,
      inheritedReadabilityChildRecordsByRecordId,
    });

    return mutationResult.generatedMaps;
  }

  private async withDependentOwnershipTransfer<T>(
    scope: string,
    execute: () => Promise<T>,
  ): Promise<T> {
    // runMutation has already opened a transaction. Never arm a connection
    // outside it, or let the scope survive the statement or transaction.
    if (!this.options.isTransactional) {
      throwRecordAccessDenied();
    }

    const setScope = (value: string) =>
      this.executeRaw(
        'SELECT set_config(:setting, :value, true)',
        { setting: DEPENDENT_OWNERSHIP_TRANSFER_SETTING, value },
      );

    await setScope(scope);

    let result: T;
    try {
      result = await execute();
    } catch (error) {
      // A PostgreSQL failure aborts the transaction; a cleanup query may
      // itself fail in that case. Preserve the actual mutation error.
      await setScope('').catch(() => undefined);
      throw error;
    }

    await setScope('');

    return result;
  }

  private async fetchInheritedReadabilityChildRecords(
    records: ObjectRecord[],
  ): Promise<Map<string, InheritedReadabilityChildRecords> | undefined> {
    const { flatObjectMetadata } = this.options;

    if (
      records.length === 0 ||
      flatObjectMetadata.readability !== MetadataReadability.INHERITED ||
      !this.isRecordSharingEnabled()
    ) {
      return undefined;
    }

    const childrenParents = this.resolveInheritedReadabilityParents(
      flatObjectMetadata,
    ).filter(
      (parent): parent is InheritedReadabilityChildrenParent =>
        parent.kind === 'children',
    );

    if (childrenParents.length === 0) {
      return undefined;
    }

    const recordById = new Map(
      records.map((record) => [String(record.id), record]),
    );
    const recordIds = [...recordById.keys()];
    const childRecordsByRecordId = new Map(
      recordIds.map((recordId): [string, InheritedReadabilityChildRecords] => [
        recordId,
        Object.fromEntries(
          childrenParents.map((parent) => [
            parent.childFlatObjectMetadata.nameSingular,
            [],
          ]),
        ),
      ]),
    );

    for (const parent of childrenParents) {
      const childRepository = this.options.getRepositoryForObjectMetadataId(
        parent.childFlatObjectMetadata.id,
      );
      const childRecords = await childRepository
        .buildBypassingEventSelectQueryBuilder(
          parent.childFlatObjectMetadata.nameSingular,
        )
        .where({ [parent.childJoinColumnName]: In(recordIds) })
        .withDeleted()
        .getMany<ObjectRecord>();

      for (const childRecord of childRecords) {
        const recordId = String(childRecord[parent.childJoinColumnName]);
        const record = recordById.get(recordId);

        if (
          !isDefined(record) ||
          !isChildRecordBoundAtDeletion({ childRecord, record })
        ) {
          continue;
        }

        childRecordsByRecordId
          .get(recordId)
          ?.[parent.childFlatObjectMetadata.nameSingular].push(childRecord);
      }
    }

    return childRecordsByRecordId;
  }

  private async morphAndExecute({
    selectQueryBuilder,
    kind,
    columnsToReturn,
    setColumns,
  }: {
    selectQueryBuilder: WorkspaceSelectQueryBuilder;
    kind: MutationKind;
    columnsToReturn: string[];
    setColumns?: Record<string, unknown>;
  }): Promise<{ generatedMaps: ObjectRecord[] }> {
    if (kind === 'update') {
      const mutationSource = selectQueryBuilder.cloneInContextOf(
        this.buildQueryBuilder(selectQueryBuilder.alias, true),
      );

      return mutationSource
        .update()
        .set(setColumns ?? {})
        .returning(columnsToReturn)
        .execute();
    }

    const mutationQueryBuilder =
      kind === 'soft-delete'
        ? selectQueryBuilder.softDelete()
        : kind === 'restore'
          ? selectQueryBuilder.restore()
          : selectQueryBuilder.delete();

    return mutationQueryBuilder.returning(columnsToReturn).execute();
  }

  private buildEventSnapshotQueryBuilder(
    source: WorkspaceSelectQueryBuilder,
  ): WorkspaceSelectQueryBuilder {
    return this.buildBypassingEventSelectQueryBuilder(source.alias)
      .copyWhereFrom(source)
      .withDeleted();
  }

  private validateWriteIsPermitted({
    operationType,
    columnsToReturn,
    updatedColumns,
  }: {
    operationType: MutationKind | 'insert';
    columnsToReturn: string[];
    updatedColumns: string[];
  }): void {
    if (this.options.shouldBypassPermissionChecks) {
      return;
    }

    validateOperationIsPermittedOrThrow({
      entityName: this.options.tableShape.nameSingular,
      operationType,
      objectsPermissions: this.options.objectRecordsPermissions,
      flatObjectMetadataMaps:
        this.options.internalContext.flatObjectMetadataMaps,
      flatFieldMetadataMaps: this.options.internalContext.flatFieldMetadataMaps,
      objectIdByNameSingular:
        this.options.internalContext.objectIdByNameSingular,
      selectedColumns: columnsToReturn,
      allFieldsSelected: false,
      updatedColumns,
      authContext: this.options.authContext,
    });
  }

  private validateRLSPredicatesForWrittenRecords(
    records: Record<string, unknown>[],
    errorMessage?: string,
  ): void {
    validateRLSPredicatesForRecords({
      records,
      objectMetadata: this.options.flatObjectMetadata,
      internalContext: this.options.internalContext,
      authContext: this.options.authContext,
      shouldBypassPermissionChecks: this.options.shouldBypassPermissionChecks,
      ...(isDefined(errorMessage) ? { errorMessage } : {}),
    });
  }

  private emitMutationEvent({
    kind,
    recordsBefore,
    recordsAfter,
    inheritedReadabilityChildRecordsByRecordId,
  }: {
    kind: MutationKind;
    recordsBefore: ObjectRecord[];
    recordsAfter?: ObjectRecord[];
    inheritedReadabilityChildRecordsByRecordId?: Map<
      string,
      InheritedReadabilityChildRecords
    >;
  }): void {
    if (this.options.shouldSkipEventEmission) {
      return;
    }

    const actions = MUTATION_EVENT_ACTIONS_BY_KIND[kind];

    const formattedBefore = this.formatResult<ObjectRecord[]>(recordsBefore);
    const formattedAfter = isDefined(recordsAfter)
      ? this.formatResult<ObjectRecord[]>(recordsAfter)
      : undefined;

    for (const action of actions) {
      const event = formatTwentyOrmEventToDatabaseBatchEvent({
        action,
        objectMetadataItem: this.options.flatObjectMetadata,
        flatFieldMetadataMaps:
          this.options.internalContext.flatFieldMetadataMaps,
        workspaceId: this.options.internalContext.workspaceId,
        recordsBefore: formattedBefore,
        recordsAfter: formattedAfter,
        authContext: this.options.authContext,
        inheritedReadabilityChildRecordsByRecordId,
      });

      if (isDefined(event)) {
        this.options.internalContext.eventEmitterService.emitDatabaseBatchEvent(
          event,
        );
      }
    }
  }

  private onBeforeExecute(queryBuilder: WorkspaceSelectQueryBuilder): void {
    this.applyRowLevelPermissionPredicates(queryBuilder);
    this.validateQueryIsPermitted(queryBuilder);
  }

  private validateQueryIsPermitted(
    queryBuilder: WorkspaceSelectQueryBuilder,
  ): void {
    if (this.options.shouldBypassPermissionChecks) {
      return;
    }

    const columnNamesByAlias = queryBuilder.getReferencedColumnNamesByAlias();

    for (const [alias, columnNames] of Object.entries(columnNamesByAlias)) {
      const nameSingular =
        alias === queryBuilder.alias
          ? this.options.tableShape.nameSingular
          : queryBuilder.getJoinedTableShape(alias)?.nameSingular;

      if (!isDefined(nameSingular)) {
        continue;
      }

      validateOperationIsPermittedOrThrow({
        entityName: nameSingular,
        operationType: 'select',
        objectsPermissions: this.options.objectRecordsPermissions,
        flatObjectMetadataMaps:
          this.options.internalContext.flatObjectMetadataMaps,
        flatFieldMetadataMaps:
          this.options.internalContext.flatFieldMetadataMaps,
        objectIdByNameSingular:
          this.options.internalContext.objectIdByNameSingular,
        selectedColumns: columnNames,
        allFieldsSelected: false,
        updatedColumns: [],
      });
    }
  }

  private applyRowLevelPermissionPredicates(
    queryBuilder: WorkspaceSelectQueryBuilder,
    operationType: OperationType = 'select',
    subject?: RowAccessPolicySubject,
  ): void {
    if (this.options.shouldBypassPermissionChecks) {
      return;
    }

    this.applyRowLevelPermissionPredicateForAlias({
      queryBuilder,
      alias: queryBuilder.alias,
      flatObjectMetadata: this.options.flatObjectMetadata,
      operationType,
      subject,
    });

    for (const joinAlias of queryBuilder.getJoinAliases()) {
      const joinedTableShape = queryBuilder.getJoinedTableShape(joinAlias.name);

      if (!isDefined(joinedTableShape)) {
        continue;
      }

      this.applyRowLevelPermissionPredicateForAlias({
        queryBuilder,
        alias: joinAlias.name,
        flatObjectMetadata: this.options.flatObjectMetadataByObjectMetadataId(
          joinedTableShape.objectMetadataId,
        ),
        operationType: 'select',
      });
    }
  }

  private applyRowLevelPermissionPredicateForAlias({
    queryBuilder,
    alias,
    flatObjectMetadata,
    operationType,
    subject,
  }: {
    queryBuilder: WorkspaceSelectQueryBuilder;
    alias: string;
    flatObjectMetadata: FlatObjectMetadata;
    operationType: OperationType;
    subject?: RowAccessPolicySubject;
  }): void {
    if (!queryBuilder.markRowLevelPermissionApplied(alias)) {
      return;
    }

    if (
      alias === queryBuilder.alias &&
      !this.isObjectOperationPermitted({ flatObjectMetadata, operationType })
    ) {
      throw new PermissionsException(
        PermissionsExceptionMessage.PERMISSION_DENIED,
        PermissionsExceptionCode.PERMISSION_DENIED,
      );
    }

    const policy = buildRowAccessPolicy({
      subject: subject ?? this.resolveRowAccessPolicySubject(),
      environment: this.resolveRowAccessPolicyEnvironment(),
      tableAlias: alias,
      flatObjectMetadata,
      operationType,
      depth: 0,
      joinParentRelationShape: queryBuilder.getJoinParentRelationShape(alias),
    });

    switch (policy.kind) {
      case 'open':
        return;
      case 'denied':
        this.denyAccessForAlias({ queryBuilder, alias, flatObjectMetadata });

        return;
      case 'gated':
        this.addConditionForAlias({ queryBuilder, alias, ...policy.condition });

        return;
      default:
        assertUnreachable(policy);
    }
  }

  private isObjectOperationPermitted({
    flatObjectMetadata,
    operationType,
  }: {
    flatObjectMetadata: FlatObjectMetadata;
    operationType: OperationType;
  }): boolean {
    return isObjectOperationPermitted({
      objectMetadata: flatObjectMetadata,
      operationType,
      objectsPermissions: this.options.objectRecordsPermissions,
    });
  }

  buildRowAccessPolicy({
    subject,
    operationType,
    depth = 0,
  }: {
    subject: RowAccessPolicySubject;
    operationType: OperationType;
    depth?: number;
  }): RowAccessPolicy {
    return buildRowAccessPolicy({
      subject,
      environment: this.resolveRowAccessPolicyEnvironment(),
      tableAlias: this.options.tableShape.nameSingular,
      flatObjectMetadata: this.options.flatObjectMetadata,
      operationType,
      depth,
    });
  }

  private resolveUpdatePolicy() {
    // Reuse only this operation's root filter. Parents and joined objects have
    // their own metadata, and a transactional repository has its own context.
    const root = this.options.flatObjectMetadata;
    const subject = this.resolveRowAccessPolicySubject();
    const resolveFilter = subject.resolveRowLevelPermissionRecordFilter;
    const rootFilter = this.options.shouldBypassPermissionChecks
      ? null
      : resolveFilter(root);
    const updateSubject: RowAccessPolicySubject = {
      ...subject,
      resolveRowLevelPermissionRecordFilter: (object) =>
        object === root ? rootFilter : resolveFilter(object),
    };

    return { rootFilter, subject: updateSubject };
  }

  private applyUpdatedRowFilter(
    builder: WorkspaceSelectQueryBuilder,
    recordFilter: NonNullable<
      ReturnType<typeof resolveRowLevelPermissionRecordFilter>
    >,
    columns: Record<string, unknown>,
  ): void {
    const condition = renderUpdatedRowPermissionFilter(
      {
        recordFilter,
        tableAlias: builder.alias,
        objectMetadata: this.options.flatObjectMetadata,
        flatFieldMetadataMaps:
          this.options.internalContext.flatFieldMetadataMaps,
      },
      { columns, tableShape: this.options.tableShape },
    );

    if (condition) {
      builder.andWhereRowPolicy(condition.sql, condition.parameters);
    }
  }

  private resolveRowAccessPolicySubject(): RowAccessPolicySubject {
    return {
      objectsPermissions: this.options.objectRecordsPermissions,
      principalIds: resolvePrincipalIdsFromAuthContext({
        authContext: this.options.authContext,
        userWorkspaceRoleMap: this.options.internalContext.userWorkspaceRoleMap,
        apiKeyRoleMap: this.options.internalContext.apiKeyRoleMap,
      }),
      isOwningApplication: (objectMetadata) =>
        isOwningApplicationAuthContext({
          authContext: this.options.authContext,
          owningApplicationId: objectMetadata.applicationId,
        }),
      renderRowLevelPermissionFilterToSql,
      resolveRowLevelPermissionRecordFilter: (objectMetadata) =>
        resolveRowLevelPermissionRecordFilter({
          internalContext: this.options.internalContext,
          authContext: this.options.authContext,
          objectMetadata,
        }),
    };
  }

  private resolveRowAccessPolicyEnvironment(): RowAccessPolicyEnvironment {
    return {
      isRecordSharingEnabled: this.isRecordSharingEnabled(),
      flatFieldMetadataMaps: this.options.internalContext.flatFieldMetadataMaps,
      flatObjectMetadataMaps:
        this.options.internalContext.flatObjectMetadataMaps,
      recordShareTableExpression: this.getTableExpression(
        this.options.internalContext.objectIdByNameSingular.recordShare,
      ),
      resolveTableExpression: (objectMetadataId) =>
        this.getTableExpression(objectMetadataId),
    };
  }

  private resolveInheritedReadabilityParents(
    flatObjectMetadata: FlatObjectMetadata,
  ): InheritedReadabilityParent[] {
    return resolveInheritedReadabilityParents({
      flatObjectMetadata,
      flatFieldMetadataMaps: this.options.internalContext.flatFieldMetadataMaps,
      flatObjectMetadataMaps:
        this.options.internalContext.flatObjectMetadataMaps,
    });
  }

  private getTableExpression(objectMetadataId: string): string {
    const tableShape =
      this.options.tableShapeByObjectMetadataId(objectMetadataId);

    return `${escapeIdentifier(tableShape.schemaName)}.${escapeIdentifier(
      tableShape.tableName,
    )}`;
  }

  private denyAccessForAlias({
    queryBuilder,
    alias,
    flatObjectMetadata,
  }: {
    queryBuilder: WorkspaceSelectQueryBuilder;
    alias: string;
    flatObjectMetadata: FlatObjectMetadata;
  }): void {
    if (alias === queryBuilder.alias) {
      throw new PermissionsException(
        `${PermissionsExceptionMessage.PERMISSION_DENIED}: records of "${flatObjectMetadata.nameSingular}" are not readable through the API`,
        PermissionsExceptionCode.PERMISSION_DENIED,
      );
    }

    queryBuilder.addJoinCondition(alias, ALWAYS_FALSE_CONDITION);
  }

  private addConditionForAlias({
    queryBuilder,
    alias,
    sql,
    parameters,
  }: {
    queryBuilder: WorkspaceSelectQueryBuilder;
    alias: string;
    sql: string;
    parameters: ObjectLiteral;
  }): void {
    if (alias === queryBuilder.alias) {
      queryBuilder.andWhereRowPolicy(sql, parameters);

      return;
    }

    queryBuilder.addJoinCondition(alias, sql);
    queryBuilder.setParameters(parameters);
  }
}
