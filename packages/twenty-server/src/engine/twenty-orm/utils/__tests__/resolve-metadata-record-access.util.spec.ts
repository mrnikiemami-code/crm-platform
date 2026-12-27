import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { getStandardFlatObjectMetadataMock } from 'src/engine/metadata-modules/flat-object-metadata/__mocks__/get-flat-object-metadata.mock';
import {
  renderMetadataRecordAccessCondition,
  validateMetadataRecordAccessWrites,
} from 'src/engine/twenty-orm/utils/apply-metadata-record-access.util';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { resolveMetadataRecordAccess } from 'src/engine/twenty-orm/utils/resolve-metadata-record-access.util';

const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const USER_WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const USER_ROLE_ID = '33333333-3333-4333-8333-333333333333';
const APPLICATION_ROLE_ID = '44444444-4444-4444-8444-444444444444';
const OWNER_FIELD_IDENTIFIER = '55555555-5555-4555-8555-555555555555';
const STATUS_FIELD_IDENTIFIER = '66666666-6666-4666-8666-666666666666';
const CUSTOM_OBJECT_IDENTIFIER = '77777777-7777-4777-8777-777777777777';
const WORKSPACE_MEMBER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SYSTEM_AUTH = buildSystemAuthContext(WORKSPACE_ID);
const CUSTOM_OBJECT = {
  ...getStandardFlatObjectMetadataMock({
    workspaceId: WORKSPACE_ID,
    nameSingular: 'caseFile',
    universalIdentifier: CUSTOM_OBJECT_IDENTIFIER,
    fieldIds: ['owner-field', 'status-field'],
  }),
  isCustom: true,
};
const WORKSPACE_MEMBER = getStandardFlatObjectMetadataMock({
  workspaceId: WORKSPACE_ID,
  universalIdentifier: STANDARD_OBJECTS.workspaceMember.universalIdentifier,
});
const OWNER_FIELD = {
  workspaceId: WORKSPACE_ID,
  objectMetadataId: CUSTOM_OBJECT.id,
  id: 'owner-field',
  name: 'reviewer',
  type: FieldMetadataType.RELATION,
  isActive: true,
  settings: {
    relationType: RelationType.MANY_TO_ONE,
    joinColumnName: 'reviewerId',
  },
  relationTargetObjectMetadataId: WORKSPACE_MEMBER.id,
};
const STATUS_FIELD = {
  workspaceId: WORKSPACE_ID,
  objectMetadataId: CUSTOM_OBJECT.id,
  id: 'status-field',
  name: 'caseStatus',
  type: FieldMetadataType.TEXT,
  isActive: true,
};
const OWN_RULE = {
  mode: 'OWN',
  fieldUniversalIdentifier: OWNER_FIELD_IDENTIFIER,
};
const USER_AUTH = {
  type: 'user',
  workspace: SYSTEM_AUTH.workspace,
  userWorkspaceId: USER_WORKSPACE_ID,
  workspaceMemberId: WORKSPACE_MEMBER_ID.toUpperCase(),
  workspaceMember: { id: WORKSPACE_MEMBER_ID },
  application: { defaultRoleId: APPLICATION_ROLE_ID },
} as Extract<WorkspaceAuthContext, { type: 'user' }>;
const APPLICATION_AUTH = {
  type: 'application',
  workspace: SYSTEM_AUTH.workspace,
  application: USER_AUTH.application,
} as Extract<WorkspaceAuthContext, { type: 'application' }>;
const API_KEY_AUTH = {
  type: 'apiKey',
  workspace: SYSTEM_AUTH.workspace,
  apiKey: { id: 'api-key' },
} as Extract<WorkspaceAuthContext, { type: 'apiKey' }>;

const resolve = ({
  roleRules = { [USER_ROLE_ID]: OWN_RULE, [APPLICATION_ROLE_ID]: 'ALL' },
  authContext = USER_AUTH,
  ownerField = OWNER_FIELD,
  objectMetadata = CUSTOM_OBJECT,
  repositoryRoleIds,
}: {
  roleRules?: Record<string, unknown>;
  authContext?: WorkspaceAuthContext;
  ownerField?: typeof OWNER_FIELD;
  objectMetadata?: typeof CUSTOM_OBJECT;
  repositoryRoleIds?: string[];
} = {}) => {
  type Context = Parameters<
    typeof resolveMetadataRecordAccess
  >[0]['internalContext'];

  return resolveMetadataRecordAccess({
    authContext,
    objectMetadata,
    repositoryRoleIds,
    workspaceRules: { [CUSTOM_OBJECT_IDENTIFIER]: roleRules },
    internalContext: {
      workspaceId: WORKSPACE_ID,
      userWorkspaceRoleMap: { [USER_WORKSPACE_ID]: USER_ROLE_ID },
      apiKeyRoleMap: { 'api-key': APPLICATION_ROLE_ID },
      flatFieldMetadataMaps: {
        byUniversalIdentifier: {
          [OWNER_FIELD_IDENTIFIER]: ownerField,
          [STATUS_FIELD_IDENTIFIER]: STATUS_FIELD,
        },
      } as unknown as Context['flatFieldMetadataMaps'],
      flatObjectMetadataMaps: {
        byUniversalIdentifier: {
          [WORKSPACE_MEMBER.universalIdentifier]: WORKSPACE_MEMBER,
        },
      } as Context['flatObjectMetadataMaps'],
    },
  });
};

