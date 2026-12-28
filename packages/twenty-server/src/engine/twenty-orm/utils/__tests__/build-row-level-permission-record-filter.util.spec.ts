import {
  FieldMetadataType,
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';
import {
  RECORD_OWNERSHIP_ROLE_FIELD_NAME,
  buildRecordAccessRoleValue,
} from 'twenty-shared/utils';

import {
  type UserWorkspaceAuthContext,
  type WorkspaceAuthContext,
} from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { addFlatEntityToFlatEntityMapsOrThrow } from 'src/engine/metadata-modules/flat-entity/utils/add-flat-entity-to-flat-entity-maps-or-throw.util';
import { createEmptyFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/constant/create-empty-flat-entity-maps.constant';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type FlatRowLevelPermissionPredicateGroupMaps } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-group-maps.type';
import { type FlatRowLevelPermissionPredicateMaps } from 'src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-maps.type';
import { UNSATISFIABLE_RECORD_FILTER } from 'src/engine/twenty-orm/constants/unsatisfiable-record-filter.constant';
import { buildRowLevelPermissionRecordFilter } from 'src/engine/twenty-orm/utils/build-row-level-permission-record-filter.util';
import { buildRowLevelPermissionRecordFilter as buildIndependentRowFilter } from 'src/engine/twenty-orm/utils/independent-record-access/build-row-level-permission-record-filter.util';
import {
  getReferencedRecordAccessRoleIds,
  loadRecordAccessRoleMemberIds,
} from 'src/engine/twenty-orm/utils/independent-record-access/resolve-record-access-role-members.util';
import { resolveRowLevelPermissionRecordFilter } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-row-level-permission-record-filter.util';

const OBJECT_ID = 'object-1';
const WORKSPACE_MEMBER_OBJECT_ID = 'workspace-member-object';
const FIELD_ID = 'field-1';
const STATUS_FIELD_ID = 'status-field';
const WORKSPACE_MEMBER_LOCALE_FIELD_ID = 'workspace-member-locale-field';
const WORKSPACE_MEMBER_TEAM_FIELD_ID = 'workspace-member-team-field';
const USER_ROLE_ID = 'user-role-1';
const APPLICATION_ROLE_ID = 'application-role-1';
const UNRESTRICTED_ROLE_ID = 'unrestricted-role-1';
const LOCALE_BOUND_ROLE_ID = 'locale-bound-role-1';
const TEAM_BOUND_ROLE_ID = 'team-bound-role-1';
const OR_GROUP_ROLE_ID = 'or-group-role-1';
const AND_GROUP_ROLE_ID = 'and-group-role-1';
const NESTED_GROUP_ROLE_ID = 'nested-group-role-1';
const OR_GROUP_ONLY_MEMBER_ROLE_ID = 'or-group-only-member-role-1';

const buildMaps = (
  entities: ({ id: string; universalIdentifier: string } & Record<
    string,
    unknown
  >)[],
) =>
  entities.reduce(
    (maps, entity) =>
      addFlatEntityToFlatEntityMapsOrThrow({
        flatEntity: entity as never,
        flatEntityMaps: maps,
      }),
    createEmptyFlatEntityMaps(),
  );

const flatObjectMetadata = {
  id: OBJECT_ID,
  nameSingular: 'thing',
  namePlural: 'things',
  fieldIds: [FIELD_ID, STATUS_FIELD_ID],
  fieldUniversalIdentifiers: [FIELD_ID, STATUS_FIELD_ID],
} as unknown as FlatObjectMetadata;

const flatFieldMetadataMaps = buildMaps([
  {
    id: FIELD_ID,
    universalIdentifier: FIELD_ID,
    name: 'name',
    type: FieldMetadataType.TEXT,
    objectMetadataId: OBJECT_ID,
  },
  {
    id: STATUS_FIELD_ID,
    universalIdentifier: STATUS_FIELD_ID,
    name: 'status',
    type: FieldMetadataType.SELECT,
    objectMetadataId: OBJECT_ID,
    options: [
      { value: 'OPEN', label: 'Open' },
      { value: 'CLOSED', label: 'Closed' },
    ],
  },
  {
    id: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    universalIdentifier: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    name: 'locale',
    type: FieldMetadataType.TEXT,
    objectMetadataId: WORKSPACE_MEMBER_OBJECT_ID,
  },
  {
    id: WORKSPACE_MEMBER_TEAM_FIELD_ID,
    universalIdentifier: WORKSPACE_MEMBER_TEAM_FIELD_ID,
    name: 'team',
    type: FieldMetadataType.SELECT,
    objectMetadataId: WORKSPACE_MEMBER_OBJECT_ID,
    options: [
      { value: 'OPEN', label: 'Open' },
      { value: 'SALES', label: 'Sales' },
    ],
  },
]) as unknown as FlatEntityMaps<FlatFieldMetadata>;

const buildPredicate = (
  id: string,
  roleId: string,
  predicate: Record<string, unknown>,
) => ({
  id,
  universalIdentifier: id,
  roleId,
  objectMetadataId: OBJECT_ID,
  fieldMetadataId: FIELD_ID,
  operand: 'CONTAINS',
  value: null,
  subFieldName: null,
  workspaceMemberFieldMetadataId: null,
  workspaceMemberSubFieldName: null,
  rowLevelPermissionPredicateGroupId: null,
  positionInRowLevelPermissionPredicateGroup: null,
  deletedAt: null,
  ...predicate,
});

const flatRowLevelPermissionPredicateMaps = buildMaps([
  buildPredicate('predicate-user', USER_ROLE_ID, { value: 'visible-to-user' }),
  buildPredicate('predicate-application', APPLICATION_ROLE_ID, {
    value: 'visible-to-application',
  }),
  buildPredicate('predicate-locale', LOCALE_BOUND_ROLE_ID, {
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
  }),
  buildPredicate('predicate-team', TEAM_BOUND_ROLE_ID, {
    fieldMetadataId: STATUS_FIELD_ID,
    operand: 'IS',
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_TEAM_FIELD_ID,
  }),
  buildPredicate('predicate-or-static', OR_GROUP_ROLE_ID, {
    value: 'shared-with-everyone',
    rowLevelPermissionPredicateGroupId: 'or-group',
  }),
  buildPredicate('predicate-or-member', OR_GROUP_ROLE_ID, {
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    rowLevelPermissionPredicateGroupId: 'or-group',
  }),
  buildPredicate('predicate-and-static', AND_GROUP_ROLE_ID, {
    value: 'shared-with-everyone',
    rowLevelPermissionPredicateGroupId: 'and-group',
  }),
  buildPredicate('predicate-and-member', AND_GROUP_ROLE_ID, {
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    rowLevelPermissionPredicateGroupId: 'and-group',
  }),
  buildPredicate('predicate-nested-static', NESTED_GROUP_ROLE_ID, {
    value: 'kept-branch',
    rowLevelPermissionPredicateGroupId: 'nested-or-group',
  }),
  buildPredicate('predicate-nested-and-static', NESTED_GROUP_ROLE_ID, {
    value: 'denied-branch',
    rowLevelPermissionPredicateGroupId: 'nested-and-group',
  }),
  buildPredicate('predicate-nested-and-member', NESTED_GROUP_ROLE_ID, {
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    rowLevelPermissionPredicateGroupId: 'nested-and-group',
  }),
  buildPredicate('predicate-only-member-first', OR_GROUP_ONLY_MEMBER_ROLE_ID, {
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    rowLevelPermissionPredicateGroupId: 'or-group-only-member',
  }),
  buildPredicate('predicate-only-member-second', OR_GROUP_ONLY_MEMBER_ROLE_ID, {
    workspaceMemberFieldMetadataId: WORKSPACE_MEMBER_LOCALE_FIELD_ID,
    rowLevelPermissionPredicateGroupId: 'or-group-only-member',
  }),
]) as unknown as FlatRowLevelPermissionPredicateMaps;

const buildPredicateGroup = (
  id: string,
  roleId: string,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator,
  parentRowLevelPermissionPredicateGroupId: string | null = null,
) => ({
  id,
  universalIdentifier: id,
  roleId,
  objectMetadataId: OBJECT_ID,
  logicalOperator,
  parentRowLevelPermissionPredicateGroupId,
  deletedAt: null,
});

const flatRowLevelPermissionPredicateGroupMaps = buildMaps([
  buildPredicateGroup(
    'or-group',
    OR_GROUP_ROLE_ID,
    RowLevelPermissionPredicateGroupLogicalOperator.OR,
  ),
  buildPredicateGroup(
    'and-group',
    AND_GROUP_ROLE_ID,
    RowLevelPermissionPredicateGroupLogicalOperator.AND,
  ),
  buildPredicateGroup(
    'nested-or-group',
    NESTED_GROUP_ROLE_ID,
    RowLevelPermissionPredicateGroupLogicalOperator.OR,
  ),
  buildPredicateGroup(
    'nested-and-group',
    NESTED_GROUP_ROLE_ID,
    RowLevelPermissionPredicateGroupLogicalOperator.AND,
    'nested-or-group',
  ),
  buildPredicateGroup(
    'or-group-only-member',
    OR_GROUP_ONLY_MEMBER_ROLE_ID,
    RowLevelPermissionPredicateGroupLogicalOperator.OR,
  ),
]) as unknown as FlatRowLevelPermissionPredicateGroupMaps;

const buildWorkspaceMember = (workspaceMember: Record<string, unknown>) =>
  ({
    id: 'workspace-member-1',
    ...workspaceMember,
  }) as unknown as UserWorkspaceAuthContext['workspaceMember'];

describe.each([
  { implementation: 'native', compile: buildRowLevelPermissionRecordFilter },
  { implementation: 'independent', compile: buildIndependentRowFilter },
])('$implementation buildRowLevelPermissionRecordFilter', ({ compile }) => {
  const build = (
    roleIds: string[],
    workspaceMember?: UserWorkspaceAuthContext['workspaceMember'],
  ) =>
    compile({
      flatRowLevelPermissionPredicateMaps,
      flatRowLevelPermissionPredicateGroupMaps,
      flatFieldMetadataMaps,
      objectMetadata: flatObjectMetadata,
      roleIds,
      workspaceMember,
    });
  it('should return null when no role is given', () => {
    expect(build([])).toBeNull();
  });

  it('should return null when the role has no predicates', () => {
    expect(build([UNRESTRICTED_ROLE_ID])).toBeNull();
  });

  it('should return the role filter as-is for a single role', () => {
    expect(build([USER_ROLE_ID])).toEqual({
      name: { ilike: '%visible-to-user%' },
    });
  });

  it('should keep the restriction when the other role is unrestricted', () => {
    expect(build([USER_ROLE_ID, UNRESTRICTED_ROLE_ID])).toEqual({
      name: { ilike: '%visible-to-user%' },
    });
  });

  it('should require both roles to be satisfied when both restrict', () => {
    expect(build([USER_ROLE_ID, APPLICATION_ROLE_ID])).toEqual({
      and: [
        { name: { ilike: '%visible-to-user%' } },
        { name: { ilike: '%visible-to-application%' } },
      ],
    });
  });

  describe('predicate bound to a workspace member field', () => {
    it('should filter on the value carried by the workspace member', () => {
      expect(
        build(
          [LOCALE_BOUND_ROLE_ID],
          buildWorkspaceMember({ locale: 'fr-FR' }),
        ),
      ).toEqual({ name: { ilike: '%fr-FR%' } });
    });

    it('should match nothing when no workspace member acts, as for an api key', () => {
      expect(build([LOCALE_BOUND_ROLE_ID])).toEqual(
        UNSATISFIABLE_RECORD_FILTER,
      );
    });

    it('should match nothing when the workspace member does not carry the value', () => {
      expect(
        build([LOCALE_BOUND_ROLE_ID], buildWorkspaceMember({ locale: null })),
      ).toEqual(UNSATISFIABLE_RECORD_FILTER);
    });

    it('should match nothing when the workspace member value does not fit the target field', () => {
      expect(
        build([TEAM_BOUND_ROLE_ID], buildWorkspaceMember({ team: 'SALES' })),
      ).toEqual(UNSATISFIABLE_RECORD_FILTER);
    });

    it('should filter on a workspace member value that fits the target field', () => {
      expect(
        build([TEAM_BOUND_ROLE_ID], buildWorkspaceMember({ team: 'OPEN' })),
      ).toEqual({ status: { in: ['OPEN'] } });
    });

    it('should keep matching nothing when the other role is unrestricted', () => {
      expect(build([LOCALE_BOUND_ROLE_ID, UNRESTRICTED_ROLE_ID])).toEqual(
        UNSATISFIABLE_RECORD_FILTER,
      );
    });

    it('should keep the other branches of an OR group it cannot satisfy', () => {
      expect(build([OR_GROUP_ROLE_ID])).toEqual({
        or: [{ name: { ilike: '%shared-with-everyone%' } }],
      });
    });

    it('should keep both branches of an OR group once the member carries the value', () => {
      expect(
        build([OR_GROUP_ROLE_ID], buildWorkspaceMember({ locale: 'fr-FR' })),
      ).toEqual({
        or: [
          { name: { ilike: '%shared-with-everyone%' } },
          { name: { ilike: '%fr-FR%' } },
        ],
      });
    });

    it('should match nothing when an AND group holds a branch it cannot satisfy', () => {
      expect(build([AND_GROUP_ROLE_ID])).toEqual(UNSATISFIABLE_RECORD_FILTER);
    });

    it('should drop a nested AND branch it cannot satisfy and keep its sibling', () => {
      expect(build([NESTED_GROUP_ROLE_ID])).toEqual({
        or: [{ name: { ilike: '%kept-branch%' } }],
      });
    });

    it('should match nothing when no branch of an OR group can be satisfied', () => {
      expect(build([OR_GROUP_ONLY_MEMBER_ROLE_ID])).toEqual(
        UNSATISFIABLE_RECORD_FILTER,
      );
    });

    it('should keep matching nothing when the other role restricts', () => {
      expect(build([LOCALE_BOUND_ROLE_ID, USER_ROLE_ID])).toEqual({
        and: [
          UNSATISFIABLE_RECORD_FILTER,
          { name: { ilike: '%visible-to-user%' } },
        ],
      });
    });
  });
});

describe('independent resolveRowLevelPermissionRecordFilter', () => {
  const workspaceId = 'workspace-1';
  const objectMetadata = { ...flatObjectMetadata, workspaceId };
  const internalContext = {
    workspaceId,
    flatFieldMetadataMaps,
    flatRowLevelPermissionPredicateMaps,
    flatRowLevelPermissionPredicateGroupMaps,
    apiKeyRoleMap: { 'restricted-key': USER_ROLE_ID },
    userWorkspaceRoleMap: {},
    objectIdByNameSingular: { workspaceMember: WORKSPACE_MEMBER_OBJECT_ID },
  };
  const authContext = {
    type: 'apiKey',
    workspace: { id: workspaceId },
    apiKey: { id: 'restricted-key' },
  } as WorkspaceAuthContext;

  it('requires verified member metadata for dynamic values only', () => {
    const user = {
      type: 'user',
      workspace: { id: workspaceId },
      userWorkspaceId: 'membership',
      workspaceMember: buildWorkspaceMember({ locale: 'fr-FR' }),
    } as UserWorkspaceAuthContext;
    const resolve = (roleId: string, memberId?: string) =>
      resolveRowLevelPermissionRecordFilter({
        authContext: user,
        internalContext: {
          ...internalContext,
          userWorkspaceRoleMap: { membership: roleId },
          objectIdByNameSingular: memberId
            ? { workspaceMember: memberId }
            : ({} as Record<string, string>),
        },
        objectMetadata,
      });

    expect(resolve(LOCALE_BOUND_ROLE_ID, WORKSPACE_MEMBER_OBJECT_ID)).toEqual({
      name: { ilike: '%fr-FR%' },
    });
    expect(resolve(LOCALE_BOUND_ROLE_ID)).toEqual(UNSATISFIABLE_RECORD_FILTER);
    expect(resolve(LOCALE_BOUND_ROLE_ID, 'different-object')).toEqual(
      UNSATISFIABLE_RECORD_FILTER,
    );
    expect(resolve(USER_ROLE_ID)).toEqual({
      name: { ilike: '%visible-to-user%' },
    });
  });

  it('uses the API key role and only the target object rules', () => {
    expect(
      resolveRowLevelPermissionRecordFilter({
        authContext,
        internalContext,
        objectMetadata,
      }),
    ).toEqual({ name: { ilike: '%visible-to-user%' } });
    expect(
      resolveRowLevelPermissionRecordFilter({
        authContext,
        internalContext,
        objectMetadata: { ...objectMetadata, id: 'other-object' },
      }),
    ).toBeNull();
  });

  it('rejects an indirect cycle even when group paths are reused', () => {
    const groups = buildMaps([
      buildPredicateGroup(
        'nested-or-group',
        NESTED_GROUP_ROLE_ID,
        RowLevelPermissionPredicateGroupLogicalOperator.OR,
        'nested-and-group',
      ),
      buildPredicateGroup(
        'nested-and-group',
        NESTED_GROUP_ROLE_ID,
        RowLevelPermissionPredicateGroupLogicalOperator.AND,
        'nested-or-group',
      ),
    ]) as FlatRowLevelPermissionPredicateGroupMaps;

    expect(
      buildIndependentRowFilter({
        flatRowLevelPermissionPredicateMaps,
        flatRowLevelPermissionPredicateGroupMaps: groups,
        flatFieldMetadataMaps,
        objectMetadata,
        roleIds: [NESTED_GROUP_ROLE_ID],
        workspaceMember: buildWorkspaceMember({ locale: 'fr-FR' }),
        workspaceMemberObjectMetadataId: WORKSPACE_MEMBER_OBJECT_ID,
      }),
    ).toEqual(UNSATISFIABLE_RECORD_FILTER);
  });

  it('denies a role whose stored predicate group refers back to itself', () => {
    const groupMaps = buildMaps([
      buildPredicateGroup(
        'or-group',
        OR_GROUP_ROLE_ID,
        RowLevelPermissionPredicateGroupLogicalOperator.OR,
        'or-group',
      ),
    ]) as FlatRowLevelPermissionPredicateGroupMaps;

    expect(
      resolveRowLevelPermissionRecordFilter({
        authContext,
        internalContext: {
          ...internalContext,
          flatRowLevelPermissionPredicateGroupMaps: groupMaps,
          apiKeyRoleMap: { 'restricted-key': OR_GROUP_ROLE_ID },
        },
        objectMetadata,
      }),
    ).toEqual(UNSATISFIABLE_RECORD_FILTER);
  });

  it('does not interpret an out-of-workspace scope as unrestricted', () => {
    expect(
      resolveRowLevelPermissionRecordFilter({
        authContext,
        internalContext,
        objectMetadata: { ...objectMetadata, workspaceId: 'other-workspace' },
      }),
    ).toEqual(UNSATISFIABLE_RECORD_FILTER);
  });
});

describe('independent role-valued WorkspaceMember predicates', () => {
  const firstRole = 'a0000000-0000-4000-8000-000000000001';
  const secondRole = 'a0000000-0000-4000-8000-000000000002';
  const owner = 'a0000000-0000-4000-8000-000000000003';
  const other = 'a0000000-0000-4000-8000-000000000004';
  const workspaceId = 'test-workspace';
  const memberField = {
    id: FIELD_ID,
    universalIdentifier: FIELD_ID,
    name: 'owner',
    type: FieldMetadataType.RELATION,
    isActive: true,
    objectMetadataId: OBJECT_ID,
    relationTargetObjectMetadataId: WORKSPACE_MEMBER_OBJECT_ID,
    settings: { relationType: 'MANY_TO_ONE' },
  };
  const ownershipField = {
    ...memberField,
    name: RECORD_OWNERSHIP_ROLE_FIELD_NAME,
    type: FieldMetadataType.UUID,
    isSystem: true,
  };
  const value = buildRecordAccessRoleValue([firstRole, secondRole]);

  const compile = ({
    membersByRole,
    operand = RowLevelPermissionPredicateOperand.IS,
    field = memberField,
    predicateValue = value,
    useLegacyCompiler = false,
  }: {
    membersByRole?: ReadonlyMap<string, readonly string[]>;
    operand?: RowLevelPermissionPredicateOperand;
    field?: typeof memberField | typeof ownershipField;
    predicateValue?: string;
    useLegacyCompiler?: boolean;
  }) => {
    const args = {
      flatFieldMetadataMaps: buildMaps([
        field,
      ]) as unknown as FlatEntityMaps<FlatFieldMetadata>,
      flatRowLevelPermissionPredicateMaps: buildMaps([
        buildPredicate('role-value', USER_ROLE_ID, {
          workspaceId,
          operand,
          value: predicateValue,
        }),
      ]) as unknown as FlatRowLevelPermissionPredicateMaps,
      flatRowLevelPermissionPredicateGroupMaps,
      objectMetadata: { ...flatObjectMetadata, workspaceId },
      workspaceMemberObjectMetadataId: WORKSPACE_MEMBER_OBJECT_ID,
      roleIds: [USER_ROLE_ID],
      recordAccessRoleMemberIdsByRoleId: membersByRole,
    };

    return useLegacyCompiler
      ? buildRowLevelPermissionRecordFilter(args)
      : buildIndependentRowFilter(args);
  };

  it('recompiles the same stored rule against changed membership and deduplicates members', () => {
    expect(
      compile({
        membersByRole: new Map([
          [firstRole, [owner]],
          [secondRole, [owner, other]],
        ]),
      }),
    ).toEqual({ ownerId: { in: [owner, other] } });

    expect(
      compile({
        membersByRole: new Map([
          [firstRole, [owner]],
          [secondRole, []],
        ]),
      }),
    ).toEqual({ ownerId: { in: [owner] } });
  });

  it('applies the native negative relation contract and denies missing or empty membership', () => {
    const operand = RowLevelPermissionPredicateOperand.IS_NOT;
    expect(
      compile({
        membersByRole: new Map([
          [firstRole, [owner]],
          [secondRole, []],
        ]),
        operand,
      }),
    ).toEqual({
      or: [{ not: { ownerId: { in: [owner] } } }, { ownerId: { is: 'NULL' } }],
    });
    expect(compile({ operand })).toBe(UNSATISFIABLE_RECORD_FILTER);
    expect(
      compile({ membersByRole: new Map([[firstRole, [owner]]]), operand }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
    expect(
      compile({
        membersByRole: new Map([
          [firstRole, []],
          [secondRole, []],
        ]),
        operand,
      }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
  });

  it('matches the stored role UUID even when the role has no members', () => {
    expect(
      compile({
        field: ownershipField,
        membersByRole: new Map([
          [firstRole, []],
          [secondRole, [owner]],
        ]),
      }),
    ).toEqual({
      [RECORD_OWNERSHIP_ROLE_FIELD_NAME]: { in: [firstRole, secondRole] },
    });
  });

  it('also enforces live ownership UUIDs in the legacy event filter compiler', () => {
    const args = {
      field: ownershipField,
      useLegacyCompiler: true,
      predicateValue: buildRecordAccessRoleValue([firstRole]),
      operand: RowLevelPermissionPredicateOperand.IS_NOT,
    };

    expect(
      compile({
        ...args,
        membersByRole: new Map([
          [firstRole, []],
          [secondRole, []],
        ]),
      }),
    ).toEqual({
      [RECORD_OWNERSHIP_ROLE_FIELD_NAME]: { in: [secondRole] },
    });
    expect(compile(args)).toBe(UNSATISFIABLE_RECORD_FILTER);
  });

  it('limits negative ownership rules to other live roles', () => {
    const args = {
      field: ownershipField,
      operand: RowLevelPermissionPredicateOperand.IS_NOT,
      predicateValue: buildRecordAccessRoleValue([firstRole]),
    };

    expect(
      compile({
        ...args,
        membersByRole: new Map([
          [firstRole, []],
          [secondRole, []],
        ]),
      }),
    ).toEqual({ [RECORD_OWNERSHIP_ROLE_FIELD_NAME]: { in: [secondRole] } });
    expect(
      compile({ ...args, membersByRole: new Map([[secondRole, []]]) }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
    expect(
      compile({ ...args, membersByRole: new Map([[firstRole, []]]) }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
  });

  it('fails closed when an ownership rule is missing a live role or valid role selection', () => {
    const args = {
      field: ownershipField,
      membersByRole: new Map([[firstRole, []]]),
    };

    expect(compile(args)).toBe(UNSATISFIABLE_RECORD_FILTER);
    for (const predicateValue of [
      '',
      '{"recordAccessRoleIds":[]}',
      '{"recordAccessRoleIds":["invalid"]}',
    ]) {
      expect(compile({ ...args, predicateValue })).toBe(
        UNSATISFIABLE_RECORD_FILTER,
      );
    }
  });

  it('rejects role values on non-member relations and invalid envelopes', () => {
    const membersByRole = new Map([
      [firstRole, [owner]],
      [secondRole, [other]],
    ]);
    expect(
      compile({
        membersByRole,
        field: {
          ...memberField,
          relationTargetObjectMetadataId: 'other-object',
        },
      }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
    expect(
      compile({ membersByRole, predicateValue: '{"recordAccessRoleIds":[]}' }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
    expect(
      compile({
        membersByRole,
        predicateValue: '{"recordAccessRoleIds":["bad"]}',
      }),
    ).toBe(UNSATISFIABLE_RECORD_FILTER);
  });

  it('loads membership in one scoped query and does not query an empty or foreign scope', async () => {
    const query = jest.fn().mockResolvedValue([
      { roleId: firstRole, memberId: owner },
      { roleId: firstRole, memberId: owner },
      { roleId: secondRole, memberId: null },
    ]);
    const validWorkspaceId = 'a0000000-0000-4000-8000-000000000005';
    const metadata = {
      ...flatObjectMetadata,
      nameSingular: 'workspaceMember',
      workspaceId: validWorkspaceId,
    };
    const args = {
      dataSource: { query },
      workspaceId: validWorkspaceId,
      workspaceMemberObjectMetadata: metadata,
      roleIds: [firstRole, secondRole],
    };

    expect(await loadRecordAccessRoleMemberIds(args)).toEqual(
      new Map([
        [firstRole, [owner]],
        [secondRole, []],
      ]),
    );
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('uw."workspaceId" = r."workspaceId"'),
      [validWorkspaceId, [firstRole, secondRole]],
    );

    await loadRecordAccessRoleMemberIds({ ...args, roleIds: [] });
    await loadRecordAccessRoleMemberIds({
      ...args,
      workspaceMemberObjectMetadata: { ...metadata, workspaceId: 'foreign' },
    });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('loads only roles referenced by the active principal in the current workspace', () => {
    const predicates = buildMaps([
      buildPredicate('one', USER_ROLE_ID, {
        workspaceId,
        value,
        operand: 'IS',
      }),
      buildPredicate('two', APPLICATION_ROLE_ID, {
        workspaceId,
        value: buildRecordAccessRoleValue([owner]),
        operand: 'IS',
      }),
      buildPredicate('foreign', USER_ROLE_ID, {
        workspaceId: 'other-workspace',
        value: buildRecordAccessRoleValue([other]),
        operand: 'IS',
      }),
    ]) as unknown as FlatRowLevelPermissionPredicateMaps;

    expect(
      getReferencedRecordAccessRoleIds({
        workspaceId,
        predicates,
        authRoleIds: [USER_ROLE_ID],
      }),
    ).toEqual([firstRole, secondRole]);
    expect(
      getReferencedRecordAccessRoleIds({
        workspaceId,
        predicates,
        authRoleIds: [],
      }),
    ).toEqual([]);
  });
});
