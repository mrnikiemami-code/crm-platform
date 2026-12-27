import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { useFilteredSelectOptionsFromRLSPredicates } from '@/object-record/record-field/ui/meta-types/hooks/independent/useFilteredSelectOptionsFromRLSPredicates';
import { MultiSelectFieldInput } from '@/object-record/record-field/ui/meta-types/input/components/MultiSelectFieldInput';
import { SelectFieldInput } from '@/object-record/record-field/ui/meta-types/input/components/SelectFieldInput';
import { RecordFieldComponentInstanceContext } from '@/object-record/record-field/ui/states/contexts/RecordFieldComponentInstanceContext';
import { render, renderHook, screen, within } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { type ReactNode } from 'react';
import {
  type ObjectPermissions,
  type RowLevelPermissionPredicate,
  type RowLevelPermissionPredicateGroup,
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';
import { type SelectOption } from 'twenty-ui/primitives/input';

jest.mock('@/object-metadata/hooks/useObjectMetadataItems', () => ({
  useObjectMetadataItems: () => ({
    objectMetadataItems: [{ id: 'object', nameSingular: 'ticket' }],
  }),
}));
jest.mock(
  '@/object-record/record-field/ui/meta-types/hooks/useAddSelectOption',
  () => ({
    useAddSelectOption: () => ({ addSelectOption: jest.fn() }),
  }),
);
jest.mock(
  '@/object-record/record-field/ui/meta-types/hooks/useCanAddSelectOption',
  () => ({
    useCanAddSelectOption: () => ({ canAddSelectOption: false }),
  }),
);
jest.mock('@/object-record/record-field/ui/hooks/useClearField', () => ({
  useClearField: () => jest.fn(),
}));
jest.mock('@/ui/layout/selectable-list/hooks/useSelectableList', () => ({
  useSelectableList: () => ({ resetSelectedItem: jest.fn() }),
}));
jest.mock('@/ui/utilities/hotkey/hooks/useHotkeysOnFocusedElement', () => ({
  useHotkeysOnFocusedElement: jest.fn(),
}));
jest.mock(
  '@/object-record/record-field/ui/meta-types/hooks/useSelectField',
  () => ({
    useSelectField: () => ({ fieldDefinition: FIELD_DEFINITION }),
  }),
);
jest.mock(
  '@/object-record/record-field/ui/meta-types/hooks/useMultiSelectField',
  () => ({
    useMultiSelectField: () => ({
      fieldDefinition: FIELD_DEFINITION,
      draftValue: [],
      setDraftValue: jest.fn(),
    }),
  }),
);
jest.mock('@/ui/field/input/components/SelectInput', () => ({
  SelectInput: ({
    options,
    onClear,
  }: {
    options: SelectOption[];
    onClear?: () => void;
  }) => (
    <ul aria-label="Single choice">
      {options.map(({ value }) => (
        <li key={value}>{value}</li>
      ))}
      {onClear && <li>Clear status</li>}
    </ul>
  ),
}));
jest.mock('@/ui/field/input/components/MultiSelectInput', () => ({
  MultiSelectInput: ({ options }: { options: SelectOption[] }) => (
    <ul aria-label="Multiple choices">
      {options.map(({ value }) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  ),
}));

const OPTIONS: SelectOption[] = ['C', 'B', 'A'].map((value) => ({
  label: value,
  value,
}));
const FIELD_DEFINITION = {
  fieldMetadataId: 'status',
  label: 'Status',
  metadata: {
    objectMetadataNameSingular: 'ticket',
    options: OPTIONS,
    isNullable: true,
  },
};
const { IS, IS_NOT, IS_EMPTY, IS_NOT_EMPTY, CONTAINS, DOES_NOT_CONTAIN } =
  RowLevelPermissionPredicateOperand;
const { AND, OR } = RowLevelPermissionPredicateGroupLogicalOperator;

type GroupedPredicate = RowLevelPermissionPredicate & {
  rowLevelPermissionPredicateGroupId?: string | null;
};

const predicate = (
  operand: RowLevelPermissionPredicateOperand,
  value: RowLevelPermissionPredicate['value'],
  overrides: Partial<GroupedPredicate> = {},
): GroupedPredicate => ({
  id: `${operand}-${JSON.stringify(value)}`,
  objectMetadataId: 'object',
  roleId: 'role',
  fieldMetadataId: 'status',
  workspaceMemberFieldMetadataId: null,
  workspaceMemberSubFieldName: null,
  subFieldName: null,
  rowLevelPermissionPredicateGroupId: null,
  operand,
  value,
  ...overrides,
});

const group = (
  id: string,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator,
  parentRowLevelPermissionPredicateGroupId: string | null = null,
): RowLevelPermissionPredicateGroup => ({
  id,
  objectMetadataId: 'object',
  roleId: 'role',
  logicalOperator,
  parentRowLevelPermissionPredicateGroupId,
  positionInRowLevelPermissionPredicateGroup: null,
});

const getWrapper = (
  predicates: GroupedPredicate[],
  groups: RowLevelPermissionPredicateGroup[],
) => {
  const store = createStore();
  const permissions: ObjectPermissions & { objectMetadataId: string } = {
    objectMetadataId: 'object',
    canReadObjectRecords: true,
    canUpdateObjectRecords: true,
    canSoftDeleteObjectRecords: true,
    canDestroyObjectRecords: true,
    restrictedFields: {},
    rowLevelPermissionPredicates: predicates,
    rowLevelPermissionPredicateGroups: groups,
  };
  store.set(currentUserWorkspaceState.atom, {
    permissionFlags: [],
    isImpersonating: false,
    objectsPermissions: [permissions],
  });

  return ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <RecordFieldComponentInstanceContext.Provider
        value={{ instanceId: 'record-field' }}
      >
        {children}
      </RecordFieldComponentInstanceContext.Provider>
    </Provider>
  );
};

const getFiltered = (
  predicates: GroupedPredicate[],
  groups: RowLevelPermissionPredicateGroup[] = [],
  fieldType: 'SELECT' | 'MULTI_SELECT' = 'SELECT',
) => {
  const { result } = renderHook(
    () =>
      useFilteredSelectOptionsFromRLSPredicates({
        fieldMetadataId: 'status',
        fieldType,
        objectMetadataNameSingular: 'ticket',
        options: OPTIONS,
      }),
    { wrapper: getWrapper(predicates, groups) },
  );

  return result.current;
};

it('shows both OR alternatives, in their original order, through the real SELECT input', () => {
  render(<SelectFieldInput />, {
    wrapper: getWrapper(
      [
        predicate(IS, 'A', { rowLevelPermissionPredicateGroupId: 'root' }),
        predicate(IS, '["B"]', { rowLevelPermissionPredicateGroupId: 'root' }),
        predicate(IS, 'C', { objectMetadataId: 'other-object' }),
      ],
      [group('root', OR)],
    ),
  });

  expect(
    within(screen.getByRole('list', { name: 'Single choice' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['B', 'A']);
});

it('evaluates nested AND/OR, preserves an unknown sibling, and intersects ungrouped rules', () => {
  const { filteredOptions } = getFiltered(
    [
      predicate(IS, ['A', 'C'], {
        rowLevelPermissionPredicateGroupId: 'known',
      }),
      predicate(IS_NOT, 'C', { rowLevelPermissionPredicateGroupId: 'known' }),
      predicate(IS, 'B', { rowLevelPermissionPredicateGroupId: 'unknown' }),
      predicate(IS, 'EU', {
        fieldMetadataId: 'region',
        rowLevelPermissionPredicateGroupId: 'unknown',
      }),
      predicate(IS_NOT, 'A', { roleId: 'another-role' }),
    ],
    [
      group('known', AND, 'either'),
      group('unknown', AND, 'either'),
      group('either', OR),
    ],
  );

  expect(filteredOptions.map(({ value }) => value)).toEqual(['B']);
});

it('does not eliminate an OR alternative because a different field or a dynamic value is unresolved', () => {
  const rules = [
    predicate(IS, 'A', { rowLevelPermissionPredicateGroupId: 'root' }),
  ];
  const unknownRules = [
    predicate(IS, 'A', {
      fieldMetadataId: 'region',
      rowLevelPermissionPredicateGroupId: 'root',
    }),
    predicate(IS, 'B', {
      workspaceMemberFieldMetadataId: 'member-status',
      rowLevelPermissionPredicateGroupId: 'root',
    }),
    predicate(IS, null, { rowLevelPermissionPredicateGroupId: 'root' }),
  ];

  for (const rule of unknownRules) {
    expect(getFiltered([...rules, rule], [group('root', OR)])).toEqual({
      filteredOptions: OPTIONS,
      canSelectEmpty: true,
    });
    expect(
      getFiltered([...rules, rule], [group('root', AND)]).filteredOptions.map(
        ({ value }) => value,
      ),
    ).toEqual(['A']);
  }
});

it('treats clearing as a separate candidate under OR, AND and explicit empty values', () => {
  const rules = [
    predicate(IS_EMPTY, null, { rowLevelPermissionPredicateGroupId: 'root' }),
    predicate(IS, 'A', { rowLevelPermissionPredicateGroupId: 'root' }),
  ];

  expect(getFiltered(rules, [group('root', OR)])).toEqual({
    filteredOptions: [OPTIONS[2]],
    canSelectEmpty: true,
  });
  expect(getFiltered(rules, [group('root', AND)])).toEqual({
    filteredOptions: [],
    canSelectEmpty: false,
  });
  expect(
    getFiltered([predicate(IS, ['A', '']), predicate(IS_NOT_EMPTY, null)]),
  ).toEqual({ filteredOptions: [OPTIONS[2]], canSelectEmpty: false });
});

it('keeps options available when group links are missing, cyclic or outside the predicate role', () => {
  const rule = predicate(IS, 'A', {
    rowLevelPermissionPredicateGroupId: 'root',
  });

  for (const groups of [
    [],
    [group('root', AND, 'root')],
    [{ ...group('root', AND), roleId: 'another-role' }],
  ]) {
    expect(getFiltered([rule], groups)).toEqual({
      filteredOptions: OPTIONS,
      canSelectEmpty: true,
    });
  }

  expect(
    getFiltered(
      [{ ...rule, rowLevelPermissionPredicateGroupId: undefined }],
      [group('root', OR)],
    ),
  ).toEqual({ filteredOptions: OPTIONS, canSelectEmpty: true });
});

it('keeps compatible additions visible through the real MULTI_SELECT input but removes a forbidden option', () => {
  render(<MultiSelectFieldInput />, {
    wrapper: getWrapper(
      [
        predicate(CONTAINS, ['A'], {
          rowLevelPermissionPredicateGroupId: 'root',
        }),
        predicate(CONTAINS, 'B', {
          rowLevelPermissionPredicateGroupId: 'root',
        }),
        predicate(DOES_NOT_CONTAIN, 'C'),
      ],
      [group('root', OR)],
    ),
  });

  expect(
    within(screen.getByRole('list', { name: 'Multiple choices' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['B', 'A']);
  expect(
    getFiltered([predicate(CONTAINS, 'A')], [], 'MULTI_SELECT').filteredOptions,
  ).toBe(OPTIONS);
});

it.each([
  { fieldType: 'SELECT' as const, operand: IS },
  { fieldType: 'MULTI_SELECT' as const, operand: CONTAINS },
  { fieldType: 'SELECT' as const, operand: IS_NOT },
  { fieldType: 'MULTI_SELECT' as const, operand: DOES_NOT_CONTAIN },
])(
  'keeps options and clearing available for an unset $fieldType/$operand value',
  ({ fieldType, operand }) => {
    for (const value of ['', '  ', '[]', [], null]) {
      expect(getFiltered([predicate(operand, value)], [], fieldType)).toEqual({
        filteredOptions: OPTIONS,
        canSelectEmpty: true,
      });
    }
  },
);

it.each([
  { fieldType: 'SELECT' as const, operand: IS },
  { fieldType: 'MULTI_SELECT' as const, operand: CONTAINS },
])(
  'preserves explicit empty and nonempty $fieldType options',
  ({ fieldType, operand }) => {
    for (const value of [[''], '[""]']) {
      expect(getFiltered([predicate(operand, value)], [], fieldType)).toEqual({
        filteredOptions: [],
        canSelectEmpty: true,
      });
    }

    expect(getFiltered([predicate(operand, ['A', ''])], [], fieldType)).toEqual(
      {
        filteredOptions: fieldType === 'SELECT' ? [OPTIONS[2]] : OPTIONS,
        canSelectEmpty: true,
      },
    );
  },
);

it('does not discard an explicit IS_EMPTY rule with an unset value', () => {
  expect(getFiltered([predicate(IS_EMPTY, '')])).toEqual({
    filteredOptions: [],
    canSelectEmpty: true,
  });
});
