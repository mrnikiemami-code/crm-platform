import { renderHook } from '@testing-library/react';
import {
  FieldMetadataType,
  RecordFilterGroupLogicalOperator,
  ViewFilterOperand,
} from 'twenty-shared/types';
import { turnRecordFilterIntoRecordGqlOperationFilter } from 'twenty-shared/utils';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import {
  buildWorkspaceMemberFilterJsonValue,
  parseWorkspaceMemberFilterValue,
} from '@/object-record/record-field/ui/form-types/utils/parseWorkspaceMemberFilterValue';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import {
  convertPredicateGroupToRecordFilterGroup,
  convertPredicateToRecordFilter,
  convertRecordFilterGroupToPredicateGroup,
  convertRecordFilterToPredicate,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion';
import { useRecordLevelPermissionFilterInitialization } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionFilterInitialization';
import { useRecordLevelPermissionSyncToDraftRole } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionSyncToDraftRole';
import { settingsDraftRoleFamilyState } from '@/settings/roles/states/settingsDraftRoleFamilyState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import {
  type RowLevelPermissionPredicate,
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from '~/generated-metadata/graphql';
import {
  BASE_ROLE_MOCK_GRANTS_ALL,
  rolesMockHookWrapper,
} from '~/testing/mock-data/roles/roles-mock';

jest.mock(
  '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion',
  () => {
    const actual = jest.requireActual<{
      convertPredicateToRecordFilter: typeof convertPredicateToRecordFilter;
      convertPredicateGroupToRecordFilterGroup: typeof convertPredicateGroupToRecordFilterGroup;
      convertRecordFilterToPredicate: typeof convertRecordFilterToPredicate;
      convertRecordFilterGroupToPredicateGroup: typeof convertRecordFilterGroupToPredicateGroup;
    }>(
      '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion',
    );

    return {
      convertPredicateToRecordFilter: jest.fn(
        actual.convertPredicateToRecordFilter,
      ),
      convertPredicateGroupToRecordFilterGroup: jest.fn(
        actual.convertPredicateGroupToRecordFilterGroup,
      ),
      convertRecordFilterToPredicate: jest.fn(
        actual.convertRecordFilterToPredicate,
      ),
      convertRecordFilterGroupToPredicateGroup: jest.fn(
        actual.convertRecordFilterGroupToPredicateGroup,
      ),
    };
  },
);

const ROLE_ID = BASE_ROLE_MOCK_GRANTS_ALL.id;
const OBJECT = { id: 'eventLead' } as EnrichedObjectMetadataItem;
const NUMERIC_FIELD = {
  id: 'numeric-field',
  type: FieldMetadataType.NUMERIC,
  label: 'Amount',
} as FieldMetadataItem;
const EXACT_DECIMAL = '9007199254740993.00000000000000000100';
const UPDATED_DECIMAL = '-9007199254740993.00000000000000000700';
const PREDICATE: RowLevelPermissionPredicate = {
  id: 'numeric-predicate',
  roleId: ROLE_ID,
  objectMetadataId: OBJECT.id,
  fieldMetadataId: NUMERIC_FIELD.id,
  operand: RowLevelPermissionPredicateOperand.IS,
  value: EXACT_DECIMAL,
  rowLevelPermissionPredicateGroupId: 'child-group',
  positionInRowLevelPermissionPredicateGroup: 0,
};

it('calls all four independent converters through the editor hooks and keeps NUMERIC exact', () => {
  const root = {
    id: 'root-group',
    roleId: ROLE_ID,
    objectMetadataId: OBJECT.id,
    logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
  };
  const child = {
    ...root,
    id: 'child-group',
    logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.OR,
    parentRowLevelPermissionPredicateGroupId: root.id,
    positionInRowLevelPermissionPredicateGroup: 0,
  };
  const draft = {
    ...BASE_ROLE_MOCK_GRANTS_ALL,
    rowLevelPermissionPredicates: [PREDICATE],
    rowLevelPermissionPredicateGroups: [root, child],
  };
  const draftAtom = settingsDraftRoleFamilyState.atomFamily(ROLE_ID);
  jotaiStore.set(draftAtom, draft);
  const setCurrentRecordFilters = jest.fn<void, [RecordFilter[]]>();
  const setCurrentRecordFilterGroups = jest.fn<void, [RecordFilterGroup[]]>();
  const { result } = renderHook(() =>
    useRecordLevelPermissionFilterInitialization({
      roleId: ROLE_ID,
      objectMetadataItem: OBJECT,
      settingsDraftRole: draft,
      filterableFieldMetadataItems: [NUMERIC_FIELD],
      setCurrentRecordFilters,
      setCurrentRecordFilterGroups,
      setRecordFilterUsedInAdvancedFilterDropdownRow: jest.fn(),
    }),
  );

  expect(result.current.hasInitialized).toBe(true);
  expect(convertPredicateToRecordFilter).toHaveBeenCalledWith(
    PREDICATE,
    NUMERIC_FIELD,
  );
  expect(
    jest
      .mocked(convertPredicateGroupToRecordFilterGroup)
      .mock.calls.map(([group]) => group),
  ).toEqual([root, child]);
  const [filter] = setCurrentRecordFilters.mock.calls[0][0];
  const [rootFilterGroup, childFilterGroup] =
    setCurrentRecordFilterGroups.mock.calls[0][0];
  expect(filter).toMatchObject({
    value: EXACT_DECIMAL,
    displayValue: EXACT_DECIMAL,
    type: 'NUMBER',
    positionInRecordFilterGroup: 0,
  });
  expect(childFilterGroup).toMatchObject({
    parentRecordFilterGroupId: root.id,
    logicalOperator: RecordFilterGroupLogicalOperator.OR,
    positionInRecordFilterGroup: 0,
  });

  const updatedFilter = { ...filter, value: UPDATED_DECIMAL };
  const updatedChild = {
    ...childFilterGroup,
    logicalOperator: RecordFilterGroupLogicalOperator.AND,
  };
  renderHook(
    () =>
      useRecordLevelPermissionSyncToDraftRole({
        roleId: ROLE_ID,
        objectMetadataItem: OBJECT,
        currentRecordFilters: [updatedFilter],
        currentRecordFilterGroups: [rootFilterGroup, updatedChild],
        hasInitialized: true,
      }),
    { wrapper: rolesMockHookWrapper },
  );

  expect(convertRecordFilterToPredicate).toHaveBeenCalledWith(
    updatedFilter,
    ROLE_ID,
    OBJECT.id,
  );
  expect(convertRecordFilterGroupToPredicateGroup).toHaveBeenCalledWith(
    updatedChild,
    ROLE_ID,
    OBJECT.id,
  );
  expect(jotaiStore.get(draftAtom).rowLevelPermissionPredicates).toEqual([
    {
      ...PREDICATE,
      __typename: 'RowLevelPermissionPredicate',
      value: UPDATED_DECIMAL,
      subFieldName: null,
      workspaceMemberFieldMetadataId: null,
      workspaceMemberSubFieldName: null,
    },
  ]);
  expect(jotaiStore.get(draftAtom).rowLevelPermissionPredicateGroups).toEqual([
    root,
    {
      ...child,
      __typename: 'RowLevelPermissionPredicateGroup',
      logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
    },
  ]);
});

it.each([
  { input: null, output: '' },
  { input: undefined, output: '' },
  { input: false, output: 'false' },
  { input: 0, output: '0' },
  { input: ['one', 'two'], output: '["one","two"]' },
  { input: { key: 'value' }, output: '{"key":"value"}' },
])(
  'retains the native static representation for $input',
  ({ input, output }) => {
    const predicate = {
      ...PREDICATE,
      value: input,
      rowLevelPermissionPredicateGroupId: null,
    };
    expect(convertPredicateToRecordFilter(predicate, undefined)).toBeNull();
    const filter = convertPredicateToRecordFilter(predicate, NUMERIC_FIELD);
    if (filter === null) {
      throw new Error('Field metadata is present');
    }
    expect(filter).toMatchObject({
      value: output,
      displayValue: output,
      rlsDynamicValue: null,
    });
    expect(filter.recordFilterGroupId).toBeUndefined();
    expect(
      convertRecordFilterToPredicate(filter, ROLE_ID, OBJECT.id),
    ).toMatchObject({
      value: output || null,
      rowLevelPermissionPredicateGroupId: null,
    });
  },
);

it('keeps both subfields and uses NULL rather than the static value for WorkspaceMember conditions', () => {
  const predicate = {
    ...PREDICATE,
    subFieldName: 'city',
    workspaceMemberFieldMetadataId: 'member-address',
    workspaceMemberSubFieldName: 'city',
  };
  const addressField = { ...NUMERIC_FIELD, type: FieldMetadataType.ADDRESS };
  const filter = convertPredicateToRecordFilter(predicate, addressField);
  if (filter === null) {
    throw new Error('Field metadata is present');
  }
  expect(filter).toMatchObject({
    subFieldName: 'city',
    rlsDynamicValue: {
      workspaceMemberFieldMetadataId: 'member-address',
      workspaceMemberSubFieldName: 'city',
    },
  });
  expect(convertRecordFilterToPredicate(filter, ROLE_ID, OBJECT.id)).toEqual({
    ...predicate,
    __typename: 'RowLevelPermissionPredicate',
    value: null,
  });
});

const MEMBER_IDS = [
  'a0000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000002',
  'a0000000-0000-4000-8000-000000000003',
];
const MEMBER_FIELD = {
  id: 'assignee',
  name: 'assignee',
  label: 'Assignee',
  type: FieldMetadataType.RELATION,
};

it('round-trips a multi-member permission through the native picker format and compiles all IDs', () => {
  const initial = parseWorkspaceMemberFilterValue(MEMBER_IDS[0]);
  expect(initial.selectedRecordIds).toEqual([MEMBER_IDS[0]]);
  const selected = {
    ...initial,
    selectedRecordIds: MEMBER_IDS,
  };
  const value = buildWorkspaceMemberFilterJsonValue(selected);
  const filter = convertPredicateToRecordFilter(
    {
      ...PREDICATE,
      fieldMetadataId: MEMBER_FIELD.id,
      value,
    },
    MEMBER_FIELD as FieldMetadataItem,
  );

  if (filter === null) {
    throw new Error('Field metadata is present');
  }

  const saved = convertRecordFilterToPredicate(filter, ROLE_ID, OBJECT.id);
  const reopened = convertPredicateToRecordFilter(
    saved,
    MEMBER_FIELD as FieldMetadataItem,
  );

  expect(reopened?.value).toBe(value);
  expect(parseWorkspaceMemberFilterValue(reopened?.value)).toEqual(selected);

  const compile = (operand: ViewFilterOperand, filterValue = value) =>
    turnRecordFilterIntoRecordGqlOperationFilter({
      recordFilter: { ...filter, operand, value: filterValue },
      fieldMetadataItemById: new Map([[MEMBER_FIELD.id, MEMBER_FIELD]]),
      filterValueDependencies: {},
    });

  expect(compile(ViewFilterOperand.IS, MEMBER_IDS[0])).toEqual({
    assigneeId: { in: [MEMBER_IDS[0]] },
  });
  expect(compile(ViewFilterOperand.IS)).toEqual({
    assigneeId: { in: MEMBER_IDS },
  });
  expect(compile(ViewFilterOperand.IS_NOT)).toEqual({
    or: [
      { not: { assigneeId: { in: MEMBER_IDS } } },
      { assigneeId: { is: 'NULL' } },
    ],
  });

  const currentMemberId = 'b0000000-0000-4000-8000-000000000001';
  const withCurrentMember = buildWorkspaceMemberFilterJsonValue({
    ...selected,
    isCurrentWorkspaceMemberSelected: true,
  });
  expect(
    turnRecordFilterIntoRecordGqlOperationFilter({
      recordFilter: {
        ...filter,
        operand: ViewFilterOperand.IS,
        value: withCurrentMember,
      },
      fieldMetadataItemById: new Map([[MEMBER_FIELD.id, MEMBER_FIELD]]),
      filterValueDependencies: { currentWorkspaceMemberId: currentMemberId },
    }),
  ).toEqual({ assigneeId: { in: [...MEMBER_IDS, currentMemberId] } });

  const remaining = MEMBER_IDS.slice(1);
  expect(
    compile(
      ViewFilterOperand.IS,
      buildWorkspaceMemberFilterJsonValue({
        ...selected,
        selectedRecordIds: remaining,
      }),
    ),
  ).toEqual({ assigneeId: { in: remaining } });
  expect(
    compile(
      ViewFilterOperand.IS,
      buildWorkspaceMemberFilterJsonValue({
        ...selected,
        selectedRecordIds: [],
      }),
    ),
  ).toBeUndefined();
});
