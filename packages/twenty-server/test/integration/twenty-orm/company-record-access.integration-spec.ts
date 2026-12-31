import { generateKeyPairSync, randomUUID } from 'crypto';
import { execFileSync } from 'node:child_process';
import { Session } from 'node:inspector/promises';

import { BillingEntitlementKey } from 'src/engine/core-modules/billing/enums/billing-entitlement-key.enum';
import { type BillingService } from 'src/engine/core-modules/billing/services/billing.service';
import { type EnterprisePlanService } from 'src/engine/core-modules/enterprise/services/enterprise-plan.service';
import { type FeatureFlagService } from 'src/engine/core-modules/feature-flag/services/feature-flag.service';

import { type JwtKeyManagerService } from 'src/engine/core-modules/jwt/services/jwt-key-manager.service';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { type MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { getQueueToken } from 'src/engine/core-modules/message-queue/utils/get-queue-token.util';
import { type RecordShareService } from 'src/engine/core-modules/record-share/services/record-share.service';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { getBuiltinModule } from 'node:process';

import { Client } from 'pg';

import { type DataSource, type FindOperator } from 'typeorm';

import { type UpsertRowLevelPermissionPredicatesInput } from 'src/engine/metadata-modules/row-level-permission-predicate/dtos/inputs/upsert-row-level-permission-predicates.input';
import { type RowLevelPermissionPredicateGroupService } from 'src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate-group.service';
import { upsertRowLevelPermissionPredicatesQueryFactory } from 'test/integration/metadata/suites/row-level-permission-predicate/utils/upsert-row-level-permission-predicates-query-factory.util';
import { findRoles } from 'test/integration/metadata/suites/role/utils/find-roles.util';
import { createOneFieldMetadataQueryFactory } from 'test/integration/metadata/suites/field-metadata/utils/create-one-field-metadata-query-factory.util';
import { createOneObjectMetadataQueryFactory } from 'test/integration/metadata/suites/object-metadata/utils/create-one-object-metadata-query-factory.util';
import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { makeMetadataAPIRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';

import { type AccessTokenService } from 'src/engine/core-modules/auth/token/services/access-token.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { AuthProviderEnum } from 'src/engine/core-modules/workspace/types/workspace.type';
import { type RoleService } from 'src/engine/metadata-modules/role/role.service';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { compileNamedParameters } from 'src/engine/twenty-orm/sql/utils/compile-named-parameters.util';
import { type PoolQueryExecutor } from 'src/engine/twenty-orm/executor/pool-query-executor';
import { WorkspaceRepository } from 'src/engine/twenty-orm/repository/workspace-repository';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import {
  FeatureFlagKey,
  FieldMetadataType,
  MetadataReadability,
  type RecordGqlOperationFilter,
  RecordShareAccessLevel,
  RecordSharePrincipalType,
  RecordShareRowCause,
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';
import { type RowLevelPermissionPredicateService } from 'src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service';
import {
  computePredicateGroupOperations,
  computePredicateOperations,
} from 'src/engine/metadata-modules/row-level-permission-predicate/utils/compute-row-level-permission-operations.util';

import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { findOneOperationFactory } from 'test/integration/graphql/utils/find-one-operation-factory.util';
import { makeGraphqlAPIRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { search } from 'test/integration/graphql/utils/search.util';
import { updateOneOperationFactory } from 'test/integration/graphql/utils/update-one-operation-factory.util';
import { type ApplicationService } from 'src/engine/core-modules/application/application.service';
import { type UserRoleService } from 'src/engine/metadata-modules/user-role/user-role.service';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';

import { buildRowLevelPermissionRecordFilter as buildIndependentFilter } from 'src/engine/twenty-orm/utils/independent-record-access/build-row-level-permission-record-filter.util';
import { isRecordMatchingRLSRowLevelPermissionPredicate as matchIndependentPredicate } from 'src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util';
import { renderRowLevelPermissionFilterToSql as renderIndependentFilter } from 'src/engine/twenty-orm/utils/independent-record-access/render-row-level-permission-filter-to-sql.util';
import { resolveRowLevelPermissionRecordFilter as resolveIndependentFilter } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-row-level-permission-record-filter.util';
import { resolveWorkspaceMemberPredicateValue as resolveIndependentMemberValue } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-workspace-member-predicate-value.util';
import { resolveWorkspaceMemberPredicateValue as resolveNativeMemberValue } from 'src/engine/twenty-orm/utils/resolve-workspace-member-predicate-value.util';
import {
  validateRecordsAgainstRLSFilter,
  validateRLSPredicatesForRecords as validateIndependentWrites,
} from 'src/engine/twenty-orm/utils/independent-record-access/validate-rls-predicates-for-records.util';
import { buildRowLevelPermissionRecordFilter as buildNativeFilter } from 'src/engine/twenty-orm/utils/build-row-level-permission-record-filter.util';
import { isRecordMatchingRLSRowLevelPermissionPredicate as matchNativePredicate } from 'src/engine/twenty-orm/utils/is-record-matching-rls-row-level-permission-predicate.util';
import { renderRowLevelPermissionFilterToSql as renderNativeFilter } from 'src/engine/twenty-orm/utils/render-row-level-permission-filter-to-sql.util';
import { resolveRowLevelPermissionRecordFilter as resolveNativeFilter } from 'src/engine/twenty-orm/utils/resolve-row-level-permission-record-filter.util';
import { validateRLSPredicatesForRecords as validateNativeWrites } from 'src/engine/twenty-orm/utils/validate-rls-predicates-for-records.util';

function traceFunction(moduleName: string, functionName: string) {
  const actual = jest.requireActual(moduleName);

  return { ...actual, [functionName]: jest.fn(actual[functionName]) };
}

jest.mock(
  'src/engine/metadata-modules/row-level-permission-predicate/utils/compute-row-level-permission-operations.util',
  () => {
    const actual = jest.requireActual<
      typeof import('src/engine/metadata-modules/row-level-permission-predicate/utils/compute-row-level-permission-operations.util')
    >(
      'src/engine/metadata-modules/row-level-permission-predicate/utils/compute-row-level-permission-operations.util',
    );

    return {
      computePredicateGroupOperations: jest.fn(
        actual.computePredicateGroupOperations,
      ),
      computePredicateOperations: jest.fn(actual.computePredicateOperations),
    };
  },
);

const traceRepository = (
  repository: WorkspaceRepository,
): WorkspaceRepository => {
  const options = repository['options'];

  // Global setup loads the app outside Jest's module registry.
  const tracedRepository = new WorkspaceRepository(options);

  tracedRepository.formatResult = repository.formatResult.bind(repository);

  return tracedRepository;
};

jest.mock(
  'src/engine/twenty-orm/utils/independent-record-access/build-row-level-permission-record-filter.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/independent-record-access/build-row-level-permission-record-filter.util',
      'buildRowLevelPermissionRecordFilter',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util',
      'isRecordMatchingRLSRowLevelPermissionPredicate',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/independent-record-access/render-row-level-permission-filter-to-sql.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/independent-record-access/render-row-level-permission-filter-to-sql.util',
      'renderRowLevelPermissionFilterToSql',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/independent-record-access/resolve-row-level-permission-record-filter.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/independent-record-access/resolve-row-level-permission-record-filter.util',
      'resolveRowLevelPermissionRecordFilter',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/independent-record-access/validate-rls-predicates-for-records.util',
  () => {
    const traced = traceFunction(
      'src/engine/twenty-orm/utils/independent-record-access/validate-rls-predicates-for-records.util',
      'validateRLSPredicatesForRecords',
    );

    return {
      ...traced,
      validateRecordsAgainstRLSFilter: jest.fn(
        traced.validateRecordsAgainstRLSFilter,
      ),
    };
  },
);
jest.mock(
  'src/engine/twenty-orm/utils/build-row-level-permission-record-filter.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/build-row-level-permission-record-filter.util',
      'buildRowLevelPermissionRecordFilter',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/is-record-matching-rls-row-level-permission-predicate.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/is-record-matching-rls-row-level-permission-predicate.util',
      'isRecordMatchingRLSRowLevelPermissionPredicate',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/render-row-level-permission-filter-to-sql.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/render-row-level-permission-filter-to-sql.util',
      'renderRowLevelPermissionFilterToSql',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/resolve-row-level-permission-record-filter.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/resolve-row-level-permission-record-filter.util',
      'resolveRowLevelPermissionRecordFilter',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/validate-rls-predicates-for-records.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/validate-rls-predicates-for-records.util',
      'validateRLSPredicatesForRecords',
    ),
);

jest.mock(
  'src/engine/twenty-orm/utils/independent-record-access/resolve-workspace-member-predicate-value.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/independent-record-access/resolve-workspace-member-predicate-value.util',
      'resolveWorkspaceMemberPredicateValue',
    ),
);
jest.mock(
  'src/engine/twenty-orm/utils/resolve-workspace-member-predicate-value.util',
  () =>
    traceFunction(
      'src/engine/twenty-orm/utils/resolve-workspace-member-predicate-value.util',
      'resolveWorkspaceMemberPredicateValue',
    ),
);

const FIXTURE_MEMBERS = Array.from({ length: 3 }, () => ({
  userId: randomUUID(),
  userWorkspaceId: randomUUID(),
  memberId: randomUUID(),
}));
const [{ memberId: OWN_MEMBER }, { memberId: OTHER_MEMBER }] = FIXTURE_MEMBERS;
const OWN_COMPANY = randomUUID();
const OTHER_COMPANY = randomUUID();
const UNOWNED_COMPANY = randomUUID();
const OWN_PERSON = randomUUID();
const OTHER_PERSON = randomUUID();
const ADDITIONAL_COMPANIES = Array.from({ length: 9 }, () => randomUUID());
const WRITE_COMPANIES = Array.from({ length: 3 }, () => randomUUID());
const COMPANY_IDS = [OWN_COMPANY, OTHER_COMPANY, UNOWNED_COMPANY];
const FIXTURE_LABEL = `recordaccessprobe${randomUUID().replace(/-/g, '')}`;
const DENIED = { code: 'PERMISSION_DENIED' };
const RLS_VALIDATION_FAILED = { code: 'RLS_VALIDATION_FAILED' };

const runtimeEnv = getBuiltinModule('node:process')!.env;
const listCompanies = (accessToken: string, first?: number, after?: string) =>
  makeGraphqlAPIRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'company',
      objectMetadataPluralName: 'companies',
      gqlFields: 'id',
      filter: { id: { in: COMPANY_IDS } },
      orderBy: [{ name: 'AscNullsLast' }],
      first,
      after,
    }),
    accessToken,
  );

const getCompany = (accessToken: string, id: string) =>
  makeGraphqlAPIRequest(
    findOneOperationFactory({
      objectMetadataSingularName: 'company',
      gqlFields: 'id',
      filter: { id: { eq: id } },
    }),
    accessToken,
  );

const getListedIds = (response: Awaited<ReturnType<typeof listCompanies>>) => {
  expect(response.body.errors).toBeUndefined();

  return response.body.data.companies.edges.map(
    (edge: { node: { id: string } }) => edge.node.id,
  );
};

