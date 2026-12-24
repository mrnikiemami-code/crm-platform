import { writeFileSync } from 'node:fs';

import { Logger } from '@nestjs/common';

import { Pool } from 'pg';
import {
  type FeatureFlagKey,
  type ObjectsPermissionsByRoleId,
  type RecordAccessPolicy,
  type RecordAccessRule,
} from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { DataSource } from 'typeorm';

import { AddRecordAccessPolicyToObjectPermissionFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-instance-command-fast-1798032600000-add-record-access-policy-to-object-permission';
import { AddRecordAccessPolicyStateToObjectPermissionFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-instance-command-fast-1798032600003-add-record-access-policy-state-to-object-permission';
import { FinalizeRecordAccessPolicyStateSlowInstanceCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-instance-command-slow-1798148364935-finalize-record-access-policy-state';
import { BackfillRecordAccessPolicyStateCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-workspace-command-1798032600004-backfill-record-access-policy-state.command';
import { ADD_RECORD_ACCESS_POLICY_STATE_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-42/add-record-access-policy-state-to-object-permission-upgrade-command-name.constant';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { createEmptyFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/constant/create-empty-flat-entity-maps.constant';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { isCompositeFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-composite-flat-field-metadata.util';
import { isEnumFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-enum-flat-field-metadata.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import { WorkspaceRolesPermissionsCacheService } from 'src/engine/metadata-modules/role/services/workspace-roles-permissions-cache.service';
import { WorkspaceDataSource } from 'src/engine/twenty-orm/datasource/workspace-data-source';
import { WorkspaceSchemaColumnManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/services/workspace-schema-column-manager.service';
import { WorkspaceSchemaEnumManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/services/workspace-schema-enum-manager.service';
import { WorkspaceSchemaForeignKeyManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/services/workspace-schema-foreign-key-manager.service';
import { WorkspaceSchemaIndexManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/services/workspace-schema-index-manager.service';
import { WorkspaceSchemaTableManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/services/workspace-schema-table-manager.service';
import { WorkspaceSchemaManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/workspace-schema-manager.service';
import { computeTwentyStandardApplicationAllFlatEntityMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/twenty-standard-application-all-flat-entity-maps.constant';
import { generateColumnDefinitions } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/generate-column-definitions.util';
import { getWorkspaceSchemaContextForMigration } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/get-workspace-schema-context-for-migration.util';
import {
  collectEnumOperationsForObject,
  EnumOperation,
  executeBatchEnumOperations,
} from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/utils/workspace-schema-enum-operations.util';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

const DATABASE_URL = process.env.ACCESS01_TEST_DATABASE_URL;
const EVIDENCE_FILE = process.env.ACCESS01_EVIDENCE_FILE;
const WORKSPACE_ID = '20202020-a001-4001-8001-000000000001';
const APPLICATION_ID = '20202020-a001-4001-8001-000000000002';
const SCHEMA = getWorkspaceSchemaName(WORKSPACE_ID);

const uuid = (group: string, index: number) =>
  `20202020-${group}-4000-8000-${String(index).padStart(12, '0')}`;

const ALICE = uuid('0001', 1);
const BOB = uuid('0001', 2);
const CAROL = uuid('0001', 3);

const ACME = uuid('0002', 1);
const GLOBEX = uuid('0002', 2);
const INITECH = uuid('0002', 3);

const PERSON_ACME = uuid('0003', 1);
const PERSON_GLOBEX = uuid('0003', 2);

const OPPORTUNITY = Object.fromEntries(
  [1, 2, 3, 4, 5, 6, 7, 8].map((index) => [index, uuid('0004', index)]),
) as Record<number, string>;

const NOTE = Object.fromEntries(
  [1, 2, 3, 4, 5].map((index) => [index, uuid('0005', index)]),
) as Record<number, string>;

const TASK_ALLOWED = uuid('0006', 1);
const TASK_DENIED = uuid('0006', 2);
const ATTACHMENT_ALLOWED = uuid('0007', 1);
const ATTACHMENT_DENIED = uuid('0007', 2);
const TIMELINE_ALLOWED = uuid('0008', 1);
const TIMELINE_DENIED = uuid('0008', 2);
const CALENDAR_EVENT = uuid('0009', 1);
const CALENDAR_EVENT_TARGET = uuid('0009', 2);
const MESSAGE_THREAD = uuid('0009', 3);
const MESSAGE_THREAD_TARGET = uuid('0009', 4);

const ROLE = {
  personal: uuid('00a0', 1),
  group: uuid('00a0', 2),
  inherit: uuid('00a0', 3),
  reverse: uuid('00a0', 4),
  all: uuid('00a0', 5),
  any: uuid('00a0', 6),
  objectInherit: uuid('00a0', 7),
  broken: uuid('00a0', 8),
  badPath: uuid('00a0', 9),
  cycle: uuid('00a0', 10),
  plain: uuid('00a0', 11),
  cleared: uuid('00a0', 13),
  damaged: uuid('00a0', 14),
  inconsistent: uuid('00a0', 15),
  personalSystem: uuid('00a0', 12),
};

const sorted = (values: string[]) => [...values].sort();
const ids = (records: { id: string }[]) => sorted(records.map(({ id }) => id));

(DATABASE_URL ? describe : describe.skip)(
  'record access acceptance on PostgreSQL',
  () => {
    const dataSource = new DataSource({
      type: 'postgres',
      url: DATABASE_URL,
      entities: [],
      synchronize: false,
    });
    const pool = new Pool({ connectionString: DATABASE_URL });
    const { allFlatEntityMaps: metadata } =
      computeTwentyStandardApplicationAllFlatEntityMaps({
        workspaceId: WORKSPACE_ID,
        now: new Date().toISOString(),
        twentyStandardApplicationId: APPLICATION_ID,
      });
    const objects = Object.values(
      metadata.flatObjectMetadataMaps.byUniversalIdentifier,
    ).filter(isDefined) as FlatObjectMetadata[];
    const fields = Object.values(
      metadata.flatFieldMetadataMaps.byUniversalIdentifier,
    ).filter(isDefined) as FlatFieldMetadata[];

    for (const object of objects) {
      object.fieldIds = fields
        .filter((field) => field.objectMetadataId === object.id)
        .map((field) => field.id);
    }

    const objectByName = (nameSingular: string) => {
      const object = objects.find(
        (candidate) => candidate.nameSingular === nameSingular,
      );

      if (!isDefined(object)) {
        throw new Error(`Unknown object ${nameSingular}`);
      }

      return object;
    };

    const fieldOf = (nameSingular: string, fieldName: string) => {
      const object = objectByName(nameSingular);
      const field = fields.find(
        (candidate) =>
          candidate.objectMetadataId === object.id &&
          candidate.name === fieldName,
      );

      if (!isDefined(field)) {
        throw new Error(`Unknown field ${nameSingular}.${fieldName}`);
      }

      return field;
    };

    const step = (nameSingular: string, fieldName: string) => ({
      fieldUniversalIdentifier: fieldOf(nameSingular, fieldName)
        .universalIdentifier,
    });

    const readPolicy = (
      match: 'any' | 'all',
      rules: RecordAccessRule[],
    ): RecordAccessPolicy => ({ version: 1, read: { match, rules } });

    const OWNER_RULE: RecordAccessRule = {
      kind: 'member',
      path: [step('opportunity', 'owner')],
    };
    const CREATOR_RULE: RecordAccessRule = { kind: 'creator' };
    const ACCOUNT_OWNER_RULE: RecordAccessRule = {
      kind: 'member',
      path: [step('company', 'accountOwner')],
    };

    type ObjectPermissionRow = {
      roleId: string;
      object: string;
      canReadObjectRecords?: boolean;
      canUpdateObjectRecords?: boolean;
      recordAccessPolicy?: unknown;
      recordAccessPolicyState?: string | null;
      inheritsObjectPermissionsFrom?: string[];
    };

    const OBJECT_PERMISSION_ROWS: ObjectPermissionRow[] = [
      {
        roleId: ROLE.personal,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [OWNER_RULE, CREATOR_RULE]),
      },
      {
        roleId: ROLE.group,
        object: 'person',
        recordAccessPolicy: readPolicy('any', [
          {
            kind: 'member',
            path: [
              step('person', 'company'),
              step('company', 'opportunities'),
              step('opportunity', 'owner'),
            ],
          },
        ]),
      },
      {
        roleId: ROLE.inherit,
        object: 'company',
        recordAccessPolicy: readPolicy('any', [ACCOUNT_OWNER_RULE]),
      },
      {
        roleId: ROLE.inherit,
        object: 'person',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('person', 'company')] },
        ]),
      },
      {
        roleId: ROLE.inherit,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('opportunity', 'pointOfContact')] },
          CREATOR_RULE,
        ]),
      },
      {
        roleId: ROLE.reverse,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [OWNER_RULE]),
      },
      {
        roleId: ROLE.reverse,
        object: 'company',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('company', 'opportunities')] },
        ]),
      },
      {
        roleId: ROLE.reverse,
        object: 'person',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('person', 'company')] },
        ]),
      },
      {
        roleId: ROLE.reverse,
        object: 'note',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('note', 'noteTargets')] },
        ]),
      },
      {
        roleId: ROLE.all,
        object: 'company',
        recordAccessPolicy: readPolicy('any', [ACCOUNT_OWNER_RULE]),
      },
      {
        roleId: ROLE.all,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('all', [
          OWNER_RULE,
          { kind: 'inherit', path: [step('opportunity', 'company')] },
        ]),
      },
      {
        roleId: ROLE.any,
        object: 'company',
        recordAccessPolicy: readPolicy('any', [ACCOUNT_OWNER_RULE]),
      },
      {
        roleId: ROLE.any,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [
          OWNER_RULE,
          { kind: 'inherit', path: [step('opportunity', 'company')] },
        ]),
      },
      {
        roleId: ROLE.objectInherit,
        object: 'company',
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
      },
      {
        roleId: ROLE.objectInherit,
        object: 'person',
        canReadObjectRecords: true,
        canUpdateObjectRecords: true,
        inheritsObjectPermissionsFrom: [
          objectByName('company').universalIdentifier,
        ],
      },
      {
        roleId: ROLE.broken,
        object: 'opportunity',
        recordAccessPolicy: { version: 99, read: 'everything' },
      },
      {
        roleId: ROLE.badPath,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [
          {
            kind: 'member',
            path: [{ fieldUniversalIdentifier: uuid('dead', 1) }],
          },
        ]),
      },
      {
        roleId: ROLE.cycle,
        object: 'company',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('company', 'opportunities')] },
        ]),
      },
      {
        roleId: ROLE.cycle,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [
          { kind: 'inherit', path: [step('opportunity', 'company')] },
        ]),
      },
      {
        roleId: ROLE.personalSystem,
        object: 'opportunity',
        recordAccessPolicy: readPolicy('any', [OWNER_RULE, CREATOR_RULE]),
      },
      {
        roleId: ROLE.personalSystem,
        object: 'calendarEvent',
        canReadObjectRecords: false,
      },
      {
        roleId: ROLE.personalSystem,
        object: 'messageThread',
        canReadObjectRecords: false,
      },
    ];

    const sqlLog: { text: string; values: unknown[] }[] = [];
    const evidence: Record<string, unknown> = {};

    let objectPermissionsByRoleId: ObjectsPermissionsByRoleId = {};

    // Policies travel through the real column, JSON storage and role cache
    const loadPermissionsFromDatabase = async () => {
      const rows: Record<string, unknown>[] = await dataSource.query(
        'SELECT * FROM core."objectPermission" WHERE "workspaceId" = $1',
        [WORKSPACE_ID],
      );
      const fieldPermissionRows: Record<string, unknown>[] =
        await dataSource.query('SELECT * FROM core."fieldPermission"');
      const groupByRole = (list: Record<string, unknown>[]) => {
        const byRoleId = new Map<string, Record<string, unknown>[]>();

        for (const row of list) {
          const roleId = row.roleId as string;

          byRoleId.set(roleId, [...(byRoleId.get(roleId) ?? []), row]);
        }

        return { byRoleId };
      };

      objectPermissionsByRoleId =
        new WorkspaceRolesPermissionsCacheService().computeForCache({
          workspaceId: WORKSPACE_ID,
          rows: {
            role: Object.values(ROLE).map((id) => ({
              id,
              canReadAllObjectRecords: true,
              canUpdateAllObjectRecords: true,
              canSoftDeleteAllObjectRecords: true,
              canDestroyAllObjectRecords: true,
              canUpdateAllSettings: false,
            })),
            objectPermission: groupByRole(rows),
            rolePermissionFlag: { byRoleId: new Map() },
            permissionFlag: [],
            fieldPermission: groupByRole(fieldPermissionRows),
            rowLevelPermissionPredicate: { byRoleId: new Map() },
            rowLevelPermissionPredicateGroup: { byRoleId: new Map() },
            objectMetadata: objects.map((object) => ({
              id: object.id,
              isSystem: object.isSystem,
              universalIdentifier: object.universalIdentifier,
              labelIdentifierFieldMetadataId:
                object.labelIdentifierFieldMetadataId,
            })),
          },
        } as never);
    };

    const repositoryFor = (
      workspaceMemberId: string,
      roleId: string,
      nameSingular: string,
    ) =>
      new WorkspaceDataSource({
        pool,
        authContext: {
          type: 'user',
          workspace: { id: WORKSPACE_ID },
          userWorkspaceId: uuid('00b0', 1),
          user: { id: uuid('00b0', 2) },
          workspaceMemberId,
          workspaceMember: { id: workspaceMemberId },
        } as unknown as WorkspaceAuthContext,
        objectPermissionsByRoleId,
        internalContext: {
          workspaceId: WORKSPACE_ID,
          flatObjectMetadataMaps: metadata.flatObjectMetadataMaps,
          flatFieldMetadataMaps: metadata.flatFieldMetadataMaps,
          flatIndexMaps: metadata.flatIndexMaps,
          flatRowLevelPermissionPredicateMaps: createEmptyFlatEntityMaps(),
          flatRowLevelPermissionPredicateGroupMaps: createEmptyFlatEntityMaps(),
          objectIdByNameSingular: buildObjectIdByNameMaps(
            metadata.flatObjectMetadataMaps,
          ).idByNameSingular,
          featureFlagsMap: {} as Record<FeatureFlagKey, boolean>,
          billingEntitlements: {},
          isRecordSharingEnabled: false,
          entityPermissionScopeDeclaration: {
            status: 'declared',
            declaration: {
              version: 1,
              registries: [],
              anchors: [],
              bindings: [],
              audit: [],
            },
          },
          userWorkspaceRoleMap: {},
          apiKeyRoleMap: {},
          eventEmitterService: { emitDatabaseBatchEvent: jest.fn() },
          recordStock: {
            assertRecordStockAvailable: jest.fn().mockResolvedValue(undefined),
            acquireRecordStock: jest.fn().mockResolvedValue(undefined),
            releaseRecordStock: jest.fn().mockResolvedValue(undefined),
          },
          coreDataSource: dataSource,
        } as never,
      }).getRepository(nameSingular, { unionOf: [roleId] });

    const visibleIds = async (
      workspaceMemberId: string,
      roleId: string,
      nameSingular: string,
    ) =>
      ids(
        (await repositoryFor(workspaceMemberId, roleId, nameSingular).find({
          select: { id: true },
        } as never)) as { id: string }[],
      );

    const insert = async (
      nameSingular: string,
      rows: Record<string, unknown>[],
    ) => {
      for (const row of rows) {
        const columns = Object.keys(row);

        await dataSource.query(
          `INSERT INTO "${SCHEMA}"."${nameSingular}" (${columns
            .map((column) => `"${column}"`)
            .join(', ')}) VALUES (${columns
            .map((_, index) => `$${index + 1}`)
            .join(', ')})`,
          Object.values(row),
        );
      }
    };

    const opportunity = (
      index: number,
      values: {
        owner: string | null;
        company: string | null;
        pointOfContact: string | null;
        createdBy: string;
        stage: string;
      },
    ) => ({
      id: OPPORTUNITY[index],
      name: `Deal ${index}`,
      stage: values.stage,
      ownerId: values.owner,
      companyId: values.company,
      pointOfContactId: values.pointOfContact,
      createdBySource: 'MANUAL',
      createdByWorkspaceMemberId: values.createdBy,
      createdByName: 'seed',
    });

    const createdBy = (workspaceMemberId: string) => ({
      createdBySource: 'MANUAL',
      createdByWorkspaceMemberId: workspaceMemberId,
      createdByName: 'seed',
    });

    beforeAll(async () => {
      jest.useRealTimers();
      Logger.overrideLogger(false);

      if (new URL(DATABASE_URL!).pathname !== '/access01_acceptance_test') {
        throw new Error('Use the isolated access01_acceptance_test database');
      }

      const originalQuery = pool.query.bind(pool);

      jest.spyOn(pool, 'query').mockImplementation(((statement: {
        text: string;
        values: unknown[];
      }) => {
        if (typeof statement === 'object' && isDefined(statement?.text)) {
          sqlLog.push({ text: statement.text, values: statement.values });
        }

        return originalQuery(statement as never);
      }) as never);

      await dataSource.initialize();
      const [{ database }] = await dataSource.query(
        'SELECT current_database() AS database',
      );
      if (database !== 'access01_acceptance_test') {
        throw new Error(
          'The acceptance fixture requires the isolated access01_acceptance_test database',
        );
      }
      await dataSource.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
      await dataSource.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
      await dataSource.query('DROP SCHEMA IF EXISTS core CASCADE');
      await dataSource.query(`CREATE SCHEMA core; CREATE SCHEMA "${SCHEMA}"`);
      await dataSource.query(
        'CREATE TABLE core."objectPermission" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "workspaceId" uuid NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "roleId" uuid NOT NULL, "objectMetadataId" uuid NOT NULL, "canReadObjectRecords" boolean, "canUpdateObjectRecords" boolean, "canSoftDeleteObjectRecords" boolean, "canDestroyObjectRecords" boolean)',
      );
      await dataSource.query(
        'CREATE TABLE core."fieldPermission" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "roleId" uuid NOT NULL, "objectMetadataId" uuid NOT NULL, "fieldMetadataId" uuid NOT NULL, "canReadFieldValue" boolean, "canUpdateFieldValue" boolean)',
      );

      const runner = dataSource.createQueryRunner();

      await runner.connect();

      try {
        await new AddRecordAccessPolicyToObjectPermissionFastInstanceCommand().up(
          runner,
        );
        for (const row of OBJECT_PERMISSION_ROWS) {
          await dataSource.query(
            'INSERT INTO core."objectPermission" ("roleId", "objectMetadataId", "canReadObjectRecords", "canUpdateObjectRecords", "recordAccessPolicy", "workspaceId", "inheritsObjectPermissionsFrom") VALUES ($1, $2, $3, $4, $5, $6, $7)',
            [
              row.roleId,
              objectByName(row.object).id,
              row.canReadObjectRecords ?? null,
              row.canUpdateObjectRecords ?? null,
              isDefined(row.recordAccessPolicy)
                ? JSON.stringify(row.recordAccessPolicy)
                : null,
              WORKSPACE_ID,
              row.inheritsObjectPermissionsFrom ?? null,
            ],
          );
        }

        const column =
          new AddRecordAccessPolicyStateToObjectPermissionFastInstanceCommand();
        const backfill = new BackfillRecordAccessPolicyStateCommand(
          {} as never,
        );
        const migrate = async () => {
          await column.up(runner);
          await backfill.runOnWorkspace({
            workspaceId: WORKSPACE_ID,
            dataSource,
            options: {},
            index: 0,
            total: 1,
          });
        };
        const getRows = () =>
          dataSource.query('SELECT * FROM core."objectPermission" ORDER BY id');
        const previous = await getRows();
        await migrate();
        const migrated = await getRows();
        expect(migrated).toEqual(
          previous.map((row: ObjectPermissionRow) => ({
            ...row,
            recordAccessPolicyState: isDefined(row.recordAccessPolicy)
              ? 'active'
              : 'never_defined',
          })),
        );
        await column.down(runner);
        expect(await getRows()).toEqual(previous);
        await migrate();
        expect(await getRows()).toEqual(migrated);

        for (const [roleId, state, policy] of [
          [ROLE.cleared, 'cleared', null],
          [ROLE.damaged, 'active', null],
          [
            ROLE.inconsistent,
            'never_defined',
            JSON.stringify(readPolicy('any', [OWNER_RULE])),
          ],
          [uuid('00a0', 16), null, null],
        ]) {
          await dataSource.query(
            'INSERT INTO core."objectPermission" ("workspaceId", "roleId", "objectMetadataId", "recordAccessPolicyState", "recordAccessPolicy") VALUES ($1, $2, $3, $4, $5)',
            [
              isDefined(state) ? WORKSPACE_ID : uuid('00b0', 3),
              roleId,
              objectByName('opportunity').id,
              state,
              policy,
            ],
          );
        }
        const beforeRerun = await getRows();
        await migrate();
        expect(await getRows()).toEqual(beforeRerun);

        await runner.query(`CREATE TABLE core."upgradeMigration" (
          "workspaceId" uuid NOT NULL, name varchar NOT NULL, status varchar NOT NULL,
          "isInitial" boolean NOT NULL DEFAULT false, "createdAt" timestamptz NOT NULL DEFAULT now()
        )`);
        const finalizer =
          new FinalizeRecordAccessPolicyStateSlowInstanceCommand();
        const legacyWorkspaceId = uuid('00b0', 3);
        const jsonNullRoleId = uuid('00a0', 17);
        await runner.query(
          `INSERT INTO core."objectPermission" ("workspaceId", "roleId", "objectMetadataId", "recordAccessPolicy")
           VALUES ($1, $2, $3, 'null'::jsonb)`,
          [legacyWorkspaceId, jsonNullRoleId, objectByName('opportunity').id],
        );
        const preFinalizer = await getRows();
        await expect(finalizer.runDataMigration(dataSource)).rejects.toThrow(
          '1 ambiguous SQL-null policy row(s)',
        );
        expect(await getRows()).toEqual(preFinalizer);
        await expect(finalizer.up(runner)).rejects.toThrow(
          '2 unclassified row(s)',
        );

        await runner.query(
          `INSERT INTO core."upgradeMigration" ("workspaceId", name, status) VALUES ($1, $2, 'completed')`,
          [
            legacyWorkspaceId,
            ADD_RECORD_ACCESS_POLICY_STATE_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME,
          ],
        );
        const workspaceBackfillName =
          '2.42.0_BackfillRecordAccessPolicyStateCommand_1798032600004';
        await runner.query(
          `INSERT INTO core."upgradeMigration" ("workspaceId", name, status, "isInitial") VALUES ($1, $2, 'completed', true)`,
          [legacyWorkspaceId, workspaceBackfillName],
        );
        await expect(finalizer.runDataMigration(dataSource)).rejects.toThrow(
          '1 ambiguous SQL-null policy row(s)',
        );
        expect(await getRows()).toEqual(preFinalizer);
        await runner.query(
          `DELETE FROM core."upgradeMigration" WHERE "workspaceId" = $1 AND name = $2`,
          [legacyWorkspaceId, workspaceBackfillName],
        );
        await runner.query(
          `INSERT INTO core."upgradeMigration" ("workspaceId", name, status) VALUES ($1, $2, 'completed')`,
          [WORKSPACE_ID, workspaceBackfillName],
        );
        await finalizer.runDataMigration(dataSource);
        await finalizer.up(runner);
        const finalized = await getRows();
        expect(finalized).toEqual(
          preFinalizer.map((row: ObjectPermissionRow) => ({
            ...row,
            recordAccessPolicyState:
              row.recordAccessPolicyState ??
              (row.roleId === jsonNullRoleId ? 'active' : 'never_defined'),
          })),
        );
        await migrate();
        await finalizer.runDataMigration(dataSource);
        await finalizer.up(runner);
        expect(await getRows()).toEqual(finalized);

        const readColumn = async () =>
          (
            await runner.query(`SELECT is_nullable, column_default
          FROM information_schema.columns WHERE table_schema = 'core'
          AND table_name = 'objectPermission' AND column_name = 'recordAccessPolicyState'`)
          )[0];
        expect(await readColumn()).toEqual({
          is_nullable: 'NO',
          column_default: expect.stringContaining('never_defined'),
        });
        await expect(
          runner.query(
            `UPDATE core."objectPermission" SET "recordAccessPolicyState" = NULL WHERE "roleId" = $1`,
            [jsonNullRoleId],
          ),
        ).rejects.toMatchObject({ code: '23502' });
        await finalizer.down(runner);
        expect(await readColumn()).toEqual({
          is_nullable: 'YES',
          column_default: null,
        });
        expect(await getRows()).toEqual(finalized);
        await finalizer.up(runner);
        const [defaulted] = await runner.query(
          `INSERT INTO core."objectPermission" ("workspaceId", "roleId", "objectMetadataId") VALUES ($1, $2, $3) RETURNING id, "recordAccessPolicyState"`,
          [legacyWorkspaceId, uuid('00a0', 18), objectByName('opportunity').id],
        );
        expect(defaulted.recordAccessPolicyState).toBe('never_defined');
        await runner.query(
          `DELETE FROM core."objectPermission" WHERE id = $1`,
          [defaulted.id],
        );

        const workspaceSchemaManagerService = new WorkspaceSchemaManagerService(
          new WorkspaceSchemaTableManagerService(),
          new WorkspaceSchemaColumnManagerService(),
          new WorkspaceSchemaIndexManagerService(),
          new WorkspaceSchemaEnumManagerService(),
          new WorkspaceSchemaForeignKeyManagerService(),
        );

        for (const object of objects) {
          const { schemaName, tableName } =
            getWorkspaceSchemaContextForMigration({
              workspaceId: WORKSPACE_ID,
              objectMetadata: object,
            });
          const objectFields = fields.filter(
            (field) => field.objectMetadataId === object.id,
          );

          await executeBatchEnumOperations({
            enumOperations: collectEnumOperationsForObject({
              flatFieldMetadatas: objectFields.filter(
                (field) =>
                  isEnumFlatFieldMetadata(field) ||
                  isCompositeFlatFieldMetadata(field),
              ),
              tableName,
              operation: EnumOperation.CREATE,
            }),
            queryRunner: runner,
            schemaName,
            workspaceSchemaManagerService,
          });

          await workspaceSchemaManagerService.tableManager.createTable({
            queryRunner: runner,
            schemaName,
            tableName,
            columnDefinitions: objectFields.flatMap((field) =>
              generateColumnDefinitions({
                flatFieldMetadata: field,
                flatObjectMetadata: object,
                workspaceId: WORKSPACE_ID,
              }),
            ),
          });
        }
      } finally {
        await runner.release();
      }

      await dataSource.query(
        'INSERT INTO core."fieldPermission" ("roleId", "objectMetadataId", "fieldMetadataId", "canReadFieldValue", "canUpdateFieldValue") VALUES ($1, $2, $3, false, false)',
        [
          ROLE.objectInherit,
          objectByName('person').id,
          fieldOf('person', 'jobTitle').id,
        ],
      );

      await insert(
        'workspaceMember',
        [ALICE, BOB, CAROL].map((id, index) => ({
          id,
          userId: uuid('00c0', index + 1),
          userEmail: `member${index + 1}@example.test`,
          nameFirstName: `Member ${index + 1}`,
        })),
      );
      await insert('company', [
        { id: ACME, name: 'Acme', accountOwnerId: ALICE },
        { id: GLOBEX, name: 'Globex', accountOwnerId: BOB },
        { id: INITECH, name: 'Initech', accountOwnerId: BOB },
      ]);
      await insert('person', [
        { id: PERSON_ACME, nameFirstName: 'Ann', companyId: ACME },
        { id: PERSON_GLOBEX, nameFirstName: 'Gus', companyId: GLOBEX },
      ]);
      await insert('opportunity', [
        opportunity(1, {
          owner: ALICE,
          company: ACME,
          pointOfContact: PERSON_ACME,
          createdBy: BOB,
          stage: 'NEW',
        }),
        opportunity(2, {
          owner: BOB,
          company: GLOBEX,
          pointOfContact: PERSON_GLOBEX,
          createdBy: BOB,
          stage: 'NEW',
        }),
        opportunity(3, {
          owner: BOB,
          company: GLOBEX,
          pointOfContact: PERSON_GLOBEX,
          createdBy: ALICE,
          stage: 'MEETING',
        }),
        opportunity(4, {
          owner: CAROL,
          company: ACME,
          pointOfContact: null,
          createdBy: CAROL,
          stage: 'MEETING',
        }),
        opportunity(5, {
          owner: CAROL,
          company: GLOBEX,
          pointOfContact: null,
          createdBy: CAROL,
          stage: 'NEW',
        }),
        opportunity(6, {
          owner: CAROL,
          company: ACME,
          pointOfContact: null,
          createdBy: CAROL,
          stage: 'NEW',
        }),
        opportunity(7, {
          owner: ALICE,
          company: INITECH,
          pointOfContact: null,
          createdBy: BOB,
          stage: 'MEETING',
        }),
        opportunity(8, {
          owner: null,
          company: null,
          pointOfContact: null,
          createdBy: ALICE,
          stage: 'NEW',
        }),
      ]);
      await insert('note', [
        { id: NOTE[1], title: 'On deal 1', ...createdBy(BOB) },
        { id: NOTE[2], title: 'On deal 2', ...createdBy(BOB) },
        { id: NOTE[3], title: 'On Acme', ...createdBy(BOB) },
        { id: NOTE[4], title: 'On Gus', ...createdBy(BOB) },
        { id: NOTE[5], title: 'Alice draft', ...createdBy(ALICE) },
      ]);
      await insert('noteTarget', [
        { noteId: NOTE[1], targetOpportunityId: OPPORTUNITY[1] },
        { noteId: NOTE[2], targetOpportunityId: OPPORTUNITY[2] },
        { noteId: NOTE[3], targetCompanyId: ACME },
        { noteId: NOTE[4], targetPersonId: PERSON_GLOBEX },
      ]);
      await insert('task', [
        { id: TASK_ALLOWED, title: 'Call', ...createdBy(BOB) },
        { id: TASK_DENIED, title: 'Email', ...createdBy(BOB) },
      ]);
      await insert('taskTarget', [
        { taskId: TASK_ALLOWED, targetOpportunityId: OPPORTUNITY[1] },
        { taskId: TASK_DENIED, targetOpportunityId: OPPORTUNITY[2] },
      ]);
      await insert('attachment', [
        {
          id: ATTACHMENT_ALLOWED,
          name: 'a.pdf',
          targetOpportunityId: OPPORTUNITY[1],
          ...createdBy(BOB),
        },
        {
          id: ATTACHMENT_DENIED,
          name: 'b.pdf',
          targetOpportunityId: OPPORTUNITY[2],
          ...createdBy(BOB),
        },
      ]);
      await insert('timelineActivity', [
        { id: TIMELINE_ALLOWED, targetOpportunityId: OPPORTUNITY[1] },
        { id: TIMELINE_DENIED, targetOpportunityId: OPPORTUNITY[2] },
      ]);
      await insert('calendarEvent', [{ id: CALENDAR_EVENT, title: 'Demo' }]);
      await insert('calendarEventTarget', [
        {
          id: CALENDAR_EVENT_TARGET,
          calendarEventId: CALENDAR_EVENT,
          targetOpportunityId: OPPORTUNITY[1],
        },
      ]);
      await insert('messageThread', [{ id: MESSAGE_THREAD }]);
      await insert('messageThreadTarget', [
        {
          id: MESSAGE_THREAD_TARGET,
          messageThreadId: MESSAGE_THREAD,
          targetOpportunityId: OPPORTUNITY[1],
        },
      ]);
      await dataSource.query(
        `UPDATE "${SCHEMA}"."opportunity" SET "searchVector" = to_tsvector('simple', name)`,
      );

      await loadPermissionsFromDatabase();
    });

    afterAll(async () => {
      if (isDefined(EVIDENCE_FILE)) {
        writeFileSync(EVIDENCE_FILE, JSON.stringify(evidence, null, 2));
      }

      await pool.end();

      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    });

    const captureSql = async <TResult>(
      label: string,
      work: () => Promise<TResult>,
    ) => {
      const start = sqlLog.length;
      const result = await work();

      evidence[label] = {
        sql: sqlLog.slice(start).map(({ text, values }) => ({ text, values })),
        result,
      };

      return result;
    };

    it('A01 personal and creator access without bypassing a parent', async () => {
      const personal = await captureSql('E03 personal (alice)', () =>
        visibleIds(ALICE, ROLE.personal, 'opportunity'),
      );

      expect(personal).toEqual(
        sorted([
          OPPORTUNITY[1],
          OPPORTUNITY[3],
          OPPORTUNITY[7],
          OPPORTUNITY[8],
        ]),
      );
      expect(personal).not.toContain(OPPORTUNITY[2]);

      const inherited = await visibleIds(ALICE, ROLE.inherit, 'opportunity');

      // opportunity 3 is created by alice but its point of contact is hidden
      expect(inherited).toEqual(sorted([OPPORTUNITY[1], OPPORTUNITY[8]]));
      expect(inherited).not.toContain(OPPORTUNITY[3]);
    });

    it('A02 members with the same role in different groups see different records', async () => {
      const alice = await captureSql('E03 group (alice)', () =>
        visibleIds(ALICE, ROLE.group, 'person'),
      );
      const bob = await visibleIds(BOB, ROLE.group, 'person');

      expect(alice).toEqual([PERSON_ACME]);
      expect(bob).toEqual([PERSON_GLOBEX]);
    });

    it('A03 multi-group membership returns each record once', async () => {
      const repository = repositoryFor(CAROL, ROLE.group, 'person');

      expect(await visibleIds(CAROL, ROLE.group, 'person')).toEqual(
        sorted([PERSON_ACME, PERSON_GLOBEX]),
      );
      expect(await repository.count()).toBe(2);
    });

    it('A04 direct and multi-level inheritance', async () => {
      expect(await visibleIds(ALICE, ROLE.inherit, 'company')).toEqual([ACME]);
      expect(await visibleIds(ALICE, ROLE.inherit, 'person')).toEqual([
        PERSON_ACME,
      ]);

      const twoLevels = await captureSql('E03 inherited (alice)', () =>
        visibleIds(ALICE, ROLE.inherit, 'opportunity'),
      );

      expect(twoLevels).toContain(OPPORTUNITY[1]);
      expect(twoLevels).not.toContain(OPPORTUNITY[2]);
      // opportunity 7 has no point of contact and bob created it
      expect(await visibleIds(BOB, ROLE.inherit, 'opportunity')).toEqual(
        sorted([OPPORTUNITY[2], OPPORTUNITY[3], OPPORTUNITY[7]]),
      );
    });

    it('A05 reverse, junction and morph inheritance', async () => {
      expect(await visibleIds(ALICE, ROLE.reverse, 'company')).toEqual(
        sorted([ACME, INITECH]),
      );
      expect(await visibleIds(ALICE, ROLE.reverse, 'note')).toEqual(
        sorted([NOTE[1], NOTE[3]]),
      );
      expect(await visibleIds(BOB, ROLE.reverse, 'note')).toEqual(
        sorted([NOTE[2], NOTE[4]]),
      );
    });

    it('A06 ANY and ALL combine rules as declared', async () => {
      expect(await visibleIds(ALICE, ROLE.all, 'opportunity')).toEqual([
        OPPORTUNITY[1],
      ]);
      expect(await visibleIds(ALICE, ROLE.any, 'opportunity')).toEqual(
        sorted([
          OPPORTUNITY[1],
          OPPORTUNITY[4],
          OPPORTUNITY[6],
          OPPORTUNITY[7],
        ]),
      );
    });

    it('A07 object permission inheritance keeps field permissions', async () => {
      const person = objectByName('person');
      const jobTitle = fieldOf('person', 'jobTitle');
      const inherited =
        objectPermissionsByRoleId[ROLE.objectInherit][person.id];

      expect(inherited).toMatchObject({
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
      });
      expect(inherited.restrictedFields[jobTitle.id]).toEqual({
        canRead: false,
        canUpdate: false,
      });

      expect(
        inherited.restrictedFields[fieldOf('person', 'position').id],
      ).toBeUndefined();
      await expect(
        repositoryFor(ALICE, ROLE.objectInherit, 'person').update(
          { id: PERSON_ACME },
          { position: 51 },
        ),
      ).rejects.toMatchObject({
        code: PermissionsExceptionCode.PERMISSION_DENIED,
      });
      await repositoryFor(ALICE, ROLE.plain, 'person').update(
        { id: PERSON_ACME },
        { position: 52 },
      );
      expect(
        await repositoryFor(ALICE, ROLE.plain, 'person').findOneBy({
          id: PERSON_ACME,
        }),
      ).toMatchObject({ position: 52 });
      await expect(
        repositoryFor(ALICE, ROLE.objectInherit, 'person').find({
          select: { id: true, jobTitle: true },
        } as never),
      ).rejects.toThrow();
      expect(await visibleIds(ALICE, ROLE.objectInherit, 'person')).toEqual(
        sorted([PERSON_ACME, PERSON_GLOBEX]),
      );

      await repositoryFor(ALICE, ROLE.plain, 'person').update(
        { id: PERSON_ACME },
        { jobTitle: 'Allowed' },
      );

      const [{ jobTitle: storedJobTitle }] = await dataSource.query(
        `SELECT "jobTitle" FROM "${SCHEMA}"."person" WHERE id = $1`,
        [PERSON_ACME],
      );

      expect(storedJobTitle).toBe('Allowed');
    });

    it('A08 broken policy, unknown relation and cycle fail closed', async () => {
      for (const roleId of [ROLE.broken, ROLE.badPath]) {
        await expect(visibleIds(ALICE, roleId, 'opportunity')).rejects.toThrow(
          /PERMISSION_DENIED|not readable/i,
        );
      }

      await expect(visibleIds(ALICE, ROLE.cycle, 'company')).rejects.toThrow(
        /PERMISSION_DENIED|not readable/i,
      );
      expect(
        await visibleIds(ALICE, ROLE.personal, 'opportunity'),
      ).toHaveLength(4);
    });

    // A09/R10 exercise automatic invalidation in record-access-invalidation.integration-spec.ts.
    it('R06 requires live membership for direct and multi-step member paths', async () => {
      const direct = repositoryFor(ALICE, ROLE.reverse, 'opportunity');
      expect(await visibleIds(ALICE, ROLE.reverse, 'opportunity')).toEqual(
        sorted([OPPORTUNITY[1], OPPORTUNITY[7]]),
      );
      expect(await direct.count()).toBe(2);
      expect(await visibleIds(ALICE, ROLE.group, 'person')).toEqual([
        PERSON_ACME,
      ]);
      const memberTable = `"${SCHEMA}"."workspaceMember"`;
      await dataSource.query(
        `UPDATE ${memberTable} SET "deletedAt" = now() WHERE id = $1`,
        [ALICE],
      );
      try {
        expect(await visibleIds(ALICE, ROLE.reverse, 'opportunity')).toEqual(
          [],
        );
        expect(await direct.count()).toBe(0);
        expect(await visibleIds(ALICE, ROLE.group, 'person')).toEqual([]);
        expect(await visibleIds(BOB, ROLE.group, 'person')).toEqual([
          PERSON_GLOBEX,
        ]);
      } finally {
        await dataSource.query(
          `UPDATE ${memberTable} SET "deletedAt" = NULL WHERE id = $1`,
          [ALICE],
        );
      }
    });

    it('R08 allows explicit clears but denies damaged or inconsistent stored policies', async () => {
      expect(await visibleIds(ALICE, ROLE.cleared, 'opportunity')).toEqual(
        sorted(Object.values(OPPORTUNITY)),
      );
      for (const role of [ROLE.damaged, ROLE.inconsistent, ROLE.broken]) {
        expect(
          objectPermissionsByRoleId[role][objectByName('opportunity').id],
        ).toMatchObject({
          canReadObjectRecords: true,
          recordAccessPolicies: [null],
        });
        const result = visibleIds(ALICE, role, 'opportunity');
        await expect(result).rejects.toThrow(PermissionsException);
        await expect(result).rejects.toMatchObject({
          code: PermissionsExceptionCode.PERMISSION_DENIED,
        });
      }
    });

    it('R12 preserves restricted and native access after upgrade and rerun', async () => {
      expect(await visibleIds(ALICE, ROLE.reverse, 'opportunity')).toEqual(
        sorted([OPPORTUNITY[1], OPPORTUNITY[7]]),
      );
      expect(await visibleIds(ALICE, ROLE.plain, 'opportunity')).toEqual(
        sorted(Object.values(OPPORTUNITY)),
      );
      expect(await visibleIds(ALICE, ROLE.objectInherit, 'person')).toEqual(
        sorted([PERSON_ACME, PERSON_GLOBEX]),
      );
    });

    it('A10 list, findOne, count, search, groupBy, aggregate and nested relations', async () => {
      const repository = () =>
        repositoryFor(ALICE, ROLE.personal, 'opportunity');
      const allowed = sorted([
        OPPORTUNITY[1],
        OPPORTUNITY[3],
        OPPORTUNITY[7],
        OPPORTUNITY[8],
      ]);

      expect(await visibleIds(ALICE, ROLE.personal, 'opportunity')).toEqual(
        allowed,
      );
      expect(
        await repository().findOne({ where: { id: OPPORTUNITY[1] } } as never),
      ).toMatchObject({ id: OPPORTUNITY[1] });
      expect(
        await repository().findOne({ where: { id: OPPORTUNITY[2] } } as never),
      ).toBeNull();
      expect(await repository().count()).toBe(4);

      const searched = await repository()
        .createQueryBuilder('opportunity')
        .select(['id'])
        .where(
          `opportunity."searchVector" @@ plainto_tsquery('simple', :term)`,
          {
            term: 'deal',
          },
        )
        .getMany<{ id: string }>();

      expect(ids(searched)).toEqual(allowed);

      const grouped = await repository()
        .createQueryBuilder('opportunity')
        .select('opportunity.stage', 'stage')
        .addSelect('COUNT(*)', 'total')
        .groupBy('opportunity.stage')
        .getRawMany<{ stage: string; total: string }>();

      expect(
        Object.fromEntries(
          grouped.map(({ stage, total }) => [stage, Number(total)]),
        ),
      ).toEqual({ NEW: 2, MEETING: 2 });

      const aggregate = await repository()
        .createQueryBuilder('opportunity')
        .select('COUNT(DISTINCT opportunity."companyId")', 'companies')
        .addSelect('COUNT(*)', 'total')
        .getRawOne<{ companies: string; total: string }>();

      expect(Number(aggregate?.total)).toBe(4);
      expect(Number(aggregate?.companies)).toBe(3);

      const [acme] = (await repositoryFor(ALICE, ROLE.personal, 'company').find(
        {
          where: { id: ACME },
          relations: { opportunities: true },
        } as never,
      )) as unknown as { opportunities: { id: string }[] }[];

      expect(ids(acme.opportunities)).toEqual([OPPORTUNITY[1]]);

      const [plainAcme] = (await repositoryFor(
        ALICE,
        ROLE.plain,
        'company',
      ).find({
        where: { id: ACME },
        relations: { opportunities: true },
      } as never)) as unknown as { opportunities: { id: string }[] }[];

      expect(ids(plainAcme.opportunities)).toEqual(
        sorted([OPPORTUNITY[1], OPPORTUNITY[4], OPPORTUNITY[6]]),
      );
    });

    it('A11 dependent system objects inherit restricted access', async () => {
      const role = ROLE.personalSystem;

      // note 5 is an orphan draft created by alice: every declared parent link
      // is empty, so the guarded creator rule admits it, while a note linked
      // to a hidden parent (none here) would stay closed
      expect(await visibleIds(ALICE, role, 'note')).toEqual(
        sorted([NOTE[1], NOTE[3], NOTE[4], NOTE[5]]),
      );
      expect(await visibleIds(ALICE, role, 'task')).toEqual([TASK_ALLOWED]);
      expect(await visibleIds(ALICE, role, 'attachment')).toEqual([
        ATTACHMENT_ALLOWED,
      ]);
      expect(await visibleIds(ALICE, role, 'timelineActivity')).toEqual([
        TIMELINE_ALLOWED,
      ]);

      for (const nameSingular of [
        'calendarEventTarget',
        'messageThreadTarget',
      ]) {
        // the parent object is denied to this role, so the implicit inherit
        // branch admits nothing and the dependent records stay hidden; a
        // record linked to a restricted parent is never opened by creator
        expect(await visibleIds(ALICE, role, nameSingular)).toEqual([]);
        expect(await visibleIds(ALICE, ROLE.plain, nameSingular)).toHaveLength(
          1,
        );
      }

      expect(await visibleIds(ALICE, ROLE.plain, 'task')).toEqual(
        sorted([TASK_ALLOWED, TASK_DENIED]),
      );
    });

    it('A12 without an Enterprise license and without a policy behaviour is native', async () => {
      const start = sqlLog.length;

      expect(await visibleIds(ALICE, ROLE.plain, 'opportunity')).toEqual(
        sorted(Object.values(OPPORTUNITY)),
      );
      expect(
        sqlLog.slice(start).some(({ text }) => text.includes('recordAccess_')),
      ).toBe(false);
      // without any policy every note is visible, an orphan note included
      expect(await visibleIds(BOB, ROLE.plain, 'note')).toHaveLength(5);
    });
  },
);
