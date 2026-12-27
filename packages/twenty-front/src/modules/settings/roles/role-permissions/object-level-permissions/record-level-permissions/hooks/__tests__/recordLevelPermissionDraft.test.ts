import { renderHook } from '@testing-library/react';
import {
  FieldMetadataType,
  RecordFilterGroupLogicalOperator,
} from 'twenty-shared/types';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import {
  buildRecordAccessEditorChildren,
  getChangedRecordAccessObjects,
  getRecordAccessReferencedGroups,
  hasCompleteRecordAccessEditorGraph,
  replaceRecordAccessObjectRules,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessDraftRules';
import {
  convertPredicateGroupToRecordFilterGroup,
  convertPredicateToRecordFilter,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/utils/recordLevelPermissionPredicateConversion';
import { useRecordLevelPermissionFilterInitialization } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionFilterInitialization';
import { useRecordLevelPermissionSyncToDraftRole } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionSyncToDraftRole';
import { settingsDraftRoleFamilyState } from '@/settings/roles/states/settingsDraftRoleFamilyState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import {
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from '~/generated-metadata/graphql';
import {
  BASE_ROLE_MOCK_GRANTS_ALL,
  rolesMockHookWrapper,
} from '~/testing/mock-data/roles/roles-mock';

const ROLE_ID = BASE_ROLE_MOCK_GRANTS_ALL.id;
const COMPANY_OBJECT = { id: 'company' } as EnrichedObjectMetadataItem;
const CUSTOM_OBJECT = { id: 'eventLead' } as EnrichedObjectMetadataItem;
const FIELD = {
  id: 'field',
  label: 'Name',
  type: FieldMetadataType.TEXT,
} as FieldMetadataItem;

const companyRoot = {
  id: 'company-root',
  objectMetadataId: COMPANY_OBJECT.id,
  roleId: ROLE_ID,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
};
const companyBranch = {
  ...companyRoot,
  id: 'company-branch',
  parentRowLevelPermissionPredicateGroupId: companyRoot.id,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.OR,
  positionInRowLevelPermissionPredicateGroup: 0,
};
const companyLeaf = {
  ...companyRoot,
  id: 'company-leaf',
  parentRowLevelPermissionPredicateGroupId: companyBranch.id,
};
const customRoot = {
  ...companyRoot,
  id: 'custom-root',
  objectMetadataId: CUSTOM_OBJECT.id,
};
const companyPredicate = {
  id: 'company-predicate',
  roleId: ROLE_ID,
  objectMetadataId: COMPANY_OBJECT.id,
  fieldMetadataId: FIELD.id,
  operand: RowLevelPermissionPredicateOperand.IS,
  rowLevelPermissionPredicateGroupId: companyLeaf.id,
  workspaceMemberFieldMetadataId: 'member-field',
  workspaceMemberSubFieldName: 'city',
  positionInRowLevelPermissionPredicateGroup: 0,
};
const customPredicate = {
  ...companyPredicate,
  id: 'custom-predicate',
  objectMetadataId: CUSTOM_OBJECT.id,
  rowLevelPermissionPredicateGroupId: customRoot.id,
};
const draft = {
  ...BASE_ROLE_MOCK_GRANTS_ALL,
  rowLevelPermissionPredicates: [companyPredicate, customPredicate],
  rowLevelPermissionPredicateGroups: [
    companyRoot,
    companyBranch,
    companyLeaf,
    customRoot,
  ],
};
const draftAtom = settingsDraftRoleFamilyState.atomFamily(ROLE_ID);

it('loads ordered nested groups and dynamic values only for the active role and object', () => {
  const setCurrentRecordFilters = jest.fn();
  const setCurrentRecordFilterGroups = jest.fn();
  const setRecordFilterUsedInAdvancedFilterDropdownRow = jest.fn();
  const otherRoleGroup = {
    ...companyRoot,
    id: 'other-role-root',
    roleId: 'other-role',
  };
  const { result, rerender } = renderHook(
    ({ objectMetadataItem }) =>
      useRecordLevelPermissionFilterInitialization({
        roleId: ROLE_ID,
        objectMetadataItem,
        settingsDraftRole: {
          ...draft,
          rowLevelPermissionPredicateGroups: [
            ...draft.rowLevelPermissionPredicateGroups,
            otherRoleGroup,
          ],
        },
        filterableFieldMetadataItems: [FIELD],
        setCurrentRecordFilters,
        setCurrentRecordFilterGroups,
        setRecordFilterUsedInAdvancedFilterDropdownRow,
      }),
    { initialProps: { objectMetadataItem: COMPANY_OBJECT } },
  );

  expect(result.current.hasInitialized).toBe(true);
  expect(setCurrentRecordFilterGroups).toHaveBeenLastCalledWith([
    expect.objectContaining({
      id: companyRoot.id,
      logicalOperator: RecordFilterGroupLogicalOperator.AND,
    }),
    expect.objectContaining({
      id: companyBranch.id,
      parentRecordFilterGroupId: companyRoot.id,
      logicalOperator: RecordFilterGroupLogicalOperator.OR,
      positionInRecordFilterGroup: 0,
    }),
    expect.objectContaining({
      id: companyLeaf.id,
      parentRecordFilterGroupId: companyBranch.id,
    }),
  ]);
  expect(setCurrentRecordFilters).toHaveBeenLastCalledWith([
    expect.objectContaining({
      id: companyPredicate.id,
      recordFilterGroupId: companyLeaf.id,
      positionInRecordFilterGroup: 0,
      rlsDynamicValue: {
        workspaceMemberFieldMetadataId: 'member-field',
        workspaceMemberSubFieldName: 'city',
      },
    }),
  ]);

  rerender({ objectMetadataItem: CUSTOM_OBJECT });

  expect(setCurrentRecordFilterGroups).toHaveBeenLastCalledWith([
    expect.objectContaining({ id: customRoot.id }),
  ]);
  expect(setCurrentRecordFilters).toHaveBeenLastCalledWith([
    expect.objectContaining({ id: customPredicate.id }),
  ]);
});

it('does not overwrite the draft before initialization and removes only the active object’s rules', () => {
  jotaiStore.set(draftAtom, draft);

  const { rerender } = renderHook(
    ({ hasInitialized }) =>
      useRecordLevelPermissionSyncToDraftRole({
        roleId: ROLE_ID,
        objectMetadataItem: COMPANY_OBJECT,
        currentRecordFilters: [],
        currentRecordFilterGroups: [],
        hasInitialized,
      }),
    { initialProps: { hasInitialized: false }, wrapper: rolesMockHookWrapper },
  );

  expect(jotaiStore.get(draftAtom)).toBe(draft);

  rerender({ hasInitialized: true });

  expect(jotaiStore.get(draftAtom).rowLevelPermissionPredicates).toEqual([
    customPredicate,
  ]);
  expect(jotaiStore.get(draftAtom).rowLevelPermissionPredicateGroups).toEqual([
    customRoot,
  ]);
});

it('does not initialize or drop a persisted condition until its field metadata is available', () => {
  const setCurrentRecordFilters = jest.fn();
  const setCurrentRecordFilterGroups = jest.fn();
  const { result, rerender } = renderHook(
    ({ fields }: { fields: FieldMetadataItem[] }) =>
      useRecordLevelPermissionFilterInitialization({
        roleId: ROLE_ID,
        objectMetadataItem: COMPANY_OBJECT,
        settingsDraftRole: draft,
        filterableFieldMetadataItems: fields,
        setCurrentRecordFilters,
        setCurrentRecordFilterGroups,
        setRecordFilterUsedInAdvancedFilterDropdownRow: jest.fn(),
      }),
    { initialProps: { fields: [] as FieldMetadataItem[] } },
  );
  expect(result.current.hasInitialized).toBe(false);
  expect(setCurrentRecordFilters).not.toHaveBeenCalled();
  expect(setCurrentRecordFilterGroups).not.toHaveBeenCalled();

  rerender({ fields: [FIELD] });
  expect(result.current.hasInitialized).toBe(true);
  expect(setCurrentRecordFilters).toHaveBeenLastCalledWith([
    expect.objectContaining({ id: companyPredicate.id }),
  ]);
});

it('preserves the exact draft on an unchanged visit and ignores array ordering', () => {
  const normalized = {
    ...companyPredicate,
    value: null,
    subFieldName: null,
  };
  expect(
    replaceRecordAccessObjectRules(
      draft,
      ROLE_ID,
      COMPANY_OBJECT.id,
      [normalized],
      [companyLeaf, companyBranch, companyRoot],
    ),
  ).toBe(draft);
  expect(
    getChangedRecordAccessObjects(
      {
        ...draft,
        rowLevelPermissionPredicates: [customPredicate, companyPredicate],
        rowLevelPermissionPredicateGroups: [
          ...draft.rowLevelPermissionPredicateGroups,
        ].reverse(),
      },
      draft,
      ROLE_ID,
    ).size,
  ).toBe(0);
});

it('sends only a changed object and includes deletion of its last rule', () => {
  const changed = replaceRecordAccessObjectRules(
    draft,
    ROLE_ID,
    COMPANY_OBJECT.id,
    [],
    [],
  );
  expect([...getChangedRecordAccessObjects(changed, draft, ROLE_ID)]).toEqual([
    [COMPANY_OBJECT.id, { predicates: [], groups: [] }],
  ]);
  expect(changed.rowLevelPermissionPredicates).toEqual([customPredicate]);
  expect(changed.rowLevelPermissionPredicateGroups).toEqual([customRoot]);
});

it('retains scoped ancestors and rejects disconnected/cyclic group metadata', () => {
  const validGroups = [companyRoot, companyBranch, companyLeaf];
  expect(
    hasCompleteRecordAccessEditorGraph([companyPredicate], validGroups),
  ).toBe(true);
  expect(
    getRecordAccessReferencedGroups({
      predicates: [companyPredicate],
      groups: validGroups,
    }),
  ).toEqual(validGroups);
  expect(
    hasCompleteRecordAccessEditorGraph(
      [companyPredicate],
      [companyRoot, companyLeaf],
    ),
  ).toBe(false);
  expect(
    hasCompleteRecordAccessEditorGraph(
      [companyPredicate],
      [
        companyRoot,
        {
          ...companyBranch,
          parentRowLevelPermissionPredicateGroupId: companyLeaf.id,
        },
        companyLeaf,
      ],
    ),
  ).toBe(false);
});

it('preserves nested groups and leaf rows for the real editor with mixed branch ordering', () => {
  const filter = convertPredicateToRecordFilter(companyPredicate, FIELD);
  if (filter === null) {
    throw new Error('Test predicate must be convertible');
  }
  const groups = [companyRoot, companyBranch, companyLeaf].map(
    convertPredicateGroupToRecordFilterGroup,
  );
  const direct = {
    ...filter,
    id: 'direct',
    recordFilterGroupId: companyRoot.id,
    positionInRecordFilterGroup: 2,
  };
  const standalone = {
    ...filter,
    id: 'standalone',
    recordFilterGroupId: undefined,
  };
  const tree = buildRecordAccessEditorChildren(
    [filter, direct, standalone],
    groups,
  );
  expect(tree.topLevelChildren.map((child) => child.id)).toEqual([
    companyRoot.id,
    standalone.id,
  ]);
  expect(
    tree.childrenByGroupId.get(companyRoot.id)?.map((child) => child.id),
  ).toEqual([companyBranch.id, direct.id]);
  expect(
    tree.childrenByGroupId.get(companyBranch.id)?.map((child) => child.id),
  ).toEqual([companyLeaf.id]);
  expect(
    tree.childrenByGroupId.get(companyLeaf.id)?.map((child) => child.id),
  ).toEqual([filter.id]);
});

// A newly created role has no previous rules; an existing role with only
// group removal still needs an explicit empty request.
it('handles new roles and explicit group-only deletion', () => {
  expect([
    ...getChangedRecordAccessObjects(draft, null, ROLE_ID).keys(),
  ]).toEqual([COMPANY_OBJECT.id, CUSTOM_OBJECT.id]);
  const before = {
    ...draft,
    rowLevelPermissionPredicates: [],
    rowLevelPermissionPredicateGroups: [companyRoot],
  };
  const after = { ...before, rowLevelPermissionPredicateGroups: [] };
  expect([...getChangedRecordAccessObjects(after, before, ROLE_ID)]).toEqual([
    [COMPANY_OBJECT.id, { predicates: [], groups: [] }],
  ]);
});

it('does not rewrite a different role and preserves the untouched predicate on edit', () => {
  expect(
    replaceRecordAccessObjectRules(
      draft,
      'another-role',
      COMPANY_OBJECT.id,
      [],
      [],
    ),
  ).toBe(draft);
  const edited = replaceRecordAccessObjectRules(
    draft,
    ROLE_ID,
    COMPANY_OBJECT.id,
    [
      {
        ...companyPredicate,
        workspaceMemberFieldMetadataId: 'another-member-field',
      },
    ],
    [companyRoot, companyBranch, companyLeaf],
  );
  expect(
    edited.rowLevelPermissionPredicates?.find(
      (p) => p.id === customPredicate.id,
    ),
  ).toBe(customPredicate);
  expect([
    ...getChangedRecordAccessObjects(edited, draft, ROLE_ID).keys(),
  ]).toEqual([COMPANY_OBJECT.id]);
});

it('allows independent root and ungrouped predicates without changing their grouping', () => {
  expect(
    hasCompleteRecordAccessEditorGraph(
      [{ ...companyPredicate, rowLevelPermissionPredicateGroupId: null }],
      [],
    ),
  ).toBe(true);
  expect(
    hasCompleteRecordAccessEditorGraph(
      [companyPredicate],
      [
        companyRoot,
        companyBranch,
        companyLeaf,
        { ...companyRoot, id: 'second-root' },
      ],
    ),
  ).toBe(true);
});
