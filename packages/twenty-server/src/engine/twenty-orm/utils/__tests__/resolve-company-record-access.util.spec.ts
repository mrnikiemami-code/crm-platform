import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { getStandardFlatObjectMetadataMock } from 'src/engine/metadata-modules/flat-object-metadata/__mocks__/get-flat-object-metadata.mock';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import {
  resolveCompanyRecordAccess,
  validateCompanyRecordAccessWrites,
} from 'src/engine/twenty-orm/utils/resolve-company-record-access.util';

const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const USER_WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const USER_ROLE_ID = '33333333-3333-4333-8333-333333333333';
const APPLICATION_ROLE_ID = '44444444-4444-4444-8444-444444444444';
const WORKSPACE_MEMBER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SYSTEM_AUTH = buildSystemAuthContext(WORKSPACE_ID);
const AUTH: UserWorkspaceAuthContext = {
  type: 'user',
  workspace: SYSTEM_AUTH.workspace,
  userWorkspaceId: USER_WORKSPACE_ID,
  user: { id: USER_WORKSPACE_ID } as UserWorkspaceAuthContext['user'],
  workspaceMemberId: WORKSPACE_MEMBER_ID.toUpperCase(),
  workspaceMember: {
    id: WORKSPACE_MEMBER_ID,
  } as UserWorkspaceAuthContext['workspaceMember'],
  application: {
    defaultRoleId: APPLICATION_ROLE_ID,
  } as UserWorkspaceAuthContext['application'],
};

const OWNER_FIELD_IDENTIFIER =
  STANDARD_OBJECTS.company.fields.accountOwner.universalIdentifier;
const OWNER_FIELD_ID = 'owner-field';
const COMPANY = getStandardFlatObjectMetadataMock({
  workspaceId: WORKSPACE_ID,
  nameSingular: 'company',
  universalIdentifier: STANDARD_OBJECTS.company.universalIdentifier,
  fieldIds: [OWNER_FIELD_ID],
});
const WORKSPACE_MEMBER = getStandardFlatObjectMetadataMock({
  workspaceId: WORKSPACE_ID,
  universalIdentifier: STANDARD_OBJECTS.workspaceMember.universalIdentifier,
});

const OWNER_FIELD = {
  workspaceId: WORKSPACE_ID,
  objectMetadataId: COMPANY.id,
  id: OWNER_FIELD_ID,
  name: 'accountOwner',
  type: FieldMetadataType.RELATION,
  isActive: true,
  settings: {
    relationType: RelationType.MANY_TO_ONE,
    joinColumnName: 'accountOwnerId',
  },
  relationTargetObjectMetadataId: WORKSPACE_MEMBER.id,
};

const resolve = ({
  testMapping = {
    [WORKSPACE_ID]: { [USER_ROLE_ID]: 'ALL', [APPLICATION_ROLE_ID]: 'OWN' },
  },
  authContext = AUTH,
  ownerField = OWNER_FIELD,
  hasAssignedRole = true,
  objectMetadata = COMPANY,
}: Partial<Parameters<typeof resolveCompanyRecordAccess>[0]> & {
  ownerField?: typeof OWNER_FIELD;
  hasAssignedRole?: boolean;
} = {}) => {
  type Context = Parameters<
    typeof resolveCompanyRecordAccess
  >[0]['internalContext'];

  return resolveCompanyRecordAccess({
    testMapping,
    authContext,
    objectMetadata,
    internalContext: {
      workspaceId: WORKSPACE_ID,
      userWorkspaceRoleMap: hasAssignedRole
        ? { [USER_WORKSPACE_ID]: USER_ROLE_ID }
        : {},
      apiKeyRoleMap: {},
      flatFieldMetadataMaps: {
        byUniversalIdentifier: { [OWNER_FIELD_IDENTIFIER]: ownerField },
      } as Context['flatFieldMetadataMaps'],
      flatObjectMetadataMaps: {
        byUniversalIdentifier: {
          [WORKSPACE_MEMBER.universalIdentifier]: WORKSPACE_MEMBER,
        },
      } as Context['flatObjectMetadataMaps'],
    },
  });
};

describe('Company record access', () => {
  it('keeps other workspaces, objects and system operations out of scope', () => {
    expect(resolve({ testMapping: {} })).toEqual({ kind: 'off' });
    expect(resolve({ authContext: SYSTEM_AUTH })).toEqual({ kind: 'off' });
    expect(resolve({ objectMetadata: WORKSPACE_MEMBER })).toEqual({
      kind: 'off',
    });
  });

  it.each([
    ['ALL', 'ALL', { kind: 'all' }],
    ['ALL', 'OWN', { kind: 'own', workspaceMemberId: WORKSPACE_MEMBER_ID }],
    ['OWN', 'ALL', { kind: 'own', workspaceMemberId: WORKSPACE_MEMBER_ID }],
    ['OWN', 'NONE', { kind: 'denied' }],
    ['ALL', 'missing', { kind: 'denied' }],
  ])(
    'intersects the user role %s with application role %s',
    (userMode, applicationMode, expected) => {
      expect(
        resolve({
          testMapping: {
            [WORKSPACE_ID]: {
              [USER_ROLE_ID]: userMode,
              [APPLICATION_ROLE_ID]: applicationMode,
            },
          },
        }),
      ).toEqual(expected);
    },
  );

  it('fails closed without a trusted assignment, valid identity or Company owner relation', () => {
    expect(resolve({ hasAssignedRole: false })).toEqual({ kind: 'denied' });
    expect(
      resolve({
        authContext: { ...AUTH, workspaceMemberId: USER_WORKSPACE_ID },
      }),
    ).toEqual({ kind: 'denied' });
    expect(
      resolve({
        authContext: {
          ...AUTH,
          workspace: { ...AUTH.workspace, id: USER_WORKSPACE_ID },
        },
      }),
    ).toEqual({ kind: 'denied' });
    expect(resolve({ testMapping: false })).toEqual({ kind: 'denied' });
    expect(
      resolve({
        ownerField: {
          ...OWNER_FIELD,
          settings: { ...OWNER_FIELD.settings, joinColumnName: 'unexpectedId' },
        },
      }),
    ).toEqual({ kind: 'denied' });
  });

  it('matches normalized owner UUIDs and refuses missing or different owners', () => {
    const access = resolve();

    expect(() =>
      validateCompanyRecordAccessWrites(access, [
        { accountOwnerId: WORKSPACE_MEMBER_ID.toUpperCase() },
      ]),
    ).not.toThrow();

    for (const accountOwnerId of [
      undefined,
      null,
      'invalid',
      USER_WORKSPACE_ID,
    ]) {
      expect(() =>
        validateCompanyRecordAccessWrites(access, [{ accountOwnerId }]),
      ).toThrow();
    }
  });
});
