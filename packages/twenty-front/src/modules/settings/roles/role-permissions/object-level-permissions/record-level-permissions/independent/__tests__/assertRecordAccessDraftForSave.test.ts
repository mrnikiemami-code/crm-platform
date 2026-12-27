import {
  assertRecordAccessDraftForSave,
  hasLoadedRecordAccessRules,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/assertRecordAccessDraftForSave';

const group = {
  id: 'g',
  roleId: 'role',
  objectMetadataId: 'company',
  logicalOperator: 'AND',
};
const rule = {
  id: 'rule',
  roleId: 'role',
  objectMetadataId: 'company',
  rowLevelPermissionPredicateGroupId: group.id,
};
const persisted = {
  id: 'role',
  rowLevelPermissionPredicates: [rule],
  rowLevelPermissionPredicateGroups: [group],
};

const check = (draft: Parameters<typeof assertRecordAccessDraftForSave>[1]) =>
  assertRecordAccessDraftForSave('role', draft, persisted, false);

it('accepts an explicit clear and a new role with nested groups', () => {
  expect(() =>
    check({
      id: 'role',
      rowLevelPermissionPredicates: [],
      rowLevelPermissionPredicateGroups: [],
    }),
  ).not.toThrow();
  expect(() =>
    assertRecordAccessDraftForSave(
      'role',
      {
        ...persisted,
        rowLevelPermissionPredicateGroups: [
          { ...group, parentRowLevelPermissionPredicateGroupId: 'parent' },
          { ...group, id: 'parent', logicalOperator: 'OR' },
        ],
      },
      undefined,
      true,
    ),
  ).not.toThrow();
});

it('requires the previous snapshot on updates', () => {
  expect(() =>
    assertRecordAccessDraftForSave('role', persisted, undefined, false),
  ).toThrow();
  expect(() =>
    assertRecordAccessDraftForSave('role', persisted, { id: 'role' }, false),
  ).toThrow();
});

it('rejects incomplete or foreign drafts before deriving deletions', () => {
  for (const draft of [
    { ...persisted, id: 'other' },
    { ...persisted, rowLevelPermissionPredicates: undefined },
    { ...persisted, rowLevelPermissionPredicateGroups: null },
    { ...persisted, rowLevelPermissionPredicates: [rule, rule] },
    { ...persisted, rowLevelPermissionPredicateGroups: [group, group] },
    { ...persisted, rowLevelPermissionPredicates: [{ ...rule, roleId: 'x' }] },
    {
      ...persisted,
      rowLevelPermissionPredicates: [
        {
          ...rule,
          objectMetadataId: 'lead',
          rowLevelPermissionPredicateGroupId: null,
        },
      ],
    },
  ]) {
    expect(() => check(draft)).toThrow();
  }
});

it('rejects invalid operators, dangling links, cross-object links and cycles', () => {
  for (const groups of [
    [],
    [{ ...group, logicalOperator: 'UNKNOWN' }],
    [{ ...group, parentRowLevelPermissionPredicateGroupId: 'missing' }],
    [
      { ...group, parentRowLevelPermissionPredicateGroupId: 'parent' },
      { ...group, id: 'parent', objectMetadataId: 'lead' },
    ],
    [
      { ...group, parentRowLevelPermissionPredicateGroupId: 'parent' },
      { ...group, id: 'parent', parentRowLevelPermissionPredicateGroupId: 'g' },
    ],
  ]) {
    expect(() =>
      check({ ...persisted, rowLevelPermissionPredicateGroups: groups }),
    ).toThrow();
  }
});

it('waits for both rule collections before mounting the editor', () => {
  expect(hasLoadedRecordAccessRules('role', { id: 'role' })).toBe(false);
  expect(hasLoadedRecordAccessRules('other', persisted)).toBe(false);
  expect(
    hasLoadedRecordAccessRules('role', {
      id: 'role',
      rowLevelPermissionPredicates: [],
      rowLevelPermissionPredicateGroups: [],
    }),
  ).toBe(true);
});