describe('Stored record access', () => {
  let manager: WorkspaceOrmManager;
  let roleId: string;
  let workspaceId: string;
  let workspaceSchema: string;
  let memberToken: string;
  let otherMemberToken: string;
  let adminToken: string;
  let userAuth: UserWorkspaceAuthContext;
  let systemAuth: ReturnType<typeof buildSystemAuthContext>;
  let fixtureUsersCreated = false;
  let fixtureRecordsStarted = false;
  const ruleObjectsToClear = new Set<string>();
  let restoreSigningFixture: (() => void) | undefined;

  let whereId: (id: string | string[]) => {
    id: string | FindOperator<string[]>;
  };

  const list = (first?: number, after?: string) =>
    listCompanies(memberToken, first, after);

  const withSystem = <TResult>(
    run: (
      company: WorkspaceRepository,
      person: WorkspaceRepository,
    ) => Promise<TResult>,
  ) =>
    manager.executeInWorkspaceContext(
      () =>
        run(
          manager.getRepository(
            'company',
            { shouldBypassPermissionChecks: true },
            { shouldSkipEventEmission: true },
          ),
          manager.getRepository(
            'person',
            { shouldBypassPermissionChecks: true },
            { shouldSkipEventEmission: true },
          ),
        ),
      systemAuth,
    );

  const withUser = <TResult>(
    run: (
      company: WorkspaceRepository,
      person: WorkspaceRepository,
    ) => Promise<TResult>,
  ) =>
    manager.executeInWorkspaceContext(
      () =>
        run(
          manager.getRepository(
            'company',
            { intersectionOf: [roleId] },
            { shouldSkipEventEmission: true },
          ),
          manager.getRepository(
            'person',
            { intersectionOf: [roleId] },
            { shouldSkipEventEmission: true },
          ),
        ),
      userAuth,
    );

  const withLeadRepository = (
    useSystem: boolean,
    run: (repository: WorkspaceRepository) => Promise<void>,
  ) =>
    manager.executeInWorkspaceContext(
      () =>
        run(
          manager.getRepository(
            'eventLead',
            useSystem
              ? { shouldBypassPermissionChecks: true }
              : { intersectionOf: [roleId] },
            { shouldSkipEventEmission: true },
          ),
        ),
      useSystem ? systemAuth : userAuth,
    );

  beforeAll(async () => {
    const applicationDataSource =
      getAppProviderByClassName<DataSource>('DataSource');
    const identityQuery = `SELECT current_database() AS name,
      current_user AS account, inet_server_addr()::text AS host,
      inet_server_port() AS port`;

    expect(runtimeEnv.NODE_ENV).toBe('test');
    expect(Boolean(runtimeEnv.PG_DATABASE_URL)).toBe(true);
    for (const { options } of [applicationDataSource, global.testDataSource]) {
      expect(
        options.type === 'postgres' &&
          options.url === runtimeEnv.PG_DATABASE_URL,
      ).toBe(true);
    }

    const [database] = await global.testDataSource.query(identityQuery);

    expect(database).toEqual({
      name: 'crm_company_access_test',
      account: 'access01_phase3_runner',
      host: expect.any(String),
      port: 5432,
    });
    expect(await applicationDataSource.query(identityQuery)).toEqual([
      database,
    ]);

    const [fixture] = await global.testDataSource.query(
      `SELECT w.id AS "workspaceId", w."databaseSchema" FROM core.workspace w
       WHERE w."activationStatus" = 'ACTIVE' AND w."deletedAt" IS NULL
         AND w."defaultRoleId" IS NOT NULL AND w."workspaceCustomApplicationId" IS NOT NULL
         AND (SELECT count(*) FROM core."objectMetadata" o WHERE o."workspaceId" = w.id
              AND o."isActive" AND o."nameSingular" IN ('company', 'person', 'workspaceMember')) = 3
       ORDER BY (SELECT count(*) FROM core."userWorkspace" m WHERE m."workspaceId" = w.id) DESC, w.id
       LIMIT 1`,
    );

    expect(fixture).toBeDefined();
    workspaceId = fixture.workspaceId;
    workspaceSchema = fixture.databaseSchema;
    expect(workspaceSchema).toMatch(/^workspace_[a-z0-9]+$/);
    systemAuth = buildSystemAuthContext(workspaceId);
    manager = getAppProviderByClassName<WorkspaceOrmManager>(
      'WorkspaceOrmManager',
    );

    const roles = getAppProviderByClassName<RoleService>('RoleService');
    const adminRole = (await roles.getWorkspaceRoles(workspaceId)).find(
      ({ label, canUpdateAllSettings }) =>
        label === 'Admin' && canUpdateAllSettings,
    );
    jestExpectToBeDefined(adminRole);

    const keys = getAppProviderByClassName<JwtKeyManagerService>(
      'JwtKeyManagerService',
    );
    // The DEV archive's private key stays encrypted and untouched; only this harness trusts the fixture key.
    const fixtureKeyId = randomUUID();
    const { privateKey, publicKey } = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
    });
    const publicKeyPem = publicKey
      .export({ format: 'pem', type: 'spki' })
      .toString();
    const signingKey = jest
      .spyOn(keys, 'getCurrentSigningKey')
      .mockResolvedValue({
        id: fixtureKeyId,
        privateKeyPem: privateKey
          .export({ format: 'pem', type: 'pkcs8' })
          .toString(),
      });
    const verificationKey = jest
      .spyOn(keys, 'getValidPublicKeyPemById')
      .mockImplementation(async (keyId) =>
        keyId === fixtureKeyId ? publicKeyPem : null,
      );
    const webhookQueue = global.app.get<MessageQueueService>(
      getQueueToken(MessageQueue.webhookQueue),
    );
    const webhookEnqueue = jest
      .spyOn(webhookQueue, 'add')
      .mockResolvedValue(undefined);
    restoreSigningFixture = () => {
      webhookEnqueue.mockRestore();
      signingKey.mockRestore();
      verificationKey.mockRestore();
    };

    const tokens =
      getAppProviderByClassName<AccessTokenService>('AccessTokenService');
    const issueToken = async (userId: string) =>
      (
        await tokens.generateAccessToken({
          userId,
          workspaceId,
          authProvider: AuthProviderEnum.Password,
        })
      ).token;

    const applications =
      getAppProviderByClassName<ApplicationService>('ApplicationService');
    const { workspaceCustomFlatApplication } =
      await applications.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );
    const role = await roles.createRole({
      workspaceId,
      ownerFlatApplication: workspaceCustomFlatApplication,
      input: {
        label: `Company Record Access ${FIXTURE_LABEL}`,
        description:
          'Native object permissions shared by the stored rule fixtures',
        icon: 'IconSettings',
        canUpdateAllSettings: false,
        canAccessAllTools: true,
        canReadAllObjectRecords: true,
        canUpdateAllObjectRecords: true,
        canSoftDeleteAllObjectRecords: true,
        canDestroyAllObjectRecords: true,
        canBeAssignedToUsers: true,
        canBeAssignedToAgents: false,
        canBeAssignedToApiKeys: false,
      },
    });

    roleId = role.id;

    await global.testDataSource.transaction(async (databaseManager) => {
      for (const { userId, userWorkspaceId } of FIXTURE_MEMBERS) {
        await databaseManager.query(
          'INSERT INTO core."user" (id, email, "firstName", "isEmailVerified") VALUES ($1, $2, $3, true)',
          [userId, `${userId}@example.invalid`, 'Record access fixture'],
        );
        await databaseManager.query(
          'INSERT INTO core."userWorkspace" (id, "workspaceId", "userId") VALUES ($1, $2, $3)',
          [userWorkspaceId, workspaceId, userId],
        );
      }
    });
    fixtureUsersCreated = true;

    await manager.executeInWorkspaceContext(async () => {
      const members = manager.getRepository(
        'workspaceMember',
        { shouldBypassPermissionChecks: true },
        { shouldSkipEventEmission: true },
      );
      await members.insert(
        FIXTURE_MEMBERS.map(({ userId, memberId }) => ({
          id: memberId,
          userId,
          userEmail: `${userId}@example.invalid`,
          name: { firstName: 'Record access fixture' },
        })),
      );
    }, systemAuth);

    const cache = getAppProviderByClassName<WorkspaceCacheService>(
      'WorkspaceCacheService',
    );
    await cache.invalidateAndRecompute(workspaceId, [
      'flatWorkspaceMemberMaps',
    ]);

    const userRoles =
      getAppProviderByClassName<UserRoleService>('UserRoleService');
    const [member, otherMember, admin] = FIXTURE_MEMBERS;
    await userRoles.assignRoleToManyUserWorkspace({
      workspaceId,
      roleId,
      userWorkspaceIds: [member.userWorkspaceId, otherMember.userWorkspaceId],
    });
    await userRoles.assignRoleToManyUserWorkspace({
      workspaceId,
      roleId: adminRole.id,
      userWorkspaceIds: [admin.userWorkspaceId],
    });
    [memberToken, otherMemberToken, adminToken] = await Promise.all(
      FIXTURE_MEMBERS.map(({ userId }) => issueToken(userId)),
    );

    // Only the disposable CI database lacks the custom object from the original fixture.
    // Use the same workspace and authenticated metadata API as the suite.
    if (runtimeEnv.F00_SEED_EVENT_LEAD === 'true') {
      expect(runtimeEnv.RUNNER_ENVIRONMENT).toBe('github-hosted');
      expect(runtimeEnv.ACCESS01_RESTART_STAGE).toBe('save');
      const [memberObject] = await global.testDataSource.query(
        `SELECT id FROM core."objectMetadata"
         WHERE "workspaceId" = $1 AND "nameSingular" = 'workspaceMember' AND "isActive"`,
        [workspaceId],
      );

      jestExpectToBeDefined(memberObject);
      const objectResponse = await makeMetadataAPIRequest(
        createOneObjectMetadataQueryFactory({
          input: {
            nameSingular: 'eventLead',
            namePlural: 'eventLeads',
            labelSingular: 'Event Lead',
            labelPlural: 'Event Leads',
            icon: 'IconUser',
          },
          expectToFail: false,
        }),
        adminToken,
      );

      expect(objectResponse.body.errors).toBeUndefined();
      const leadId = objectResponse.body.data.createOneObject.id;

      jestExpectToBeDefined(leadId);
      const fieldResponse = await makeMetadataAPIRequest(
        createOneFieldMetadataQueryFactory({
          input: {
            name: 'assignedTo',
            label: 'Assigned To',
            isLabelSyncedWithName: false,
            type: FieldMetadataType.RELATION,
            objectMetadataId: leadId,
            relationCreationPayload: {
              type: RelationType.MANY_TO_ONE,
              targetObjectMetadataId: memberObject.id,
              targetFieldLabel: 'Assigned Event Leads',
              targetFieldIcon: 'IconUser',
            },
          },
          expectToFail: false,
        }),
        adminToken,
      );

      expect(fieldResponse.body.errors).toBeUndefined();
      jestExpectToBeDefined(fieldResponse.body.data.createOneField.id);
      const [companyObject] = await global.testDataSource.query(
        `SELECT id FROM core."objectMetadata"
         WHERE "workspaceId" = $1 AND "nameSingular" = 'company' AND "isActive"`,
        [workspaceId],
      );

      jestExpectToBeDefined(companyObject);
      const codeResponse = await makeMetadataAPIRequest(
        createOneFieldMetadataQueryFactory({
          input: {
            name: 'customerCode',
            label: 'Customer Code',
            type: FieldMetadataType.TEXT,
            objectMetadataId: companyObject.id,
          },
          expectToFail: false,
        }),
        adminToken,
      );

      expect(codeResponse.body.errors).toBeUndefined();
      jestExpectToBeDefined(codeResponse.body.data.createOneField.id);

      const flags =
        getAppProviderByClassName<FeatureFlagService>('FeatureFlagService');

      await flags.upsertWorkspaceFeatureFlag({
        workspaceId,
        featureFlag: FeatureFlagKey.IS_INDEPENDENT_RECORD_ACCESS_ENABLED,
        value: true,
      });
    }

    const context = await tokens.validateToken(memberToken);
    const { user, workspace, userWorkspaceId, workspaceMember } = context;
    jestExpectToBeDefined(user);
    jestExpectToBeDefined(workspace);
    jestExpectToBeDefined(userWorkspaceId);
    jestExpectToBeDefined(workspaceMember);
    expect(workspaceMember.id).toBe(OWN_MEMBER);
    userAuth = {
      type: 'user',
      user,
      workspace,
      userWorkspaceId,
      workspaceMember,
      workspaceMemberId: workspaceMember.id,
    };

    await withUser(async (company) => {
      const builder = company.createQueryBuilder();
      const where = jest.spyOn(builder, 'where');
      const createBuilder = jest
        .spyOn(company, 'createQueryBuilder')
        .mockReturnValue(builder);
      try {
        // This read builds both the object and operator inside the running application.
        await company['resolveWritableRecordIds']({
          ids: [randomUUID()],
          operationType: 'update',
        });
        const nativeCriteria = where.mock.calls[0]?.[0] as {
          id: FindOperator<string[]>;
        };
        const CriteriaObject: ObjectConstructor =
          Object.getPrototypeOf(nativeCriteria).constructor;
        const NativeFindOperator = nativeCriteria.id
          .constructor as typeof FindOperator;
        whereId = (id) =>
          CriteriaObject.assign(new CriteriaObject(), {
            id:
              typeof id === 'string'
                ? id
                : new NativeFindOperator('in', id, true, true),
          });
      } finally {
        createBuilder.mockRestore();
        where.mockRestore();
      }
    });

    fixtureRecordsStarted = true;
    await withSystem(async (company, person) => {
      await company.insert([
        {
          id: OWN_COMPANY,
          name: `${FIXTURE_LABEL} A`,
          accountOwnerId: OWN_MEMBER,
        },
        {
          id: OTHER_COMPANY,
          name: `${FIXTURE_LABEL} B`,
          accountOwnerId: OTHER_MEMBER,
        },
        {
          id: UNOWNED_COMPANY,
          name: `${FIXTURE_LABEL} C`,
          accountOwnerId: null,
        },
        ...ADDITIONAL_COMPANIES.map((id) => ({
          id,
          name: 'Query-count fixture',
          accountOwnerId: OWN_MEMBER,
        })),
      ]);
      await person.insert([
        { id: OWN_PERSON, companyId: OWN_COMPANY },
        { id: OTHER_PERSON, companyId: OTHER_COMPANY },
      ]);
    });
  }, 60000);

  afterEach(async () => {
    for (const objectMetadataId of ruleObjectsToClear) {
      const cleared = await saveStorageRules(objectMetadataId, []);

      expect(cleared.body.errors).toBeUndefined();
      ruleObjectsToClear.delete(objectMetadataId);
    }
  });

  afterAll(async () => {
    if (fixtureRecordsStarted) {
      await withSystem(async (company, person) => {
        await person.delete(whereId([OWN_PERSON, OTHER_PERSON]));
        await company.delete(
          whereId([
            ...COMPANY_IDS,
            ...ADDITIONAL_COMPANIES,
            ...WRITE_COMPANIES,
          ]),
        );
      });
    }

    if (roleId) {
      const roles = getAppProviderByClassName<RoleService>('RoleService');
      await roles.deleteRole({ workspaceId, roleId });
    }
    if (fixtureUsersCreated) {
      await manager.executeInWorkspaceContext(async () => {
        const members = manager.getRepository(
          'workspaceMember',
          { shouldBypassPermissionChecks: true },
          { shouldSkipEventEmission: true },
        );
        await members.delete(FIXTURE_MEMBERS.map(({ memberId }) => memberId));
      }, systemAuth);
      await global.testDataSource.transaction(async (databaseManager) => {
        const userWorkspaceIds = FIXTURE_MEMBERS.map(
          ({ userWorkspaceId }) => userWorkspaceId,
        );
        await databaseManager.query(
          'DELETE FROM core."roleTarget" WHERE "userWorkspaceId" = ANY($1::uuid[])',
          [userWorkspaceIds],
        );
        await databaseManager.query(
          'DELETE FROM core."userWorkspace" WHERE id = ANY($1::uuid[])',
          [userWorkspaceIds],
        );
        await databaseManager.query(
          'DELETE FROM core."user" WHERE id = ANY($1::uuid[])',
          [FIXTURE_MEMBERS.map(({ userId }) => userId)],
        );
      });
    }
    restoreSigningFixture?.();
  }, 60000);

  it('keeps native behavior off and scopes list, pagination, lookup, count, search, and joins', async () => {
    expect(getListedIds(await list())).toEqual(COMPANY_IDS);

    expect(getListedIds(await list())).toEqual(COMPANY_IDS);
    expect(getListedIds(await listCompanies(otherMemberToken))).toEqual(
      COMPANY_IDS,
    );
    const firstPage = await list(1);

    expect(getListedIds(firstPage)).toEqual([OWN_COMPANY]);
    expect(firstPage.body.data.companies.pageInfo.hasNextPage).toBe(true);
    expect(
      getListedIds(
        await list(2, firstPage.body.data.companies.pageInfo.endCursor),
      ),
    ).toEqual([OTHER_COMPANY, UNOWNED_COMPANY]);

    await saveCompanyOwnershipMode('OWN');
    expect(getListedIds(await list(1))).toEqual([OWN_COMPANY]);
    expect(getListedIds(await listCompanies(otherMemberToken))).toEqual([
      OTHER_COMPANY,
    ]);
    expect(
      (await getCompany(memberToken, OWN_COMPANY)).body.data.company,
    ).toEqual({
      id: OWN_COMPANY,
    });
    expect(
      (await getCompany(memberToken, OTHER_COMPANY)).body.data?.company ?? null,
    ).toBeNull();

    const searchResult = await search({
      searchInput: FIXTURE_LABEL,
      limit: 10,
      includedObjectNameSingulars: ['company'],
      accessToken: memberToken,
    });

    expect(searchResult.errors).toBeUndefined();
    expect(
      searchResult.data?.search.edges.map(({ node }) => node.recordId),
    ).toEqual([OWN_COMPANY]);

    await withUser(async (company, person) => {
      expect(
        await company
          .createQueryBuilder('companyProbe')
          .where(whereId(COMPANY_IDS))
          .getCount(),
      ).toBe(1);
      expect(
        await person
          .createQueryBuilder('personProbe')
          .where(whereId([OWN_PERSON, OTHER_PERSON]))
          .innerJoin('personProbe.company', 'companyProbe')
          .getCount(),
      ).toBe(1);
      expect(
        await person
          .createQueryBuilder()
          .where(whereId([OWN_PERSON, OTHER_PERSON]))
          .getCount(),
      ).toBe(2);
    });

    await saveCompanyOwnershipMode('NONE');
    expect(getListedIds(await list())).toEqual([]);
    await withUser(async (_, person) => {
      expect(
        await person
          .createQueryBuilder()
          .where(whereId([OWN_PERSON, OTHER_PERSON]))
          .getCount(),
      ).toBe(2);
    });
  });

  it('intersects stored role rules with shares and inherits the resulting Company access', async () => {
    const sourceId = randomUUID();
    const recordShareService =
      getAppProviderByClassName<RecordShareService>('RecordShareService');
    const { company } = await getStorageTargets();
    const share = (recordId: string) =>
      recordShareService.insertMany({
        workspaceId,
        recordShares: [
          {
            recordId,
            objectMetadataId: company.id,
            principalId: userAuth.workspaceMemberId,
            principalType: RecordSharePrincipalType.WORKSPACE_MEMBER,
            accessLevel: RecordShareAccessLevel.READ,
            rowCause: RecordShareRowCause.MANUAL,
            sourceId,
          },
        ],
      });

    const read = () =>
      withUser(async (companyRepository, personRepository) => {
        const companyOptions = companyRepository['options'];
        const personOptions = personRepository['options'];
        const { internalContext } = companyOptions;
        const companyField = Object.values(
          internalContext.flatFieldMetadataMaps.byUniversalIdentifier,
        ).find(
          (field) =>
            field?.objectMetadataId === personOptions.flatObjectMetadata.id &&
            field.name === 'company',
        );

        jestExpectToBeDefined(companyField);
        const privateCompany = {
          ...companyOptions.flatObjectMetadata,
          readability: MetadataReadability.PRIVATE,
        };
        const inheritedPerson = {
          ...personOptions.flatObjectMetadata,
          readability: MetadataReadability.INHERITED,
          readabilityParentFieldUniversalIdentifiers: [
            companyField.universalIdentifier,
          ],
        };
        // Keep the two fixture policies local to these repository instances.
        const sharingContext = {
          ...internalContext,
          isRecordSharingEnabled: true,
          flatObjectMetadataMaps: {
            ...internalContext.flatObjectMetadataMaps,
            byUniversalIdentifier: {
              ...internalContext.flatObjectMetadataMaps.byUniversalIdentifier,
              [privateCompany.universalIdentifier]: privateCompany,
              [inheritedPerson.universalIdentifier]: inheritedPerson,
            },
          },
        };
        const readIds = async (
          repository: WorkspaceRepository,
          flatObjectMetadata: FlatObjectMetadata,
          ids: string[],
        ) => {
          const Repository =
            repository.constructor as typeof WorkspaceRepository;
          const scopedRepository = new Repository({
            ...repository['options'],
            flatObjectMetadata,
            internalContext: sharingContext,
          });

          const rows = await scopedRepository
            .createQueryBuilder()
            .where(whereId(ids))
            .getMany();

          return rows.map(({ id }) => id);
        };

        return {
          companies: await readIds(
            companyRepository,
            privateCompany,
            COMPANY_IDS,
          ),
          people: await readIds(personRepository, inheritedPerson, [
            OWN_PERSON,
            OTHER_PERSON,
          ]),
        };
      });

    try {
      await share(OTHER_COMPANY);
      expect(await read()).toEqual({
        companies: [OTHER_COMPANY],
        people: [OTHER_PERSON],
      });

      await saveCompanyOwnershipMode('OWN');
      expect(await read()).toEqual({ companies: [], people: [] });

      await share(OWN_COMPANY);
      expect(await read()).toEqual({
        companies: [OWN_COMPANY],
        people: [OWN_PERSON],
      });
    } finally {
      await recordShareService.deleteBySourceId({ workspaceId, sourceId });
    }
  });

  it('executes the same number of SQL queries for one or ten returned Company rows', async () => {
    await saveCompanyOwnershipMode('OWN');
    await withUser(async (company) => {
      const executor = company['options'].executor as PoolQueryExecutor;
      const query = jest.spyOn(executor, 'execute');

      try {
        const read = (limit: number) =>
          company
            .createQueryBuilder()
            .where(whereId([OWN_COMPANY, ...ADDITIONAL_COMPANIES]))
            .take(limit)
            .getMany();

        expect(await read(1)).toHaveLength(1);
        const oneRowQueryCount = query.mock.calls.length;

        query.mockClear();
        expect(await read(10)).toHaveLength(10);
        expect(oneRowQueryCount).toBe(1);
        expect(query).toHaveBeenCalledTimes(oneRowQueryCount);
      } finally {
        query.mockRestore();
      }
    });
  });

  it('validates formatted writes and leaves the database unchanged when denied', async () => {
    const [ownedWrite, anotherOwnedWrite, deniedInsert] = WRITE_COMPANIES;

    await saveCompanyOwnershipMode('OWN');
    await withUser(async (company) => {
      expect(
        (
          await company.insert({
            id: ownedWrite,
            name: 'Owned write',
            accountOwnerId: OWN_MEMBER.toUpperCase(),
          })
        ).identifiers,
      ).toEqual([{ id: ownedWrite }]);
      await expect(
        company.insert([
          { id: anotherOwnedWrite, accountOwnerId: OWN_MEMBER },
          { id: deniedInsert, accountOwnerId: null },
        ]),
      ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
      const verification = new Client({
        connectionString: runtimeEnv.PG_DATABASE_URL,
        options: '-c default_transaction_read_only=on',
      });
      try {
        await verification.connect();
        const database = await verification.query<{ name: string }>(
          'SELECT current_database() AS name',
        );
        expect(database.rows).toEqual([{ name: 'crm_company_access_test' }]);
        const records = await verification.query<{ id: string }>(
          `SELECT id FROM "${workspaceSchema}".company WHERE id = ANY($1::uuid[])`,
          [[ownedWrite, anotherOwnedWrite, deniedInsert]],
        );
        expect(records.rows).toEqual([{ id: ownedWrite }]);
      } finally {
        await verification.end();
      }
      expect(await company.findOneBy(whereId(anotherOwnedWrite))).toBeNull();

      await company.save({
        id: anotherOwnedWrite,
        name: 'Another owned write',
        accountOwnerId: OWN_MEMBER,
      });
      await company.upsert({ id: ownedWrite, name: 'Owned upsert' }, ['id']);
      await expect(
        company.upsert({ id: OTHER_COMPANY, name: 'Denied' }, ['id']),
      ).rejects.toMatchObject(DENIED);
      await expect(
        company.save({ id: ownedWrite, accountOwnerId: OTHER_MEMBER }),
      ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
      await expect(
        company.update(ownedWrite, { accountOwnerId: null }),
      ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
      await expect(
        company.updateMany([
          { criteria: ownedWrite, partialEntity: { name: 'Must not change' } },
          {
            criteria: anotherOwnedWrite,
            partialEntity: { accountOwnerId: OTHER_MEMBER },
          },
        ]),
      ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
      await expect(
        company.updateMany([
          { criteria: ownedWrite, partialEntity: { name: 'Must not change' } },
          { criteria: OTHER_COMPANY, partialEntity: { name: 'Denied' } },
        ]),
      ).rejects.toMatchObject(DENIED);
      expect((await company.findOneBy(whereId(ownedWrite)))?.name).toBe(
        'Owned upsert',
      );

      expect(
        (
          await company.updateMany([
            {
              criteria: ownedWrite,
              partialEntity: { name: 'Owned batch update' },
            },
            {
              criteria: anotherOwnedWrite,
              partialEntity: { name: 'Owned batch update' },
            },
          ])
        ).affected,
      ).toBe(2);
      expect(
        (await company.update(ownedWrite, { name: 'Owned update' })).affected,
      ).toBe(1);
      expect(
        (await company.update(OTHER_COMPANY, { name: 'Denied' })).affected,
      ).toBe(0);
      expect((await company.softDelete(OTHER_COMPANY)).affected).toBe(0);
      expect((await company.softDelete(ownedWrite)).affected).toBe(1);
      expect((await company.restore(ownedWrite)).affected).toBe(1);
      expect((await company.delete(OTHER_COMPANY)).affected).toBe(0);
      expect((await company.delete(anotherOwnedWrite)).affected).toBe(1);
    });

    await withSystem(async (company) => {
      await company.softDelete(OTHER_COMPANY);
    });
    await withUser(async (company) => {
      expect((await company.restore(OTHER_COMPANY)).affected).toBe(0);
    });
    await withSystem(async (company) => {
      expect(await company.findOneBy(whereId(OTHER_COMPANY))).toBeNull();
      await company.restore(OTHER_COMPANY);
      expect((await company.findOneBy(whereId(OTHER_COMPANY)))?.name).toBe(
        `${FIXTURE_LABEL} B`,
      );
      expect(await company.findOneBy(whereId(deniedInsert))).toBeNull();
    });

    await saveCompanyOwnershipMode('NONE');
    await withUser(async (company) => {
      await expect(
        company.insert({ id: deniedInsert, accountOwnerId: OWN_MEMBER }),
      ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
      expect((await company.delete(ownedWrite)).affected).toBe(0);
    });
    await withSystem(async (company) => {
      expect(await company.findOneBy(whereId(deniedInsert))).toBeNull();
      expect((await company.findOneBy(whereId(ownedWrite)))?.name).toBe(
        'Owned update',
      );
    });
  });

  it('applies the same read and write contract to a custom WorkspaceMember relation', async () => {
    const [metadata] = await global.testDataSource.query(
      `SELECT o.id AS "objectId", f.id AS "ownerId"
       FROM core."objectMetadata" o
       JOIN core.workspace w ON w.id = o."workspaceId" AND w."workspaceCustomApplicationId" = o."applicationId"
       JOIN core."fieldMetadata" f ON f."objectMetadataId" = o.id AND f.name = 'assignedTo'
       WHERE o."workspaceId" = $1 AND o."nameSingular" = 'eventLead'`,
      [workspaceId],
    );

    jestExpectToBeDefined(metadata);

    const owned = randomUUID();
    const other = randomUUID();
    const ids = [owned, other];

    try {
      await withLeadRepository(true, async (lead) => {
        const actor = { name: 'Record access fixture' };

        await lead.insert(
          [
            { id: owned, assignedToId: OWN_MEMBER },
            { id: other, assignedToId: OTHER_MEMBER },
          ].map((record) => ({
            ...record,
            name: FIXTURE_LABEL,
            createdBy: actor,
            updatedBy: actor,
          })),
        );
      });

      await saveOwnershipMode(metadata.objectId, metadata.ownerId, 'OWN');

      await withLeadRepository(false, async (lead) => {
        expect((await lead.findBy(whereId(ids))).map(({ id }) => id)).toEqual([
          owned,
        ]);
        await expect(
          lead.updateMany([
            { criteria: owned, partialEntity: { name: 'must roll back' } },
            { criteria: other, partialEntity: { name: 'not permitted' } },
          ]),
        ).rejects.toMatchObject(DENIED);
        await expect(
          lead.update(owned, { assignedToId: OTHER_MEMBER }),
        ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
        expect((await lead.findOneBy(whereId(owned)))?.name).toBe(
          FIXTURE_LABEL,
        );
        expect((await lead.softDelete(owned)).affected).toBe(1);
        expect((await lead.restore(owned)).affected).toBe(1);
      });
      await withLeadRepository(true, async (lead) => {
        expect((await lead.findOneBy(whereId(other)))?.name).toBe(
          FIXTURE_LABEL,
        );
      });
    } finally {
      await withLeadRepository(true, async (lead) => {
        await lead.delete(whereId(ids));
      });
    }
  });

  it('enforces stored Role/Object rules without a test mapping', async () => {
    const objects: { name: string; id: string; fieldId: string }[] =
      await global.testDataSource.query(
        `SELECT o."nameSingular" AS name, o.id, f.id AS "fieldId"
         FROM core."objectMetadata" o
         JOIN core."fieldMetadata" f ON f."objectMetadataId" = o.id AND f.name = 'name'
         WHERE o."workspaceId" = $1 AND o."nameSingular" IN ('company', 'eventLead', 'workspaceMember')`,
        [workspaceId],
      );
    const company = objects.find(({ name }) => name === 'company');
    const lead = objects.find(({ name }) => name === 'eventLead');
    const member = objects.find(({ name }) => name === 'workspaceMember');

    jestExpectToBeDefined(company);
    jestExpectToBeDefined(lead);
    jestExpectToBeDefined(member);

    const save = (
      objectMetadataId: string,
      predicates: UpsertRowLevelPermissionPredicatesInput['predicates'],
      token = adminToken,
    ) =>
      makeMetadataAPIRequest(
        upsertRowLevelPermissionPredicatesQueryFactory({
          input: { roleId, objectMetadataId, predicates, predicateGroups: [] },
        }),
        token,
      );
    const condition = (
      fieldMetadataId: string,
      value: string,
      id?: string,
    ) => ({
      id,
      fieldMetadataId,
      operand: RowLevelPermissionPredicateOperand.CONTAINS,
      value,
    });
    const readRoleRules = async () => {
      const { data, errors } = await findRoles({
        gqlFields:
          'id rowLevelPermissionPredicates { id objectMetadataId value }',
        token: adminToken,
      });

      expect(errors).toBeUndefined();

      return data?.getRoles.find(({ id }) => id === roleId)
        ?.rowLevelPermissionPredicates;
    };

    const readStoredRules = () =>
      global.testDataSource.query(
        `SELECT id, "objectMetadataId", value FROM core."rowLevelPermissionPredicate"
         WHERE "workspaceId" = $1 AND "roleId" = $2 AND "deletedAt" IS NULL`,
        [workspaceId, roleId],
      );

    const companyRule = condition(company.fieldId, `${FIXTURE_LABEL} B`);
    const unauthorized = await save(company.id, [companyRule], memberToken);

    expect(unauthorized.body.errors).toEqual(expect.any(Array));
    expect(await readRoleRules()).toEqual([]);

    ruleObjectsToClear.add(company.id);
    ruleObjectsToClear.add(lead.id);
    const savedLead = await save(lead.id, [
      condition(lead.fieldId, FIXTURE_LABEL),
    ]);
    expect(savedLead.body.errors).toBeUndefined();
    const leadPredicate =
      savedLead.body.data.upsertRowLevelPermissionPredicates.predicates[0];
    const saved = await save(company.id, [
      companyRule,
      {
        fieldMetadataId: company.fieldId,
        operand: RowLevelPermissionPredicateOperand.DOES_NOT_CONTAIN,
        workspaceMemberFieldMetadataId: member.fieldId,
        workspaceMemberSubFieldName: 'firstName',
      },
    ]);
    expect(saved.body.errors).toBeUndefined();
    const predicate =
      saved.body.data.upsertRowLevelPermissionPredicates.predicates.find(
        ({ value }: { value: unknown }) => value === companyRule.value,
      );

    jestExpectToBeDefined(predicate);

    expect(await readRoleRules()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: predicate.id,
          objectMetadataId: company.id,
        }),
        expect.objectContaining({
          id: leadPredicate.id,
          objectMetadataId: lead.id,
        }),
      ]),
    );
    jest.clearAllMocks();
    const allowedName = `${FIXTURE_LABEL} B`;
    const extraCompany = WRITE_COMPANIES[2];

    await withUser(async (appRepository) => {
      const repository = traceRepository(appRepository);
      const executor = repository['options'].executor as PoolQueryExecutor;
      const query = jest.spyOn(executor, 'execute');

      try {
        const visible = await repository.findBy(whereId(COMPANY_IDS));

        expect(visible.map(({ id }) => id)).toEqual([OTHER_COMPANY]);
        expect(query).toHaveBeenCalledWith(
          expect.objectContaining({
            text: expect.stringMatching(/"company"\."name"::text ILIKE \$\d+/),
            values: expect.arrayContaining([
              `%${allowedName}%`,
              '%Record access fixture%',
            ]),
          }),
        );
      } finally {
        query.mockRestore();
      }

      const disjunction = await appRepository
        .createQueryBuilder()
        .where(whereId(OWN_COMPANY))
        .orWhere(whereId(OTHER_COMPANY))
        .getMany();

      expect(disjunction.map(({ id }) => id)).toEqual([OTHER_COMPANY]);

      await expect(
        repository.insert({ id: extraCompany, name: allowedName }),
      ).resolves.toMatchObject({
        identifiers: [{ id: extraCompany }],
      });
      await expect(
        repository.update(extraCompany, {
          name: `${allowedName} Record access fixture`,
        }),
      ).rejects.toMatchObject({ code: 'RLS_VALIDATION_FAILED' });
      await expect(
        appRepository.updateMany([
          {
            criteria: extraCompany,
            partialEntity: { name: `${allowedName} valid` },
          },
          {
            criteria: OTHER_COMPANY,
            partialEntity: { name: 'Outside the policy' },
          },
        ]),
      ).rejects.toMatchObject({ code: 'RLS_VALIDATION_FAILED' });
      const persisted = await global.testDataSource.query(
        `SELECT id, name FROM "${workspaceSchema}".company WHERE id = ANY($1::uuid[])`,
        [[extraCompany, OTHER_COMPANY]],
      );
      expect(persisted).toHaveLength(2);
      expect(persisted).toEqual(
        expect.arrayContaining([
          { id: extraCompany, name: allowedName },
          { id: OTHER_COMPANY, name: allowedName },
        ]),
      );
      expect((await repository.findOneBy(whereId(extraCompany)))?.name).toBe(
        allowedName,
      );
      expect((await repository.findOneBy(whereId(OTHER_COMPANY)))?.name).toBe(
        allowedName,
      );
      expect((await repository.delete(extraCompany)).affected).toBe(1);
    });

    const implementations = {
      resolveRowLevelPermissionRecordFilter: [
        resolveIndependentFilter,
        resolveNativeFilter,
      ],
      buildRowLevelPermissionRecordFilter: [
        buildIndependentFilter,
        buildNativeFilter,
      ],
      resolveWorkspaceMemberPredicateValue: [
        resolveIndependentMemberValue,
        resolveNativeMemberValue,
      ],
      renderRowLevelPermissionFilterToSql: [
        renderIndependentFilter,
        renderNativeFilter,
      ],
      isRecordMatchingRLSRowLevelPermissionPredicate: [
        matchIndependentPredicate,
        matchNativePredicate,
      ],
      validateRLSPredicatesForRecords: [
        validateIndependentWrites,
        validateNativeWrites,
      ],
    };

    expect(
      Object.fromEntries(
        Object.entries(implementations).map(
          ([contract, [independent, native]]) => [
            contract,
            {
              independent: jest.mocked(independent).mock.calls.length > 0,
              native: jest.mocked(native).mock.calls.length,
            },
          ],
        ),
      ),
    ).toEqual(
      Object.fromEntries(
        Object.keys(implementations).map((contract) => [
          contract,
          { independent: true, native: 0 },
        ]),
      ),
    );

    expect(getListedIds(await list())).toEqual([OTHER_COMPANY]);

    const leadRecordId = randomUUID();
    const hiddenLeadRecordId = randomUUID();
    const leadIds = [leadRecordId, hiddenLeadRecordId];

    try {
      await withLeadRepository(true, async (repository) => {
        const actor = { name: 'Record access fixture' };

        await repository.insert(
          [
            { id: leadRecordId, name: FIXTURE_LABEL },
            { id: hiddenLeadRecordId, name: 'Outside the policy' },
          ].map((record) => ({
            ...record,
            createdBy: actor,
            updatedBy: actor,
            assignedToId: OWN_MEMBER,
          })),
        );
      });
      await withLeadRepository(false, async (appRepository) => {
        jest.clearAllMocks();
        const repository = traceRepository(appRepository);

        const visible = await appRepository.findBy(whereId(leadIds));
        expect(visible.map(({ id }) => id)).toEqual([leadRecordId]);
        expect(
          (await repository.findBy(whereId(leadIds))).map(({ id }) => id),
        ).toEqual([leadRecordId]);
        const options = repository['options'];
        const runInNewTransaction = options.runInNewTransaction;
        const traceTransaction = jest
          .spyOn(options, 'runInNewTransaction')
          .mockImplementation((work) =>
            runInNewTransaction((transactional) =>
              work(traceRepository(transactional)),
            ),
          );

        try {
          await expect(
            repository.update(leadRecordId, {
              name: `${FIXTURE_LABEL} allowed`,
            }),
          ).resolves.toMatchObject({ affected: 1 });
        } finally {
          traceTransaction.mockRestore();
        }
        await expect(
          appRepository.update(leadRecordId, { name: 'Outside the policy' }),
        ).rejects.toMatchObject({ code: 'RLS_VALIDATION_FAILED' });
        expect((await repository.findOneBy(whereId(leadRecordId)))?.name).toBe(
          `${FIXTURE_LABEL} allowed`,
        );
        expect(renderIndependentFilter).toHaveBeenCalledWith(
          expect.objectContaining({
            objectMetadata: expect.objectContaining({ id: lead.id }),
          }),
        );
        expect(validateRecordsAgainstRLSFilter).toHaveBeenCalledWith(
          expect.objectContaining({
            objectMetadata: expect.objectContaining({ id: lead.id }),
          }),
        );
        expect(renderNativeFilter).not.toHaveBeenCalled();
        expect(validateNativeWrites).not.toHaveBeenCalled();
      });
    } finally {
      await withLeadRepository(true, async (repository) => {
        await repository.delete(whereId(leadIds));
      });
    }

    jest.clearAllMocks();
    await withUser(async (repository) => {
      const visible = await traceRepository(repository).findBy(
        whereId(COMPANY_IDS),
      );

      expect(visible.map(({ id }) => id)).toEqual([OTHER_COMPANY]);
    });
    expect(resolveIndependentFilter).toHaveBeenCalled();
    expect(renderIndependentFilter).toHaveBeenCalled();
    expect(resolveNativeFilter).not.toHaveBeenCalled();
    expect(renderNativeFilter).not.toHaveBeenCalled();

    const rejected = await save(company.id, [
      condition(company.fieldId, `${FIXTURE_LABEL} A`, predicate.id),
      condition(lead.fieldId, FIXTURE_LABEL),
    ]);
    expect(rejected.body.errors).toEqual(expect.any(Array));
    expect(await readStoredRules()).toEqual(
      expect.arrayContaining([
        {
          id: predicate.id,
          objectMetadataId: company.id,
          value: `${FIXTURE_LABEL} B`,
        },
        {
          id: leadPredicate.id,
          objectMetadataId: lead.id,
          value: FIXTURE_LABEL,
        },
      ]),
    );
    expect(getListedIds(await list())).toEqual([OTHER_COMPANY]);
    expect(await readRoleRules()).toContainEqual(
      expect.objectContaining({
        id: predicate.id,
        value: `${FIXTURE_LABEL} B`,
      }),
    );

    const nativeService =
      getAppProviderByClassName<RowLevelPermissionPredicateService>(
        'RowLevelPermissionPredicateService',
      );
    const providers = [
      [
        'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service',
        'WorkspaceMigrationValidateBuildAndRunService',
        nativeService['workspaceMigrationValidateBuildAndRunService'],
      ],
      [
        'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service',
        'WorkspaceManyOrAllFlatEntityMapsCacheService',
        nativeService['flatEntityMapsCacheService'],
      ],
      [
        'src/engine/workspace-cache/services/workspace-cache.service',
        'WorkspaceCacheService',
        nativeService['workspaceCacheService'],
      ],
      [
        'src/engine/core-modules/billing/services/billing.service',
        'BillingService',
        nativeService['billingService'],
      ],
      [
        'src/engine/core-modules/application/application.service',
        'ApplicationService',
        nativeService['applicationService'],
      ],
      [
        'src/engine/core-modules/enterprise/services/enterprise-plan.service',
        'EnterprisePlanService',
        nativeService['enterprisePlanService'],
      ],
    ] as const;

    // Resolve constructor tokens from the app rather than bootstrapping its dependencies in Jest.
    for (const [moduleName, token, provider] of providers) {
      jest.doMock(moduleName, () => ({ [token]: provider.constructor }));
    }

    const { RowLevelPermissionPredicateService: TraceablePredicateService } =
      jest.requireActual<
        typeof import('src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service')
      >(
        'src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service',
      );
    const tracedService = new TraceablePredicateService(
      providers[0][2],
      providers[1][2],
      providers[2][2],
      providers[3][2],
      providers[4][2],
      providers[5][2],
    );

    for (const [moduleName] of providers) {
      jest.dontMock(moduleName);
    }
    const legacyComputations = tracedService as unknown as {
      computePredicateGroupOperations: typeof computePredicateGroupOperations;
      computePredicateOperations: typeof computePredicateOperations;
    };
    const legacyGroups = jest.spyOn(
      legacyComputations,
      'computePredicateGroupOperations',
    );
    const legacyPredicates = jest.spyOn(
      legacyComputations,
      'computePredicateOperations',
    );
    const parentGroupId = randomUUID();
    const childGroupId = randomUUID();
    const parentGroup = {
      id: parentGroupId,
      objectMetadataId: company.id,
      logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
    };
    const childGroup = {
      ...parentGroup,
      id: childGroupId,
      parentRowLevelPermissionPredicateGroupId: parentGroupId,
    };
    const updatedPredicate = {
      ...condition(company.fieldId, `${FIXTURE_LABEL} A`, predicate.id),
      rowLevelPermissionPredicateGroupId: childGroupId,
    };

    const saveGroups = (input: UpsertRowLevelPermissionPredicatesInput) =>
      makeMetadataAPIRequest(
        upsertRowLevelPermissionPredicatesQueryFactory({ input }),
        adminToken,
      );
    const input = {
      roleId,
      objectMetadataId: company.id,
      predicates: [updatedPredicate],
      predicateGroups: [parentGroup, childGroup],
    };
    // The HTTP app and Jest load separate module registries.
    const traceUpsert = jest
      .spyOn(nativeService, 'upsertRowLevelPermissionPredicates')
      .mockImplementation(
        tracedService.upsertRowLevelPermissionPredicates.bind(tracedService),
      );

    try {
      const updated = await saveGroups(input);

      expect(updated.body.errors).toBeUndefined();
      expect(
        updated.body.data.upsertRowLevelPermissionPredicates,
      ).toMatchObject({
        predicates: [
          expect.objectContaining({
            id: predicate.id,
            rowLevelPermissionPredicateGroupId: childGroupId,
          }),
        ],
        predicateGroups: expect.arrayContaining([
          expect.objectContaining(parentGroup),
          expect.objectContaining(childGroup),
        ]),
      });
      expect(computePredicateGroupOperations).toHaveBeenCalledTimes(1);
      expect(computePredicateOperations).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(computePredicateOperations).mock.calls[0][0]
          .flatRowLevelPermissionPredicateGroupMaps,
      ).toBe(
        jest.mocked(computePredicateGroupOperations).mock.results[0].value
          .flatRowLevelPermissionPredicateGroupMaps,
      );
      expect(legacyGroups).not.toHaveBeenCalled();
      expect(legacyPredicates).not.toHaveBeenCalled();
    } finally {
      traceUpsert.mockRestore();
      legacyGroups.mockRestore();
      legacyPredicates.mockRestore();
    }

    const edited = await saveGroups({
      ...input,
      predicateGroups: [
        parentGroup,
        { ...childGroup, positionInRowLevelPermissionPredicateGroup: 2 },
      ],
    });

    expect(edited.body.errors).toBeUndefined();
    expect(
      edited.body.data.upsertRowLevelPermissionPredicates.predicateGroups,
    ).toContainEqual(
      expect.objectContaining({
        id: childGroupId,
        positionInRowLevelPermissionPredicateGroup: 2,
      }),
    );
    expect(getListedIds(await list())).toEqual([OWN_COMPANY]);

    const removed = await save(company.id, []);
    expect(removed.body.errors).toBeUndefined();
    expect(getListedIds(await list())).toHaveLength(3);
    expect(await readRoleRules()).toEqual([
      expect.objectContaining({
        id: leadPredicate.id,
        objectMetadataId: lead.id,
      }),
    ]);
  });

  const getStorageTargets = async () => {
    const targets: {
      name: string;
      plural: string;
      id: string;
      fieldId: string;
    }[] = await global.testDataSource.query(
      `SELECT object."nameSingular" AS name, object."namePlural" AS plural, object.id, field.id AS "fieldId"
         FROM core."objectMetadata" object
         JOIN core."fieldMetadata" field ON field."objectMetadataId" = object.id
         WHERE object."workspaceId" = $1 AND field.name = 'name'
           AND object."nameSingular" IN ('company', 'eventLead')`,
      [workspaceId],
    );
    const company = targets.find(({ name }) => name === 'company');
    const lead = targets.find(({ name }) => name === 'eventLead');

    jestExpectToBeDefined(company);
    jestExpectToBeDefined(lead);

    return { company, lead };
  };

  const saveStorageRules = (
    objectMetadataId: string,
    predicates: UpsertRowLevelPermissionPredicatesInput['predicates'],
    targetRoleId = roleId,
  ) =>
    makeMetadataAPIRequest(
      upsertRowLevelPermissionPredicatesQueryFactory({
        input: {
          roleId: targetRoleId,
          objectMetadataId,
          predicates,
          predicateGroups: [],
        },
      }),
      adminToken,
    );

  const currentMemberPredicate = (fieldMetadataId: string) => ({
    fieldMetadataId,
    operand: RowLevelPermissionPredicateOperand.IS,
    value: JSON.stringify({
      isCurrentWorkspaceMemberSelected: true,
      selectedRecordIds: [],
    }),
  });

  const saveOwnershipMode = async (
    objectMetadataId: string,
    fieldMetadataId: string,
    mode: 'OWN' | 'NONE',
  ) => {
    const own = currentMemberPredicate(fieldMetadataId);
    const predicates =
      mode === 'OWN'
        ? [own]
        : [own, { ...own, operand: RowLevelPermissionPredicateOperand.IS_NOT }];

    ruleObjectsToClear.add(objectMetadataId);
    const saved = await saveStorageRules(objectMetadataId, predicates);

    expect(saved.body.errors).toBeUndefined();
  };

  const getCompanyOwnerField = async (companyId: string) => {
    const [owner] = await global.testDataSource.query<{ id: string }[]>(
      `SELECT id FROM core."fieldMetadata"
       WHERE "objectMetadataId" = $1 AND name = 'accountOwner' AND "isActive" = TRUE`,
      [companyId],
    );

    jestExpectToBeDefined(owner);

    return owner;
  };

  const saveCompanyOwnershipMode = async (mode: 'OWN' | 'NONE') => {
    const { company } = await getStorageTargets();
    const owner = await getCompanyOwnerField(company.id);

    await saveOwnershipMode(company.id, owner.id, mode);
  };

  const storageCondition = (
    fieldMetadataId: string,
    value: string,
    id?: string,
  ) => ({
    fieldMetadataId,
    operand: RowLevelPermissionPredicateOperand.CONTAINS,
    value,
    id,
  });

  it('enforces ALL, OWN and NONE using stored rules for both members', async () => {
    const { company } = await getStorageTargets();
    const owner = await getCompanyOwnerField(company.id);
    const own = currentMemberPredicate(owner.id);
    const save = async (
      predicates: UpsertRowLevelPermissionPredicatesInput['predicates'],
    ) => {
      const response = await saveStorageRules(company.id, predicates);

      expect(response.body.errors).toBeUndefined();
    };
    const visible = async () => [
      getListedIds(await list()),
      getListedIds(await listCompanies(otherMemberToken)),
    ];

    expect(await visible()).toEqual([COMPANY_IDS, COMPANY_IDS]);

    try {
      await save([own]);
      expect(await visible()).toEqual([[OWN_COMPANY], [OTHER_COMPANY]]);

      await withUser(async (repository, person) => {
        expect(
          await person
            .createQueryBuilder('personProbe')
            .where(whereId([OWN_PERSON, OTHER_PERSON]))
            .innerJoin('personProbe.company', 'companyProbe')
            .getCount(),
        ).toBe(1);
        await expect(
          repository.update(OWN_COMPANY, { accountOwnerId: OTHER_MEMBER }),
        ).rejects.toMatchObject({ code: 'RLS_VALIDATION_FAILED' });
      });
      expect(
        await global.testDataSource.query(
          `SELECT "accountOwnerId" FROM "${workspaceSchema}".company WHERE id = $1`,
          [OWN_COMPANY],
        ),
      ).toEqual([{ accountOwnerId: OWN_MEMBER }]);

      // Two contradictory ungrouped predicates are intersected by the ORM.
      await save([
        own,
        { ...own, operand: RowLevelPermissionPredicateOperand.IS_NOT },
      ]);
      expect(await visible()).toEqual([[], []]);
      await withUser(async (repository) => {
        expect(
          (await repository.update(OWN_COMPANY, { name: 'Not allowed' }))
            .affected,
        ).toBe(0);
      });
    } finally {
      await save([]);
    }

    expect(await visible()).toEqual([COMPANY_IDS, COMPANY_IDS]);
  }, 60000);

  it('resolves selected role members on every request without resaving the Company rule', async () => {
    const { company } = await getStorageTargets();
    const owner = await getCompanyOwnerField(company.id);
    const roles = getAppProviderByClassName<RoleService>('RoleService');
    const userRoles =
      getAppProviderByClassName<UserRoleService>('UserRoleService');
    const applications =
      getAppProviderByClassName<ApplicationService>('ApplicationService');
    const { workspaceCustomFlatApplication } =
      await applications.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );
    const temporaryRole = await roles.createRole({
      workspaceId,
      ownerFlatApplication: workspaceCustomFlatApplication,
      input: {
        label: `Role membership fixture ${FIXTURE_LABEL}`,
        description: '',
        icon: 'IconSettings',
        canBeAssignedToUsers: true,
        canReadAllObjectRecords: true,
      },
    });
    const otherUserWorkspaceId = FIXTURE_MEMBERS[1].userWorkspaceId;
    const moveOtherMember = (targetRoleId: string) =>
      userRoles.assignRoleToManyUserWorkspace({
        workspaceId,
        roleId: targetRoleId,
        userWorkspaceIds: [otherUserWorkspaceId],
      });

    const predicate = {
      fieldMetadataId: owner.id,
      operand: RowLevelPermissionPredicateOperand.IS,
      value: JSON.stringify({ recordAccessRoleIds: [roleId] }),
    };
    const multiRoleValue = JSON.stringify({
      recordAccessRoleIds: [roleId, temporaryRole.id],
    });
    const assertStoredRule = async (
      operand: RowLevelPermissionPredicateOperand,
      value: string,
    ) => {
      const { data, errors } = await findRoles({
        gqlFields:
          'id rowLevelPermissionPredicates { objectMetadataId operand value }',
        token: adminToken,
      });

      expect(errors).toBeUndefined();
      expect(
        data?.getRoles.find(({ id }) => id === roleId)
          ?.rowLevelPermissionPredicates,
      ).toContainEqual({ objectMetadataId: company.id, operand, value });
      expect(
        await global.testDataSource.query(
          `SELECT operand, value FROM core."rowLevelPermissionPredicate"
           WHERE "workspaceId" = $1 AND "roleId" = $2
             AND "objectMetadataId" = $3 AND "deletedAt" IS NULL`,
          [workspaceId, roleId, company.id],
        ),
      ).toEqual([{ operand, value }]);
    };
    let temporaryRoleDeleted = false;

    try {
      await moveOtherMember(temporaryRole.id);
      const multiUserValue = JSON.stringify([OWN_MEMBER, OTHER_MEMBER]);
      const multiUser = await saveStorageRules(company.id, [
        { ...predicate, value: multiUserValue },
      ]);
      expect(multiUser.body.errors).toBeUndefined();
      await assertStoredRule(predicate.operand, multiUserValue);
      expect(getListedIds(await list())).toEqual([OWN_COMPANY, OTHER_COMPANY]);

      const multiRole = await saveStorageRules(company.id, [
        { ...predicate, value: multiRoleValue },
      ]);
      expect(multiRole.body.errors).toBeUndefined();
      await assertStoredRule(predicate.operand, multiRoleValue);
      expect(getListedIds(await list())).toEqual([OWN_COMPANY, OTHER_COMPANY]);

      await moveOtherMember(roleId);
      const saved = await saveStorageRules(company.id, [predicate]);
      expect(saved.body.errors).toBeUndefined();
      expect(getListedIds(await list())).toEqual([OWN_COMPANY, OTHER_COMPANY]);

      await moveOtherMember(temporaryRole.id);
      expect(getListedIds(await list())).toEqual([OWN_COMPANY]);
      await withUser(async (repository) => {
        await expect(
          repository.update(OWN_COMPANY, { accountOwnerId: OTHER_MEMBER }),
        ).rejects.toMatchObject(RLS_VALIDATION_FAILED);
      });

      await moveOtherMember(roleId);
      expect(getListedIds(await list())).toEqual([OWN_COMPANY, OTHER_COMPANY]);

      const negative = await saveStorageRules(company.id, [
        { ...predicate, operand: RowLevelPermissionPredicateOperand.IS_NOT },
      ]);
      expect(negative.body.errors).toBeUndefined();
      await assertStoredRule(
        RowLevelPermissionPredicateOperand.IS_NOT,
        predicate.value,
      );
      expect(getListedIds(await list())).toEqual([UNOWNED_COMPANY]);

      await moveOtherMember(temporaryRole.id);
      expect(getListedIds(await list())).toEqual([
        OTHER_COMPANY,
        UNOWNED_COMPANY,
      ]);
      await moveOtherMember(roleId);
      expect(getListedIds(await list())).toEqual([UNOWNED_COMPANY]);

      const invalid = await saveStorageRules(company.id, [
        {
          ...predicate,
          value: JSON.stringify({ recordAccessRoleIds: [randomUUID()] }),
        },
      ]);
      expect(invalid.body.errors).toBeDefined();
      expect(getListedIds(await list())).toEqual([UNOWNED_COMPANY]);

      const emptyRole = await saveStorageRules(company.id, [
        {
          ...predicate,
          operand: RowLevelPermissionPredicateOperand.IS_NOT,
          value: JSON.stringify({ recordAccessRoleIds: [temporaryRole.id] }),
        },
      ]);
      expect(emptyRole.body.errors).toBeUndefined();
      await assertStoredRule(
        RowLevelPermissionPredicateOperand.IS_NOT,
        JSON.stringify({ recordAccessRoleIds: [temporaryRole.id] }),
      );
      expect(getListedIds(await list())).toEqual([]);

      await roles.deleteRole({ workspaceId, roleId: temporaryRole.id });
      temporaryRoleDeleted = true;
      expect(getListedIds(await list())).toEqual([]);
    } finally {
      try {
        await moveOtherMember(roleId);
        const cleared = await saveStorageRules(company.id, []);
        expect(cleared.body.errors).toBeUndefined();
      } finally {
        if (!temporaryRoleDeleted) {
          await roles.deleteRole({ workspaceId, roleId: temporaryRole.id });
        }
      }
    }
  }, 60000);

  it('compares stored-rule write matching with PostgreSQL truth values', async () => {
    // Typed projections exercise PostgreSQL without creating tables or
    // modifying the workspace field definitions.
    const fields = [
      { name: 'searchVector', type: FieldMetadataType.TS_VECTOR },
      { name: 'price', type: FieldMetadataType.NUMERIC },
      { name: 'deadline', type: FieldMetadataType.DATE_TIME },
      { name: 'label', type: FieldMetadataType.TEXT },
      { name: 'amount', type: FieldMetadataType.CURRENCY },
    ].map(
      ({ name, type }) =>
        ({
          name,
          type,
          id: name,
          universalIdentifier: name,
        }) as FlatFieldMetadata,
    );
    const objectMetadata = {
      id: 'probe',
      nameSingular: 'probe',
      fieldIds: fields.map((field) => field.id),
    } as FlatObjectMetadata;
    const flatFieldMetadataMaps = {
      byUniversalIdentifier: Object.fromEntries(
        fields.map((field) => [field.universalIdentifier, field]),
      ),
      universalIdentifierById: Object.fromEntries(
        fields.map((field) => [field.id, field.universalIdentifier]),
      ),
      universalIdentifiersByApplicationId: {},
    };
    // Exercise the database's actual lexemes, accents and NULL semantics.
    // The in-memory write guard must not approximate this with a substring.
    const searchArgs = {
      recordFilter: { searchVector: { search: 'cafe' } },
      tableAlias: 'probe',
      objectMetadata,
      flatFieldMetadataMaps,
    };
    const vector = renderIndependentFilter(searchArgs);
    const reference = renderNativeFilter(searchArgs);

    jestExpectToBeDefined(vector);
    jestExpectToBeDefined(reference);

    const searchStatement = compileNamedParameters(
      `SELECT (${vector.sql}) IS TRUE AS matched,
              (${reference.sql}) IS TRUE AS expected
       FROM (VALUES (1, to_tsvector('simple', 'café')),
                    (2, to_tsvector('simple', 'tea')),
                    (3, NULL::tsvector)) AS probe(ordinal, "searchVector")
       ORDER BY probe.ordinal`,
      { ...vector.parameters, ...reference.parameters },
    );

    expect(
      await global.testDataSource.query(
        searchStatement.text,
        searchStatement.values,
      ),
    ).toEqual([
      { matched: true, expected: true },
      { matched: false, expected: false },
      { matched: false, expected: false },
    ]);

    const start = '2026-01-01T00:00:00.000900Z';
    const filters: RecordGqlOperationFilter[] = [
      { price: { gt: '12345678901234567890' } },
      { price: { eq: '12345678901234567890.000000000000000001' } },
      { price: { in: ['0.1', '-0.1'] } },
      { deadline: { eq: start } },
      { deadline: { gt: start } },
      { deadline: { in: [start] } },
      { label: { ilike: '%crm%' } },
      { not: { label: { eq: 'hidden' } } },
      { or: [{ label: { is: 'NULL' } }, { label: { eq: 'visible' } }] },
      { amount: { amountMicros: { gte: 1000 } } },
    ];
    const examples = [
      {
        price: '12345678901234567890.000000000000000001',
        deadline: '2026-01-01T03:30:00.001899+03:30',
        label: 'آزمون CRM',
        amountAmountMicros: 1000,
      },
      {
        price: '-0.100000000000000001',
        deadline: '2026-01-01T00:00:00.001900Z',
        label: null,
        amountAmountMicros: 999,
      },
      { price: '0.10', deadline: start, label: '', amountAmountMicros: null },
    ];
    const parameters: Record<string, unknown> = {};
    const projections = filters.map((recordFilter, index) => {
      const rendered = renderIndependentFilter({
        recordFilter,
        tableAlias: 'probe',
        objectMetadata,
        flatFieldMetadataMaps,
      });

      jestExpectToBeDefined(rendered);
      Object.assign(parameters, rendered.parameters);

      return `(${rendered.sql}) IS TRUE AS "check${index}"`;
    });
    const statement = compileNamedParameters(
      `SELECT probe.ordinal, ${projections.join(', ')}
       FROM jsonb_to_recordset(:examples::jsonb) AS probe(
         ordinal int, price numeric, deadline timestamptz,
         label text, "amountAmountMicros" bigint
       ) ORDER BY probe.ordinal`,
      {
        ...parameters,
        examples: JSON.stringify(
          examples.map((record, ordinal) => ({ ordinal, ...record })),
        ),
      },
    );
    const rows = await global.testDataSource.query(
      statement.text,
      statement.values,
    );

    expect(rows).toHaveLength(examples.length);
    for (const [ordinal, record] of examples.entries()) {
      for (const [index, filter] of filters.entries()) {
        const matched = matchIndependentPredicate({
          record,
          filter,
          flatObjectMetadata: objectMetadata,
          flatFieldMetadataMaps,
        });

        expect({ ordinal, index, matched }).toEqual({
          ordinal,
          index,
          matched: rows[ordinal][`check${index}`],
        });
      }
    }
  });

  it('rechecks a stored OR rule when another writer changes the other field', async () => {
    const { company } = await getStorageTargets();
    const [customerCode] = await global.testDataSource.query(
      `SELECT id FROM core."fieldMetadata"
       WHERE "objectMetadataId" = $1 AND name = 'customerCode' AND "isActive" = TRUE`,
      [company.id],
    );
    jestExpectToBeDefined(customerCode);
    const id = randomUUID();
    const secondId = randomUUID();
    const groupId = randomUUID();
    const initialName = `${FIXTURE_LABEL} concurrent`;
    const table = `"${workspaceSchema}".company`;

    const observeAutomaticTransaction = (
      repository: WorkspaceRepository,
      beforeUpdate: (index: number) => Promise<void>,
      counts: number[],
    ) => {
      const options = repository['options'];
      const runInNewTransaction = options.runInNewTransaction;

      return jest
        .spyOn(options, 'runInNewTransaction')
        .mockImplementation((work) =>
          runInNewTransaction(async (transactional) => {
            const executor = transactional['options'].executor;
            const execute = executor.execute.bind(executor);
            const spy = jest
              .spyOn(executor, 'execute')
              .mockImplementation(async (statement) => {
                if (!/^UPDATE\s/i.test(statement.text.trimStart())) {
                  return execute(statement);
                }

                await beforeUpdate(counts.length);

                const rows = await execute(statement);

                counts.push(rows.length);

                return rows;
              });

            try {
              return await work(transactional);
            } finally {
              spy.mockRestore();
            }
          }),
        );
    };

    try {
      const saved = await makeMetadataAPIRequest(
        upsertRowLevelPermissionPredicatesQueryFactory({
          input: {
            roleId,
            objectMetadataId: company.id,
            predicateGroups: [
              {
                id: groupId,
                objectMetadataId: company.id,
                logicalOperator:
                  RowLevelPermissionPredicateGroupLogicalOperator.OR,
              },
            ],
            predicates: [
              {
                ...storageCondition(company.fieldId, FIXTURE_LABEL),
                rowLevelPermissionPredicateGroupId: groupId,
              },
              {
                ...storageCondition(customerCode.id, 'eligible'),
                rowLevelPermissionPredicateGroupId: groupId,
              },
            ],
          },
        }),
        adminToken,
      );
      expect(saved.body.errors).toBeUndefined();

      await withSystem((repository) =>
        repository.insert({ id, name: initialName, customerCode: 'eligible' }),
      );
      await withUser(async (repository) => {
        // First prove the unchanged sibling alone permits this rename.
        expect((await repository.update(id, { name: 'Other' })).affected).toBe(
          1,
        );
        expect(
          (await repository.update(id, { name: initialName })).affected,
        ).toBe(1);

        const returnedCounts: number[] = [];
        const transaction = observeAutomaticTransaction(
          repository,
          async () => {
            // Commit B between A's snapshot and A's actual UPDATE.
            await global.testDataSource.query(
              `UPDATE ${table} SET "customerCode" = 'changed' WHERE id = $1`,
              [id],
            );
          },
          returnedCounts,
        );

        try {
          const result = await repository.update(id, { name: 'Other' });
          expect(transaction).toHaveBeenCalledTimes(1);
          expect(returnedCounts).toEqual([0]);
          expect(result.affected).toBe(0);
        } finally {
          transaction.mockRestore();
        }
      });

      expect(
        await global.testDataSource.query(
          `SELECT name, "customerCode" FROM ${table} WHERE id = $1`,
          [id],
        ),
      ).toEqual([{ name: initialName, customerCode: 'changed' }]);

      // A live-row refusal on the second UPDATE must also roll back the
      // first UPDATE, while preserving the other connection's commit.
      await withSystem((repository) =>
        repository.insert({
          id: secondId,
          name: initialName,
          customerCode: 'eligible',
        }),
      );
      const returnedCounts: number[] = [];

      await withUser(async (repository) => {
        const transaction = observeAutomaticTransaction(
          repository,
          async (index) => {
            if (index === 1) {
              await global.testDataSource.query(
                `UPDATE ${table} SET "customerCode" = 'changed' WHERE id = $1`,
                [secondId],
              );
            }
          },
          returnedCounts,
        );

        try {
          await expect(
            repository.updateMany([
              {
                criteria: id,
                partialEntity: { name: `${FIXTURE_LABEL} rollback` },
              },
              { criteria: secondId, partialEntity: { name: 'Other' } },
            ]),
          ).rejects.toMatchObject(DENIED);
          expect(transaction).toHaveBeenCalledTimes(1);
        } finally {
          transaction.mockRestore();
        }
      });

      expect(returnedCounts).toEqual([1, 0]);
      expect(
        await global.testDataSource.query(
          `SELECT name, "customerCode" FROM ${table}
           WHERE id IN ($1, $2)`,
          [id, secondId],
        ),
      ).toEqual([
        { name: initialName, customerCode: 'changed' },
        { name: initialName, customerCode: 'changed' },
      ]);

      // Unlike updateMany, update(criteria, patch) emits a single UPDATE
      // statement. Force it to match only one of the two validated rows.
      await global.testDataSource.query(
        `UPDATE ${table} SET "customerCode" = 'eligible' WHERE id IN ($1, $2)`,
        [id, secondId],
      );
      const multiRowCounts: number[] = [];

      await withUser(async (repository) => {
        const transaction = observeAutomaticTransaction(
          repository,
          async () => {
            await global.testDataSource.query(
              `UPDATE ${table} SET "customerCode" = 'changed' WHERE id = $1`,
              [secondId],
            );
          },
          multiRowCounts,
        );

        try {
          await expect(
            repository.update([id, secondId], { name: 'Other' }),
          ).rejects.toMatchObject(DENIED);
          expect(transaction).toHaveBeenCalledTimes(1);
        } finally {
          transaction.mockRestore();
        }
      });

      expect(multiRowCounts).toEqual([1]);
      expect(
        await global.testDataSource.query(
          `SELECT id, name, "customerCode" FROM ${table}
           WHERE id IN ($1, $2)`,
          [id, secondId],
        ),
      ).toEqual(
        expect.arrayContaining([
          { id, name: initialName, customerCode: 'eligible' },
          { id: secondId, name: initialName, customerCode: 'changed' },
        ]),
      );

      // A row that enters the caller's criteria after the snapshot must not
      // get the patch, even if it satisfies the final stored policy.
      const newCandidateCounts: number[] = [];

      await withUser(async (repository) => {
        const transaction = observeAutomaticTransaction(
          repository,
          async () => {
            await global.testDataSource.query(
              `UPDATE ${table} SET "customerCode" = 'eligible' WHERE id = $1`,
              [secondId],
            );
          },
          newCandidateCounts,
        );

        try {
          const result = await repository.update(
            [
              Object.assign(whereId(id), { customerCode: 'eligible' }),
              Object.assign(whereId(secondId), { customerCode: 'eligible' }),
            ],
            { name: 'Other' },
          );

          expect(result.affected).toBe(1);
          expect(transaction).toHaveBeenCalledTimes(1);
        } finally {
          transaction.mockRestore();
        }
      });

      expect(newCandidateCounts).toEqual([1]);
      expect(
        await global.testDataSource.query(
          `SELECT id, name, "customerCode" FROM ${table}
           WHERE id IN ($1, $2)`,
          [id, secondId],
        ),
      ).toEqual(
        expect.arrayContaining([
          { id, name: 'Other', customerCode: 'eligible' },
          { id: secondId, name: initialName, customerCode: 'eligible' },
        ]),
      );
    } finally {
      try {
        await withSystem(async (repository) => {
          await repository.delete(id);
          await repository.delete(secondId);
        });
      } finally {
        const cleared = await saveStorageRules(company.id, []);
        expect(cleared.body.errors).toBeUndefined();
      }
    }
  }, 60000);

  const hostedOffline =
    runtimeEnv.F00_SEED_EVENT_LEAD === 'true' &&
    runtimeEnv.RUNNER_ENVIRONMENT === 'github-hosted';

  if (hostedOffline) {
    it('denies writes without independent access in the offline distribution', async () => {
      const flags =
        getAppProviderByClassName<FeatureFlagService>('FeatureFlagService');
      const service =
        getAppProviderByClassName<RowLevelPermissionPredicateService>(
          'RowLevelPermissionPredicateService',
        );
      const { company } = await getStorageTargets();
      const featureFlag = FeatureFlagKey.IS_INDEPENDENT_RECORD_ACCESS_ENABLED;
      const readRules = () =>
        global.testDataSource.query(
          `SELECT id, value FROM core."rowLevelPermissionPredicate"
           WHERE "workspaceId" = $1 AND "roleId" = $2 AND "objectMetadataId" = $3
           AND "deletedAt" IS NULL ORDER BY id`,
          [workspaceId, roleId, company.id],
        );
      const before = await readRules();

      expect(service['enterprisePlanService'].isValid()).toBe(false);
      expect(service['billingService'].isBillingEnabled()).toBe(false);
      try {
        await flags.upsertWorkspaceFeatureFlag({
          workspaceId,
          featureFlag,
          value: false,
        });
        const response = await saveStorageRules(company.id, [
          storageCondition(company.fieldId, FIXTURE_LABEL),
        ]);

        expect(response.body.errors[0].extensions.subCode).toBe(
          'ROW_LEVEL_PERMISSION_FEATURE_DISABLED',
        );
        expect(await readRules()).toEqual(before);
      } finally {
        await flags.upsertWorkspaceFeatureFlag({
          workspaceId,
          featureFlag,
          value: true,
        });
      }
    });
  }

  // Both legacy cases require an initially valid Enterprise license.
  // Keep them visible as skipped in offline CI. Do not simulate a license.
  const licensedTest = hostedOffline ? it.skip : it;

  licensedTest('rejects unlicensed rule saves without changing stored rules', async () => {
    const { company } = await getStorageTargets();
    const service =
      getAppProviderByClassName<RowLevelPermissionPredicateService>(
        'RowLevelPermissionPredicateService',
      );
    const license: EnterprisePlanService = service['enterprisePlanService'];
    const billing: BillingService = service['billingService'];
    const originalLicense = license['cachedValidityPayload'];
    const save = () =>
      saveStorageRules(company.id, [
        storageCondition(company.fieldId, FIXTURE_LABEL),
      ]);
    const expectDenied = async () => {
      const response = await save();

      expect(response.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            message: 'Row level permission predicate feature is disabled',
          }),
        ]),
      );
    };
    const readRules = () =>
      global.testDataSource.query(
        `SELECT id, value FROM core."rowLevelPermissionPredicate"
       WHERE "workspaceId" = $1 AND "roleId" = $2 AND "objectMetadataId" = $3 AND "deletedAt" IS NULL`,
        [workspaceId, roleId, company.id],
      );
    const before = await readRules();

    try {
      expect(license.isValid()).toBe(true);
      expect(
        await billing.hasEntitlement(workspaceId, BillingEntitlementKey.RLS),
      ).toBe(true);
      license['cachedValidityPayload'] = null;
      expect(license.isValid()).toBe(false);
      await expectDenied();
    } finally {
      license['cachedValidityPayload'] = originalLicense;
    }

    expect(await readRules()).toEqual(before);
  });

  licensedTest('rejects rule saves with a valid license but no RLS entitlement', async () => {
    const { company } = await getStorageTargets();
    const activeService =
      getAppProviderByClassName<RowLevelPermissionPredicateService>(
        'RowLevelPermissionPredicateService',
      );
    const activeBilling = activeService['billingService'];
    const activeConfig = activeBilling['twentyConfigService'];
    const subscription = activeBilling['billingSubscriptionService'];
    const cache = activeService['workspaceCacheService'];
    const license = activeService['enterprisePlanService'];
    const billingConfig = new Proxy(activeConfig, {
      get(target, property, receiver) {
        if (property === 'get') {
          return (key: Parameters<typeof target.get>[0]) =>
            key === 'IS_BILLING_ENABLED' ? true : target.get(key);
        }

        return Reflect.get(target, property, receiver);
      },
    });
    const NativeBilling = activeBilling.constructor as new (
      ...args: ConstructorParameters<typeof BillingService>
    ) => BillingService;
    const billing = new NativeBilling(
      billingConfig,
      subscription,
      activeBilling['billingProductService'],
      activeBilling['stripeCustomerService'],
      activeBilling['billingSubscriptionRepository'],
      activeBilling['billingCustomerRepository'],
    );
    const NativePredicateService = activeService.constructor as new (
      ...args: ConstructorParameters<typeof RowLevelPermissionPredicateService>
    ) => RowLevelPermissionPredicateService;
    const service = new NativePredicateService(
      activeService['workspaceMigrationValidateBuildAndRunService'],
      activeService['flatEntityMapsCacheService'],
      cache,
      billing,
      activeService['applicationService'],
      license,
    );
    const readRules = () =>
      global.testDataSource.query(
        `SELECT id FROM core."rowLevelPermissionPredicate"
         WHERE "workspaceId" = $1 AND "roleId" = $2 AND "objectMetadataId" = $3`,
        [workspaceId, roleId, company.id],
      );

    expect(license.isValid()).toBe(true);
    expect(activeBilling.isBillingEnabled()).toBe(false);
    expect(billing.isBillingEnabled()).toBe(true);
    expect(
      await billing.hasEntitlement(workspaceId, BillingEntitlementKey.RLS),
    ).toBe(false);
    const before = await readRules();

    await expect(
      service.upsertRowLevelPermissionPredicates({
        workspaceId,
        input: {
          roleId,
          objectMetadataId: company.id,
          predicates: [storageCondition(company.fieldId, FIXTURE_LABEL)],
          predicateGroups: [],
        },
      }),
    ).rejects.toThrow('Row level permission predicate feature is disabled');
    expect(await readRules()).toEqual(before);
  });

  it('keeps concurrent Role/Object saves isolated and reads committed rules from a fresh process', async () => {
    const { company, lead } = await getStorageTargets();
    const roles = getAppProviderByClassName<RoleService>('RoleService');
    const { workspaceCustomFlatApplication } =
      await getAppProviderByClassName<ApplicationService>(
        'ApplicationService',
      ).findWorkspaceTwentyStandardAndCustomApplicationOrThrow({ workspaceId });
    const otherRole = await roles.createRole({
      workspaceId,
      ownerFlatApplication: workspaceCustomFlatApplication,
      input: {
        label: `${FIXTURE_LABEL} secondary role`,
        description: '',
        icon: 'IconSettings',
      },
    });

    try {
      const [savedCompany, savedLead, savedOtherRole] = await Promise.all([
        saveStorageRules(company.id, [
          storageCondition(company.fieldId, `${FIXTURE_LABEL} company`),
        ]),
        saveStorageRules(lead.id, [
          storageCondition(lead.fieldId, `${FIXTURE_LABEL} lead`),
        ]),
        saveStorageRules(
          company.id,
          [storageCondition(company.fieldId, `${FIXTURE_LABEL} secondary`)],
          otherRole.id,
        ),
      ]);

      for (const response of [savedCompany, savedLead, savedOtherRole]) {
        expect(response.body.errors).toBeUndefined();
      }

      const companyPredicate =
        savedCompany.body.data.upsertRowLevelPermissionPredicates.predicates[0];
      const leadPredicate =
        savedLead.body.data.upsertRowLevelPermissionPredicates.predicates[0];
      const otherPredicate =
        savedOtherRole.body.data.upsertRowLevelPermissionPredicates
          .predicates[0];
      const [rejectedRole, rejectedObject] = await Promise.all([
        saveStorageRules(
          company.id,
          [
            storageCondition(
              company.fieldId,
              `${FIXTURE_LABEL} forbidden`,
              companyPredicate.id,
            ),
          ],
          otherRole.id,
        ),
        saveStorageRules(company.id, [
          storageCondition(
            company.fieldId,
            `${FIXTURE_LABEL} partial`,
            companyPredicate.id,
          ),
          storageCondition(
            company.fieldId,
            `${FIXTURE_LABEL} forbidden`,
            leadPredicate.id,
          ),
        ]),
      ]);

      for (const response of [rejectedRole, rejectedObject]) {
        expect(response.body.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              message: expect.stringContaining('different role or object'),
            }),
          ]),
        );
      }

      const freshRead = execFileSync(
        process.execPath,
        [
          '-e',
          `
        const { Client } = require('pg');
        (async () => {
          const client = new Client({ connectionString: process.env.PG_DATABASE_URL });
          try {
            await client.connect();
            const { rows: [identity] } = await client.query('SELECT current_database() AS database, current_user AS account');
            if (identity.database !== 'crm_company_access_test' || identity.account !== 'access01_phase3_runner') throw new Error();
            const { rows } = await client.query(
              'SELECT id, value FROM core."rowLevelPermissionPredicate" WHERE "workspaceId" = $1 AND "roleId" = ANY($2::uuid[]) AND "deletedAt" IS NULL ORDER BY id',
              [process.argv[1], process.argv.slice(2)],
            );
            process.stdout.write(JSON.stringify(rows));
          } finally {
            await client.end();
          }
        })().catch(() => { process.exitCode = 1; });
      `,
          workspaceId,
          roleId,
          otherRole.id,
        ],
        { encoding: 'utf8', env: runtimeEnv, timeout: 10000 },
      );
      const expectedRules = [
        companyPredicate,
        leadPredicate,
        otherPredicate,
      ].map(({ id, value }) => ({ id, value }));

      expect(JSON.parse(freshRead)).toEqual(
        expect.arrayContaining(expectedRules),
      );
      const { data, errors } = await findRoles({
        gqlFields: 'id rowLevelPermissionPredicates { id value }',
        token: adminToken,
      });

      expect(errors).toBeUndefined();
      expect(
        data?.getRoles.find(({ id }) => id === roleId)
          ?.rowLevelPermissionPredicates,
      ).toEqual(expect.arrayContaining(expectedRules.slice(0, 2)));
      expect(
        data?.getRoles.find(({ id }) => id === otherRole.id)
          ?.rowLevelPermissionPredicates,
      ).toEqual([expectedRules[2]]);
    } finally {
      await saveStorageRules(company.id, []);
      await saveStorageRules(lead.id, []);
      await roles.deleteRole({ workspaceId, roleId: otherRole.id });
    }
  }, 60000);

  it('compares native and independent warm record reads with eight concurrent ORM requests', async () => {
    const { company } = await getStorageTargets();
    const ids = Array.from({ length: 100 }, () => randomUUID()).sort();
    const { readNative, readIndependent } = {
      readNative: jest.mocked(resolveNativeFilter),
      readIndependent: jest.mocked(resolveIndependentFilter),
    };
    const nativeResolver = readNative.getMockImplementation();
    const independentResolver = readIndependent.getMockImplementation();
    jestExpectToBeDefined(nativeResolver);
    jestExpectToBeDefined(independentResolver);
    const render = jest.mocked(renderIndependentFilter);
    const nativeRenderer = jest
      .mocked(renderNativeFilter)
      .getMockImplementation();
    const independentRenderer = render.getMockImplementation();
    jestExpectToBeDefined(nativeRenderer);
    jestExpectToBeDefined(independentRenderer);

    const concurrency = 8;
    const warmupBatches = 4;
    const measuredBatches = 48;
    const policyTimes: number[] = [];
    const timeResolver =
      <TInput, TResult>(resolve: (input: TInput) => TResult) =>
      (input: TInput) => {
        const started = performance.now();
        try {
          return resolve(input);
        } finally {
          policyTimes.push(performance.now() - started);
        }
      };
    const percentile = (samples: number[], percentileRank: number) =>
      [...samples].sort((left, right) => left - right)[
        Math.ceil(samples.length * percentileRank) - 1
      ];
    const read = async (limit: number) => {
      const started = performance.now();
      const { rows, statements } = await withUser(async (repository) => {
        const query = jest.spyOn(repository['options'].executor, 'execute');

        try {
          const rows = await traceRepository(repository)
            .createQueryBuilder()
            .where('"company"."id" = ANY(:fixtureIds)', { fixtureIds: ids })
            .orderBy('company.id', 'ASC')
            .take(limit)
            .getMany();

          return {
            rows,
            statements: query.mock.calls.map(([statement]) => statement),
          };
        } finally {
          query.mockRestore();
        }
      });
      const elapsed = performance.now() - started;

      expect(rows.map(({ id }) => id)).toEqual(ids.slice(0, limit));
      expect(statements).toHaveLength(1);

      return { elapsed, statement: statements[0] };
    };
    // Only the traced Jest repository switches implementations. The running
    // application and the saved role are identical in both measurements.
    const timedNative = timeResolver(nativeResolver);
    const timedIndependent = timeResolver(independentResolver);
    const selectPath = (path: 'native' | 'independent') => {
      readIndependent.mockImplementation(
        path === 'native'
          ? (timedNative as typeof resolveIndependentFilter)
          : timedIndependent,
      );
      render.mockImplementation(
        path === 'native' ? nativeRenderer : independentRenderer,
      );
    };
    const plans: {
      path: string;
      limit: number;
      text: string;
      values: unknown[];
    }[] = [];
    const measurements = [];

    try {
      const saved = await saveStorageRules(company.id, [
        storageCondition(company.fieldId, FIXTURE_LABEL),
      ]);
      expect(saved.body.errors).toBeUndefined();
      await withSystem((repository) =>
        repository.insert(
          ids.map((id) => ({
            id,
            name: FIXTURE_LABEL,
            accountOwnerId: OWN_MEMBER,
          })),
        ),
      );

      const limits =
        runtimeEnv.ACCESS01_BENCHMARK_100_ONLY === 'true'
          ? [100]
          : [1, 10, 100];

      for (const limit of limits) {
        const samples = {
          native: {
            elapsed: [] as number[],
            policy: [] as number[],
            errors: 0,
          },
          independent: {
            elapsed: [] as number[],
            policy: [] as number[],
            errors: 0,
          },
        };

        for (let batch = 0; batch < warmupBatches + measuredBatches; batch++) {
          const paths =
            batch % 2 === 0
              ? (['native', 'independent'] as const)
              : (['independent', 'native'] as const);

          for (const path of paths) {
            selectPath(path);
            policyTimes.length = 0;
            const reads = await Promise.allSettled(
              Array.from({ length: concurrency }, () => read(limit)),
            );

            for (const result of reads) {
              if (result.status === 'rejected') {
                samples[path].errors++;
                continue;
              }
              if (batch >= warmupBatches) {
                samples[path].elapsed.push(result.value.elapsed);
              }
            }
            if (batch >= warmupBatches) {
              samples[path].policy.push(...policyTimes);
            }
            if (batch === warmupBatches && reads[0].status === 'fulfilled') {
              plans.push({ path, limit, ...reads[0].value.statement });
            }
            // Jest's pass-through mocks otherwise retain a statement and scope per sample.
            readNative.mockClear();
            readIndependent.mockClear();
            render.mockClear();
          }
        }

        for (const path of ['native', 'independent'] as const) {
          const { elapsed, policy, errors } = samples[path];

          expect(errors).toBe(0);
          expect(elapsed).toHaveLength(measuredBatches * concurrency);
          expect(policy).toHaveLength(elapsed.length);
          measurements.push({
            path,
            rows: limit,
            concurrency,
            samples: elapsed.length,
            errors,
            repositoryStatementsPerRead: 1,
            p50Milliseconds: percentile(elapsed, 0.5),
            p95Milliseconds: percentile(elapsed, 0.95),
            policyP50Microseconds: percentile(policy, 0.5) * 1000,
            policyP95Microseconds: percentile(policy, 0.95) * 1000,
          });
        }
      }

      const explained = [];
      for (const { path, limit, text, values } of plans) {
        const [explain] = await global.testDataSource.query(
          `EXPLAIN (FORMAT JSON) ${text}`,
          values,
        );
        const plan = explain['QUERY PLAN'][0].Plan;

        explained.push({
          path,
          limit,
          node: plan['Node Type'],
          scan: plan.Plans?.[0]?.['Node Type'],
        });
      }
      const indexes: { indexname: string }[] =
        await global.testDataSource.query(
          'SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname',
          [workspaceSchema, 'company'],
        );

      process.stdout.write(
        `ACCESS01 warm read evidence ${JSON.stringify({
          measurements,
          explained,
          indexes: indexes.map(({ indexname }) => indexname),
        })}\n`,
      );
    } finally {
      render.mockImplementation(independentRenderer);
      readIndependent.mockImplementation(independentResolver);
      await withSystem((repository) => repository.delete(whereId(ids)));
      await saveStorageRules(company.id, []);
    }
  }, 60000);

  it('keeps stored rules and Company records isolated across two active workspaces', async () => {
    const { company } = await getStorageTargets();
    const [secondary]: {
      workspaceId: string;
      objectId: string;
      fieldId: string;
    }[] = await global.testDataSource.query(
      `SELECT workspace.id AS "workspaceId", object.id AS "objectId", field.id AS "fieldId"
         FROM core.workspace workspace
         JOIN core."objectMetadata" object ON object."workspaceId" = workspace.id
         JOIN core."fieldMetadata" field ON field."objectMetadataId" = object.id
         WHERE workspace.id <> $1 AND workspace."activationStatus" = 'ACTIVE'
           AND workspace."deletedAt" IS NULL AND workspace."workspaceCustomApplicationId" IS NOT NULL
           AND workspace."databaseSchema" <> $2 AND object."nameSingular" = 'company'
           AND object."isActive" AND field.name = 'name'
         ORDER BY workspace.id LIMIT 1`,
      [workspaceId, workspaceSchema],
    );

    if (!secondary) {
      throw new Error(
        'The isolated database has no second active workspace with Company metadata',
      );
    }

    const roles = getAppProviderByClassName<RoleService>('RoleService');
    const applications =
      getAppProviderByClassName<ApplicationService>('ApplicationService');
    const { workspaceCustomFlatApplication } =
      await applications.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        {
          workspaceId: secondary.workspaceId,
        },
      );
    const secondaryRole = await roles.createRole({
      workspaceId: secondary.workspaceId,
      ownerFlatApplication: workspaceCustomFlatApplication,
      input: {
        label: `${FIXTURE_LABEL} workspace`,
        description: '',
        icon: 'IconSettings',
      },
    });
    const service =
      getAppProviderByClassName<RowLevelPermissionPredicateService>(
        'RowLevelPermissionPredicateService',
      );
    const save = (
      scope: {
        workspaceId: string;
        roleId: string;
        objectId: string;
        fieldId: string;
      },
      value?: string,
    ) =>
      service.upsertRowLevelPermissionPredicates({
        workspaceId: scope.workspaceId,
        input: {
          roleId: scope.roleId,
          objectMetadataId: scope.objectId,
          predicateGroups: [],
          predicates:
            value === undefined ? [] : [storageCondition(scope.fieldId, value)],
        },
      });
    const primary = {
      workspaceId,
      roleId,
      objectId: company.id,
      fieldId: company.fieldId,
    };
    const other = { ...secondary, roleId: secondaryRole.id };
    const flags =
      getAppProviderByClassName<FeatureFlagService>('FeatureFlagService');
    const featureFlag = FeatureFlagKey.IS_INDEPENDENT_RECORD_ACCESS_ENABLED;
    const secondaryFlagWasEnabled = await flags.isFeatureEnabled(
      featureFlag,
      other.workspaceId,
    );
    const recordId = randomUUID();
    const primaryValue = `${FIXTURE_LABEL} primary`;
    const secondaryValue = `${FIXTURE_LABEL} secondary`;
    const withCompany = <TResult>(
      targetWorkspaceId: string,
      run: (repository: WorkspaceRepository) => Promise<TResult>,
    ) =>
      manager.executeInWorkspaceContext(
        () =>
          run(
            manager.getRepository(
              'company',
              { shouldBypassPermissionChecks: true },
              { shouldSkipEventEmission: true },
            ),
          ),
        buildSystemAuthContext(targetWorkspaceId),
      );

    await flags.upsertWorkspaceFeatureFlag({
      workspaceId: other.workspaceId,
      featureFlag,
      value: true,
    });
    try {
      const [first, second] = await Promise.all([
        save(primary, primaryValue),
        save(other, secondaryValue),
      ]);
      const [firstRule] = first.predicates;
      const [secondRule] = second.predicates;

      jestExpectToBeDefined(firstRule);
      jestExpectToBeDefined(secondRule);
      expect(
        await service.findById(firstRule.id, other.workspaceId),
      ).toBeNull();
      expect(
        await service.findById(secondRule.id, primary.workspaceId),
      ).toBeNull();
      await withCompany(primary.workspaceId, (repository) =>
        repository.insert({ id: recordId, name: primaryValue }),
      );
      expect(
        await withCompany(other.workspaceId, (repository) =>
          repository.findOneBy(whereId(recordId)),
        ),
      ).toBeNull();
      await withCompany(other.workspaceId, (repository) =>
        repository.insert({ id: recordId, name: secondaryValue }),
      );
      expect(
        (
          await withCompany(primary.workspaceId, (repository) =>
            repository.findOneBy(whereId(recordId)),
          )
        )?.name,
      ).toBe(primaryValue);
      expect(
        (
          await withCompany(other.workspaceId, (repository) =>
            repository.findOneBy(whereId(recordId)),
          )
        )?.name,
      ).toBe(secondaryValue);
    } finally {
      try {
        await withCompany(primary.workspaceId, (repository) =>
          repository.delete(recordId),
        );
        await withCompany(other.workspaceId, (repository) =>
          repository.delete(recordId),
        );
        await save(primary);
        await save(other);
        await roles.deleteRole({
          workspaceId: secondary.workspaceId,
          roleId: secondaryRole.id,
        });
      } finally {
        await flags.upsertWorkspaceFeatureFlag({
          workspaceId: other.workspaceId,
          featureFlag,
          value: secondaryFlagWasEnabled,
        });
      }
    }
  }, 60000);

  it('enables only the opted-in workspace to manage independent rules without an enterprise plan', async () => {
    const { company } = await getStorageTargets();
    const flags =
      getAppProviderByClassName<FeatureFlagService>('FeatureFlagService');
    const service =
      getAppProviderByClassName<RowLevelPermissionPredicateService>(
        'RowLevelPermissionPredicateService',
      );
    const flag = FeatureFlagKey.IS_INDEPENDENT_RECORD_ACCESS_ENABLED;
    const previousFlag = (await flags.getWorkspaceFeatureFlagsMap(workspaceId))[
      flag
    ];
    const license = service['enterprisePlanService'];
    const originalLicense = license['cachedValidityPayload'];
    const groupId = randomUUID();
    const input: Omit<UpsertRowLevelPermissionPredicatesInput, 'predicates'> = {
      roleId,
      objectMetadataId: company.id,
      predicateGroups: [
        {
          id: groupId,
          objectMetadataId: company.id,
          logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
          positionInRowLevelPermissionPredicateGroup: 0,
        },
      ],
    };
    const save = (value: string) =>
      makeMetadataAPIRequest(
        upsertRowLevelPermissionPredicatesQueryFactory({
          input: {
            ...input,
            predicates: [
              {
                ...storageCondition(company.fieldId, value),
                rowLevelPermissionPredicateGroupId: groupId,
              },
            ],
          },
        }),
        adminToken,
      );

    try {
      await flags.upsertWorkspaceFeatureFlag({
        workspaceId,
        featureFlag: flag,
        value: true,
      });
      license['cachedValidityPayload'] = null;
      expect(license.isValid()).toBe(false);

      const saved = await save(`${FIXTURE_LABEL} A`);
      expect(saved.body.errors).toBeUndefined();
      const readRole = async () => {
        const { data, errors } = await findRoles({
          gqlFields:
            'id rowLevelPermissionPredicates { objectMetadataId value } rowLevelPermissionPredicateGroups { id }',
          token: adminToken,
        });

        expect(errors).toBeUndefined();
        const role = data?.getRoles.find(({ id }) => id === roleId);

        jestExpectToBeDefined(role);

        return role;
      };
      const expectStoredRule = async (value: string) => {
        const role = await readRole();

        expect(role.rowLevelPermissionPredicates).toContainEqual({
          objectMetadataId: company.id,
          value,
        });
        expect(role.rowLevelPermissionPredicateGroups).toContainEqual({
          id: groupId,
        });
      };

      await expectStoredRule(`${FIXTURE_LABEL} A`);
      expect(getListedIds(await list())).toEqual([OWN_COMPANY]);

      const updated = await save(`${FIXTURE_LABEL} B`);

      expect(updated.body.errors).toBeUndefined();

      const groups =
        getAppProviderByClassName<RowLevelPermissionPredicateGroupService>(
          'RowLevelPermissionPredicateGroupService',
        );

      await groups.deleteAllRowLevelPermissionPredicateGroups(workspaceId);
      await expectStoredRule(`${FIXTURE_LABEL} B`);

      const cleared = await saveStorageRules(company.id, []);

      expect(cleared.body.errors).toBeUndefined();
      const role = await readRole();

      expect(role.rowLevelPermissionPredicates).not.toContainEqual(
        expect.objectContaining({ objectMetadataId: company.id }),
      );
      expect(role.rowLevelPermissionPredicateGroups).not.toContainEqual({
        id: groupId,
      });
    } finally {
      // Restore the authorized fixture before removing this test's data.
      license['cachedValidityPayload'] = originalLicense;
      try {
        await saveStorageRules(company.id, []);
      } finally {
        if (previousFlag === undefined) {
          await flags['featureFlagRepository'].delete(workspaceId, {
            key: flag,
          });
          await service['workspaceCacheService'].invalidateAndRecompute(
            workspaceId,
            ['featureFlagsMap'],
          );
        } else {
          await flags.upsertWorkspaceFeatureFlag({
            workspaceId,
            featureFlag: flag,
            value: previousFlag,
          });
        }
      }
    }
  }, 60000);

  it('enforces Role settings through native GraphQL reads and writes without a test mapping', async () => {
    expect(runtimeEnv.RECORD_ACCESS_TEST_MAPPING).toBeUndefined();
    expect(process.env.RECORD_ACCESS_TEST_MAPPING).toBeUndefined();
    const { company, lead } = await getStorageTargets();
    const [memberName] = await global.testDataSource.query<{ id: string }[]>(
      `SELECT field.id FROM core."fieldMetadata" field
       JOIN core."objectMetadata" object ON object.id = field."objectMetadataId"
       WHERE object."workspaceId" = $1 AND object."nameSingular" = 'workspaceMember'
         AND field.name = 'name'`,
      [workspaceId],
    );

    jestExpectToBeDefined(memberName);

    const insertedCompanyId = randomUUID();
    const leadIds = [randomUUID(), randomUUID()];
    const value = `${FIXTURE_LABEL} native`;
    const originalValue = `${FIXTURE_LABEL} A`;
    const expectedValue = `${value} updated`;
    const actor = { name: 'Record access fixture' };
    // The isolated launcher disables workers, so these side effects cannot drain.
    const eventQueues = [
      MessageQueue.entityEventsToDbQueue,
      MessageQueue.eventLogQueue,
    ].map((queue) =>
      jest
        .spyOn(global.app.get<MessageQueueService>(getQueueToken(queue)), 'add')
        .mockResolvedValue(undefined),
    );

    const profiler = new Session();

    try {
      await withSystem((repository) =>
        repository.update(OWN_COMPANY, { name: value }),
      );
      await withLeadRepository(true, async (repository) => {
        await repository.insert(
          leadIds.map((id, index) => ({
            id,
            name: index === 0 ? value : 'Outside the policy',
            createdBy: actor,
            updatedBy: actor,
            assignedToId: OWN_MEMBER,
          })),
        );
      });
      const targets = [
        { ...company, ids: COMPANY_IDS, visibleId: OWN_COMPANY },
        { ...lead, ids: leadIds, visibleId: leadIds[0] },
      ];

      // The app's modules are loaded outside Jest's registry.
      profiler.connect();
      await profiler.post('Profiler.enable');
      await profiler.post('Profiler.startPreciseCoverage', { callCount: true });

      for (const target of targets) {
        const saved = await saveStorageRules(target.id, [
          storageCondition(target.fieldId, value),
          {
            fieldMetadataId: target.fieldId,
            operand: RowLevelPermissionPredicateOperand.DOES_NOT_CONTAIN,
            workspaceMemberFieldMetadataId: memberName.id,
            workspaceMemberSubFieldName: 'firstName',
          },
        ]);

        expect(saved.body.errors).toBeUndefined();
      }
      const { data, errors } = await findRoles({
        gqlFields: 'id rowLevelPermissionPredicates { objectMetadataId value }',
        token: adminToken,
      });

      expect(errors).toBeUndefined();
      expect(
        data?.getRoles.find(({ id }) => id === roleId)
          ?.rowLevelPermissionPredicates,
      ).toEqual(
        expect.arrayContaining(
          targets.map((target) => ({ objectMetadataId: target.id, value })),
        ),
      );
      for (const target of targets) {
        const read = async (recordName: string) => {
          const response = await makeGraphqlAPIRequest(
            findManyOperationFactory({
              objectMetadataSingularName: target.name,
              objectMetadataPluralName: target.plural,
              gqlFields: 'id name',
              filter: { id: { in: target.ids } },
            }),
            memberToken,
          );

          expect(response.body.errors).toBeUndefined();
          expect(response.body.data[target.plural].edges).toEqual([
            expect.objectContaining({
              node: { id: target.visibleId, name: recordName },
            }),
          ]);
        };
        const update = (name: string) =>
          makeGraphqlAPIRequest(
            updateOneOperationFactory({
              objectMetadataSingularName: target.name,
              gqlFields: 'id name',
              recordId: target.visibleId,
              data: { name },
            }),
            memberToken,
          );

        await read(value);
        const allowed = await update(expectedValue);

        expect(allowed.body.errors).toBeUndefined();
        const denied = await update('Outside the policy');

        expect(denied.body.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              message:
                'Updated record does not satisfy row-level security constraints of your current role',
            }),
          ]),
        );
        await read(expectedValue);
      }

      await withUser(async (repository) => {
        await expect(
          repository.insert({ id: insertedCompanyId, name: value }),
        ).resolves.toMatchObject({ identifiers: [{ id: insertedCompanyId }] });
      });

      const { result } = await profiler.post('Profiler.takePreciseCoverage');

      await profiler.post('Profiler.stopPreciseCoverage');
      const countCalls = (fileSuffix: string, name: string) =>
        result
          .filter(({ url }) => url.replace(/\\/g, '/').endsWith(fileSuffix))
          .flatMap(({ functions }) => functions)
          .filter(({ functionName }) => functionName === name)
          .reduce((count, { ranges }) => count + (ranges[0]?.count ?? 0), 0);
      const contracts = [
        [
          'resolve-row-level-permission-record-filter',
          'resolveRowLevelPermissionRecordFilter',
        ],
        [
          'build-row-level-permission-record-filter',
          'buildRowLevelPermissionRecordFilter',
        ],
        [
          'resolve-workspace-member-predicate-value',
          'resolveWorkspaceMemberPredicateValue',
        ],
        [
          'render-row-level-permission-filter-to-sql',
          'renderRowLevelPermissionFilterToSql',
        ],
        [
          'validate-rls-predicates-for-records',
          'validateRecordsAgainstRLSFilter',
        ],
        [
          'validate-rls-predicates-for-records',
          'validateRLSPredicatesForRecords',
        ],
        [
          'is-record-matching-rls-row-level-permission-predicate',
          'isRecordMatchingRLSRowLevelPermissionPredicate',
        ],
      ];

      for (const [module, name] of contracts) {
        expect({
          name,
          called:
            countCalls(
              `/utils/independent-record-access/${module}.util.ts`,
              name,
            ) > 0,
        }).toEqual({ name, called: true });
        expect(countCalls(`/utils/${module}.util.ts`, name)).toBe(0);
      }
      for (const name of [
        'computePredicateGroupOperations',
        'computePredicateOperations',
      ]) {
        expect(
          countCalls(
            '/utils/compute-row-level-permission-operations.util.ts',
            name,
          ),
        ).toBe(2);
        expect(
          countCalls(
            '/services/row-level-permission-predicate.service.ts',
            name,
          ),
        ).toBe(0);
      }
    } finally {
      profiler.disconnect();
      for (const eventQueue of eventQueues) {
        eventQueue.mockRestore();
      }
      await saveStorageRules(company.id, []);
      await saveStorageRules(lead.id, []);
      await withSystem(async (repository) => {
        await repository.delete(insertedCompanyId);
        await repository.update(OWN_COMPANY, { name: originalValue });
      });
      await withLeadRepository(true, async (repository) => {
        await repository.delete(whereId(leadIds));
      });
    }
  }, 60000);

  const restartStage = runtimeEnv.ACCESS01_RESTART_STAGE;
  const restartTest =
    restartStage === 'save' || restartStage === 'read' ? it : it.skip;

  restartTest(
    'persists and reapplies rules across separate integration app processes',
    async () => {
      const runId = runtimeEnv.ACCESS01_RESTART_RUN_ID ?? '';

      expect(runId).toMatch(/^[a-f0-9]{32}$/);
      const { company } = await getStorageTargets();
      const roles = getAppProviderByClassName<RoleService>('RoleService');
      const service =
        getAppProviderByClassName<RowLevelPermissionPredicateService>(
          'RowLevelPermissionPredicateService',
        );
      const label = `access01-restart-${runId}`;
      const save = (targetRoleId: string, keepRule: boolean) =>
        service.upsertRowLevelPermissionPredicates({
          workspaceId,
          input: {
            objectMetadataId: company.id,
            roleId: targetRoleId,
            predicates: keepRule
              ? [storageCondition(company.fieldId, label)]
              : [],
            predicateGroups: [],
          },
        });
      const remove = async (targetRoleId: string) => {
        await save(targetRoleId, false);
        await roles.deleteRole({ workspaceId, roleId: targetRoleId });
      };
      const existingRole = (await roles.getWorkspaceRoles(workspaceId)).find(
        (role) => role.label === label,
      );

      if (restartStage === 'save') {
        expect(existingRole).toBeUndefined();
        const applications =
          getAppProviderByClassName<ApplicationService>('ApplicationService');
        const { workspaceCustomFlatApplication } =
          await applications.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
            { workspaceId },
          );
        const restartRole = await roles.createRole({
          workspaceId,
          ownerFlatApplication: workspaceCustomFlatApplication,
          input: {
            label,
            description: '',
            icon: 'IconSettings',
            canReadAllObjectRecords: true,
          },
        });

        try {
          const saved = await save(restartRole.id, true);

          expect(saved.predicates).toEqual([
            expect.objectContaining({ roleId: restartRole.id, value: label }),
          ]);
        } catch (error) {
          await remove(restartRole.id);
          throw error;
        }

        return;
      }

      jestExpectToBeDefined(existingRole);
      try {
        const cache = getAppProviderByClassName<WorkspaceCacheService>(
          'WorkspaceCacheService',
        );

        await cache.invalidateAndRecompute(workspaceId, [
          'flatRowLevelPermissionPredicateMaps',
          'rolesPermissions',
        ]);
        expect(
          await service.findByRoleAndObject(
            workspaceId,
            existingRole.id,
            company.id,
          ),
        ).toEqual([
          expect.objectContaining({ roleId: existingRole.id, value: label }),
        ]);
        await withSystem((repository) =>
          repository.update(OWN_COMPANY, { name: label }),
        );
        const userRoles =
          getAppProviderByClassName<UserRoleService>('UserRoleService');

        await userRoles.assignRoleToManyUserWorkspace({
          workspaceId,
          roleId: existingRole.id,
          userWorkspaceIds: [FIXTURE_MEMBERS[0].userWorkspaceId],
        });
        expect(getListedIds(await list())).toEqual([OWN_COMPANY]);
      } finally {
        await remove(existingRole.id);
      }
    },
    60000,
  );
});