describe('Metadata record access', () => {
  it('resolves a custom WorkspaceMember relation and uses its physical column in SQL and writes', () => {
    const access = resolve();

    expect(access.kind).toBe('restricted');
    if (access.kind !== 'restricted') {
      return;
    }

    const { sql, parameters } = renderMetadataRecordAccessCondition(
      access.condition,
      'customAlias',
    );

    expect(sql).toMatch(/^"customAlias"\."reviewerId" = :/);
    expect(sql).not.toContain(WORKSPACE_MEMBER_ID);
    expect(Object.values(parameters)).toEqual([WORKSPACE_MEMBER_ID]);
    expect(() =>
      validateMetadataRecordAccessWrites(access, [
        { reviewerId: WORKSPACE_MEMBER_ID.toUpperCase() },
      ]),
    ).not.toThrow();
    expect(() =>
      validateMetadataRecordAccessWrites(access, [{ reviewerId: null }]),
    ).toThrow();
  });

  it('combines AND and OR groups with the other role without dropping a restriction', () => {
    const access = resolve({
      roleRules: {
        [USER_ROLE_ID]: OWN_RULE,
        [APPLICATION_ROLE_ID]: {
          mode: 'FILTER',
          condition: {
            kind: 'or',
            conditions: ['open', 'pending'].map((value) => ({
              kind: 'equals',
              fieldUniversalIdentifier: STATUS_FIELD_IDENTIFIER,
              value,
            })),
          },
        },
      },
    });

    expect(access.kind).toBe('restricted');
    if (access.kind !== 'restricted') {
      return;
    }

    expect(
      renderMetadataRecordAccessCondition(access.condition, 'customAlias').sql,
    ).toMatch(/AND .* OR /);
    expect(
      renderMetadataRecordAccessCondition(access.condition, 'customAlias', {
        caseStatus: 'closed',
      }).sql,
    ).toContain('(FALSE OR FALSE)');
    expect(() =>
      validateMetadataRecordAccessWrites(access, [
        { reviewerId: WORKSPACE_MEMBER_ID, caseStatus: 'pending' },
      ]),
    ).not.toThrow();
    expect(() =>
      validateMetadataRecordAccessWrites(access, [
        { reviewerId: WORKSPACE_MEMBER_ID, caseStatus: 'closed' },
      ]),
    ).toThrow();
  });

  it('does not extend a rule to another role, object, or system operation', () => {
    const roleRules = { [USER_ROLE_ID]: OWN_RULE };

    expect(resolve({ roleRules, authContext: APPLICATION_AUTH })).toEqual({
      kind: 'off',
    });
    expect(resolve({ roleRules, authContext: API_KEY_AUTH })).toEqual({
      kind: 'off',
    });
    expect(resolve({ roleRules, authContext: SYSTEM_AUTH })).toEqual({
      kind: 'off',
    });
    expect(
      resolve({
        roleRules,
        objectMetadata: {
          ...CUSTOM_OBJECT,
          universalIdentifier: WORKSPACE_MEMBER.universalIdentifier,
        },
      }),
    ).toEqual({ kind: 'off' });
  });

  it('treats ALL as neutral and NONE as a denial across acting roles', () => {
    expect(
      resolve({
        roleRules: { [USER_ROLE_ID]: 'ALL', [APPLICATION_ROLE_ID]: 'ALL' },
      }),
    ).toEqual({ kind: 'all' });
    expect(
      resolve({
        roleRules: { [USER_ROLE_ID]: OWN_RULE, [APPLICATION_ROLE_ID]: 'NONE' },
      }),
    ).toEqual({ kind: 'denied' });
  });

  it('applies repository roles even when an Agent runs without a user context', () => {
    expect(
      resolve({
        authContext: SYSTEM_AUTH,
        repositoryRoleIds: [USER_ROLE_ID],
      }),
    ).toEqual({ kind: 'denied' });
    expect(
      resolve({
        repositoryRoleIds: [STATUS_FIELD_IDENTIFIER],
        roleRules: { [USER_ROLE_ID]: 'ALL', [STATUS_FIELD_IDENTIFIER]: 'NONE' },
      }),
    ).toEqual({ kind: 'denied' });
  });

  it('fails closed for invalid scoped fields, invalid active conditions and missing members', () => {
    expect(
      resolve({
        ownerField: { ...OWNER_FIELD, objectMetadataId: WORKSPACE_MEMBER.id },
      }),
    ).toEqual({ kind: 'denied' });
    expect(
      resolve({
        ownerField: {
          ...OWNER_FIELD,
          relationTargetObjectMetadataId: CUSTOM_OBJECT.id,
        },
      }),
    ).toEqual({ kind: 'denied' });
    expect(
      resolve({
        authContext: { ...USER_AUTH, workspaceMemberId: USER_WORKSPACE_ID },
      }),
    ).toEqual({ kind: 'denied' });
    for (const authContext of [APPLICATION_AUTH, API_KEY_AUTH]) {
      expect(
        resolve({
          roleRules: { [APPLICATION_ROLE_ID]: OWN_RULE },
          authContext,
        }),
      ).toEqual({ kind: 'denied' });
    }
    for (const rule of [
      'NONE',
      null,
      { mode: 'FILTER', condition: { kind: 'or', conditions: [] } },
    ]) {
      expect(resolve({ roleRules: { [APPLICATION_ROLE_ID]: rule } })).toEqual({
        kind: 'denied',
      });
    }
  });
});
