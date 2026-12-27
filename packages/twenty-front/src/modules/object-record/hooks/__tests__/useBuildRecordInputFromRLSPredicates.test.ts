import { renderHook } from '@testing-library/react';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getObjectPermissionsForObject } from '@/object-metadata/utils/getObjectPermissionsForObject';
import {
  buildRecordInputFromRLSPredicates,
  useBuildRecordInputFromRLSPredicates,
} from '@/object-record/hooks/independent/useBuildRecordInputFromRLSPredicates';
import { useCreateNewRecord } from '@/object-record/hooks/useCreateNewRecord';
import { useRecordCreationForm } from '@/object-record/record-form/hooks/useRecordCreationForm';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { buildRecordInputFromFilter } from '@/object-record/record-table/utils/buildRecordInputFromFilter';
import { buildRecordInputFromRLSStaticFilters } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/buildRecordInputFromRLSStaticFilters';
import { convertPredicateToRecordFilter } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion';
import {
  FieldMetadataType,
  RelationType,
  type RowLevelPermissionPredicateGroup,
  RowLevelPermissionPredicateGroupLogicalOperator,
  ViewFilterOperand,
} from 'twenty-shared/types';
import {
  type RowLevelPermissionPredicate,
  RowLevelPermissionPredicateOperand,
} from '~/generated-metadata/graphql';

jest.mock('@/object-record/hooks/useBuildRecordInputFromRLSPredicates', () => ({
  useBuildRecordInputFromRLSPredicates: () => {
    throw new Error('Record creation must use the independent defaults hook');
  },
}));
jest.mock('@/object-record/hooks/useCreateOneRecord', () => ({
  useCreateOneRecord: () => ({ createOneRecord: jest.fn() }),
}));
jest.mock('@/object-record/record-form/hooks/useRecordCreationForm', () => ({
  useRecordCreationForm: jest.fn(),
}));
jest.mock('@/object-record/record-index/hooks/useResolveOpenRecordIn', () => ({
  useResolveOpenRecordIn: jest.fn(),
}));
jest.mock('@/object-record/record-store/hooks/useUpsertRecordsInStore', () => ({
  useUpsertRecordsInStore: () => ({ upsertRecordsInStore: jest.fn() }),
}));
jest.mock(
  '@/object-record/record-title-cell/states/newRecordTitleCellToOpenState',
  () => ({}),
);
jest.mock('@/side-panel/hooks/useOpenRecordInSidePanel', () => ({
  useOpenRecordInSidePanel: () => ({ openRecordInSidePanel: jest.fn() }),
}));
jest.mock('@/side-panel/hooks/useSidePanelMenu', () => ({
  useSidePanelMenu: () => ({ closeSidePanelMenu: jest.fn() }),
}));
jest.mock('@/ui/layout/hooks/useWorkspaceSurface', () => ({
  useWorkspaceSurface: () => ({ type: 'page' }),
}));
jest.mock('~/hooks/useNavigateApp', () => ({ useNavigateApp: jest.fn() }));
jest.mock('@/auth/states/currentWorkspaceMemberState', () => ({
  currentWorkspaceMemberState: {},
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: () => ({ id: 'member' }),
}));
jest.mock('@/ui/input/components/internal/date/hooks/useUserTimezone', () => ({
  useUserTimezone: () => ({ userTimezone: 'UTC' }),
}));
jest.mock('@/object-record/hooks/useFindOneRecord', () => ({
  useFindOneRecord: () => ({
    record: { memberAmount: '-9007199254740993.00000000000000000100' },
  }),
}));
jest.mock('@/object-metadata/hooks/useObjectMetadataItem', () => ({
  useObjectMetadataItem: () => ({
    objectMetadataItem: {
      fields: [{ id: 'member-amount', name: 'memberAmount', type: 'NUMERIC' }],
    },
  }),
}));
jest.mock('@/object-record/hooks/useObjectPermissions', () => ({
  useObjectPermissions: () => ({ objectPermissionsByObjectMetadataId: {} }),
}));
jest.mock('@/object-metadata/utils/getObjectPermissionsForObject', () => ({
  getObjectPermissionsForObject: jest.fn(),
}));
jest.mock(
  '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion',
  () => {
    const actual = jest.requireActual<{
      convertPredicateToRecordFilter: typeof convertPredicateToRecordFilter;
    }>(
      '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion',
    );

    return {
      ...actual,
      convertPredicateToRecordFilter: jest.fn(
        actual.convertPredicateToRecordFilter,
      ),
    };
  },
);

const exactValue = '9007199254740993.00000000000000000100';

const objectMetadataItem = {
  id: 'object',
  fields: [
    { id: 'numeric', name: 'amount', type: 'NUMERIC', label: 'Amount' },
    { id: 'dynamic', name: 'dynamicAmount', type: 'NUMERIC', label: 'Dynamic' },
    { id: 'number', name: 'quantity', type: 'NUMBER', label: 'Quantity' },
    { id: 'text', name: 'name', type: 'TEXT', label: 'Name' },
  ],
} as unknown as EnrichedObjectMetadataItem;

const fieldMetadataItemMap = new Map(
  objectMetadataItem.fields.map((field) => [field.id, field]),
);

const createFilter = (overrides: Partial<RecordFilter> = {}): RecordFilter => ({
  id: 'filter',
  fieldMetadataId: 'numeric',
  type: 'NUMBER',
  operand: ViewFilterOperand.IS,
  value: exactValue,
  displayValue: exactValue,
  label: 'Amount',
  ...overrides,
});

const buildStatic = (currentRecordFilters: RecordFilter[]) =>
  buildRecordInputFromRLSStaticFilters({
    currentRecordFilters,
    objectMetadataItem,
    fieldMetadataItemMap,
    timeZone: 'UTC',
  });

describe('RLS NUMERIC record defaults', () => {
  it.each([
    ViewFilterOperand.IS,
    ViewFilterOperand.GREATER_THAN_OR_EQUAL,
    ViewFilterOperand.LESS_THAN_OR_EQUAL,
  ])('preserves the exact decimal for %s', (operand) => {
    expect(buildStatic([createFilter({ operand })])).toEqual({
      amount: exactValue,
    });
  });

  it.each(['-0.000000000000000000100', '0', '+1.2300e-30', '1e400'])(
    'keeps the decimal text %s',
    (value) => {
      expect(buildStatic([createFilter({ value })])).toEqual({ amount: value });
    },
  );

  it.each(['', 'NaN', 'Infinity', '1,000', '12xyz'])(
    'does not prefill invalid numeric text %s',
    (value) => {
      expect(buildStatic([createFilter({ value })])).toEqual({});
    },
  );

  it.each([
    ViewFilterOperand.IS_NOT,
    ViewFilterOperand.IS_EMPTY,
    ViewFilterOperand.CONTAINS,
  ])('does not invent a value for %s', (operand) => {
    expect(buildStatic([createFilter({ operand })])).toEqual({});
  });

  it('uses an exact non-null default for IS_NOT_EMPTY', () => {
    expect(
      buildStatic([
        createFilter({ operand: ViewFilterOperand.IS_NOT_EMPTY, value: '' }),
      ]),
    ).toEqual({ amount: '0' });
  });

  it('does not prefill a related record or an unknown field', () => {
    expect(
      buildStatic([
        createFilter({ relationTargetFieldMetadataId: 'related-field' }),
        createFilter({ fieldMetadataId: 'missing' }),
      ]),
    ).toEqual({});
  });

  it('keeps the last numeric default and native NUMBER/TEXT results', () => {
    const nativeFilters = [
      createFilter({
        fieldMetadataId: 'number',
        operand: ViewFilterOperand.GREATER_THAN_OR_EQUAL,
        value: '12',
      }),
      createFilter({
        fieldMetadataId: 'text',
        type: 'TEXT',
        operand: ViewFilterOperand.CONTAINS,
        value: 'Acme',
      }),
    ];
    const nativeResult = buildRecordInputFromFilter({
      currentRecordFilters: nativeFilters,
      objectMetadataItem,
      timeZone: 'UTC',
    });

    expect(nativeResult).toEqual({ quantity: 13, name: 'Acme' });
    expect(
      buildStatic([
        createFilter(),
        ...nativeFilters,
        createFilter({ value: '-0.0100' }),
        createFilter({ operand: ViewFilterOperand.IS_NOT }),
      ]),
    ).toEqual({ ...nativeResult, amount: '-0.0100' });
  });

  it('uses the independent converter and keeps dynamic defaults', () => {
    const predicate = (
      overrides: Partial<RowLevelPermissionPredicate> = {},
    ): RowLevelPermissionPredicate => ({
      id: 'predicate',
      roleId: 'role',
      objectMetadataId: 'object',
      fieldMetadataId: 'numeric',
      operand: RowLevelPermissionPredicateOperand.IS,
      value: exactValue,
      ...overrides,
    });
    const staticPredicate = predicate();
    const dynamicPredicate = predicate({
      id: 'dynamic-predicate',
      fieldMetadataId: 'dynamic',
      workspaceMemberFieldMetadataId: 'member-amount',
      value: null,
    });

    jest.mocked(getObjectPermissionsForObject).mockReturnValue({
      rowLevelPermissionPredicates: [
        staticPredicate,
        dynamicPredicate,
        predicate({
          id: 'other',
          objectMetadataId: 'other-object',
          value: '1',
        }),
      ],
      rowLevelPermissionPredicateGroups: [],
    } as unknown as ReturnType<typeof getObjectPermissionsForObject>);

    const { result } = renderHook(() =>
      useBuildRecordInputFromRLSPredicates({ objectMetadataItem }),
    );

    expect(result.current.buildRecordInputFromRLSPredicates()).toEqual({
      amount: exactValue,
      dynamicAmount: '-9007199254740993.00000000000000000100',
    });
    expect(convertPredicateToRecordFilter).toHaveBeenCalledTimes(2);
    expect(convertPredicateToRecordFilter).toHaveBeenCalledWith(
      staticPredicate,
      fieldMetadataItemMap.get('numeric'),
    );
    expect(convertPredicateToRecordFilter).toHaveBeenCalledWith(
      dynamicPredicate,
      fieldMetadataItemMap.get('dynamic'),
    );

    const { result: withoutDefault } = renderHook(() =>
      useBuildRecordInputFromRLSPredicates(),
    );

    expect(
      withoutDefault.current.buildRecordInputFromRLSPredicates({
        objectMetadataItem,
      }),
    ).toEqual(result.current.buildRecordInputFromRLSPredicates());
  });
});

type RecordInputOptions = Parameters<
  typeof buildRecordInputFromRLSPredicates
>[0];
type Predicate =
  RecordInputOptions['permissions']['rowLevelPermissionPredicates'][number] & {
    rowLevelPermissionPredicateGroupId?: string | null;
  };

const createPredicate = (overrides: Partial<Predicate> = {}): Predicate => ({
  id: 'predicate',
  roleId: 'role',
  objectMetadataId: 'object',
  fieldMetadataId: 'numeric',
  operand: RowLevelPermissionPredicateOperand.IS,
  value: exactValue,
  subFieldName: null,
  workspaceMemberFieldMetadataId: null,
  workspaceMemberSubFieldName: null,
  rowLevelPermissionPredicateGroupId: null,
  ...overrides,
});

const createGroup = (
  id: string,
  overrides: Partial<RowLevelPermissionPredicateGroup> = {},
): RowLevelPermissionPredicateGroup => ({
  id,
  roleId: 'role',
  objectMetadataId: 'object',
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
  parentRowLevelPermissionPredicateGroupId: null,
  positionInRowLevelPermissionPredicateGroup: null,
  ...overrides,
});

const buildDefaults = (
  predicates: Predicate[],
  groups: RowLevelPermissionPredicateGroup[] = [],
  overrides: Partial<RecordInputOptions> = {},
) =>
  buildRecordInputFromRLSPredicates({
    objectMetadataItem,
    permissions: {
      rowLevelPermissionPredicates: predicates,
      rowLevelPermissionPredicateGroups: groups,
    },
    timeZone: 'UTC',
    ...overrides,
  });

describe('RLS defaults for record creation', () => {
  it.each([
    RowLevelPermissionPredicateOperand.IS,
    RowLevelPermissionPredicateOperand.GREATER_THAN_OR_EQUAL,
    RowLevelPermissionPredicateOperand.LESS_THAN_OR_EQUAL,
  ])('copies an exact dynamic numeric boundary for %s', (operand) => {
    expect(
      buildDefaults(
        [
          createPredicate({
            operand,
            value: null,
            workspaceMemberFieldMetadataId: 'member-amount',
          }),
        ],
        [],
        {
          workspaceMemberFields: [
            {
              ...objectMetadataItem.fields[0],
              id: 'member-amount',
              name: 'memberAmount',
            },
          ],
          currentWorkspaceMemberRecord: { memberAmount: exactValue },
        },
      ),
    ).toEqual({ amount: exactValue });
  });

  it.each([
    [
      FieldMetadataType.NUMERIC,
      RowLevelPermissionPredicateOperand.IS_NOT,
      exactValue,
    ],
    [
      FieldMetadataType.TEXT,
      RowLevelPermissionPredicateOperand.DOES_NOT_CONTAIN,
      'Member',
    ],
    [
      FieldMetadataType.DATE,
      RowLevelPermissionPredicateOperand.IS_BEFORE,
      '2026-12-28',
    ],
    [
      FieldMetadataType.DATE_TIME,
      RowLevelPermissionPredicateOperand.IS_BEFORE,
      '2026-12-28T13:00:00Z',
    ],
    [
      FieldMetadataType.NUMERIC,
      RowLevelPermissionPredicateOperand.IS_EMPTY,
      exactValue,
    ],
    [
      FieldMetadataType.NUMERIC,
      RowLevelPermissionPredicateOperand.IS_NOT_EMPTY,
      exactValue,
    ],
    [
      FieldMetadataType.NUMERIC,
      RowLevelPermissionPredicateOperand.IS_NOT_NULL,
      exactValue,
    ],
    [
      FieldMetadataType.DATE,
      RowLevelPermissionPredicateOperand.IS_IN_PAST,
      '2026-12-28',
    ],
    [
      FieldMetadataType.DATE,
      RowLevelPermissionPredicateOperand.IS_IN_FUTURE,
      '2026-12-28',
    ],
    [
      FieldMetadataType.DATE,
      RowLevelPermissionPredicateOperand.IS_TODAY,
      '2026-12-28',
    ],
    [
      FieldMetadataType.DATE,
      RowLevelPermissionPredicateOperand.IS_RELATIVE,
      '2026-12-28',
    ],
  ] as const)(
    'does not copy an incompatible dynamic value for %s / %s',
    (type, operand, value) => {
      const field = { ...objectMetadataItem.fields[0], type };
      const object = { ...objectMetadataItem, fields: [field] };
      const predicate = createPredicate({
        operand,
        value: null,
        workspaceMemberFieldMetadataId: 'member-field',
      });
      const member = {
        objectMetadataItem: object,
        workspaceMemberFields: [
          { ...field, id: 'member-field', name: 'memberValue' },
        ],
        currentWorkspaceMemberRecord: { memberValue: value },
      };

      expect(buildDefaults([predicate], [], member)).toEqual({});
      // No lookup or false missing-member error for a skipped default.
      expect(
        buildDefaults([predicate], [], { objectMetadataItem: object }),
      ).toEqual({});
    },
  );

  it.each([
    [
      FieldMetadataType.TEXT,
      RowLevelPermissionPredicateOperand.CONTAINS,
      'Member',
    ],
    [
      FieldMetadataType.DATE,
      RowLevelPermissionPredicateOperand.IS_AFTER,
      '2026-12-28',
    ],
    [
      FieldMetadataType.DATE_TIME,
      RowLevelPermissionPredicateOperand.IS_AFTER,
      '2026-12-28T13:00:00Z',
    ],
  ] as const)(
    'preserves positive dynamic defaults for %s / %s',
    (type, operand, value) => {
      const field = { ...objectMetadataItem.fields[0], type };
      const memberField = { ...field, id: 'member-field', name: 'memberValue' };

      expect(
        buildDefaults(
          [
            createPredicate({
              operand,
              value: null,
              workspaceMemberFieldMetadataId: memberField.id,
            }),
          ],
          [],
          {
            objectMetadataItem: { ...objectMetadataItem, fields: [field] },
            workspaceMemberFields: [memberField],
            currentWorkspaceMemberRecord: { memberValue: value },
          },
        ),
      ).toEqual({ amount: value });
    },
  );

  it('passes grouped defaults and caller overrides to the native creation form', async () => {
    jest.mocked(getObjectPermissionsForObject).mockReturnValue({
      objectMetadataId: objectMetadataItem.id,
      canReadObjectRecords: true,
      canUpdateObjectRecords: true,
      canSoftDeleteObjectRecords: true,
      canDestroyObjectRecords: true,
      restrictedFields: {},
      rowLevelPermissionPredicates: [
        createPredicate(),
        createPredicate({
          id: 'either-number',
          fieldMetadataId: 'number',
          value: '5',
          rowLevelPermissionPredicateGroupId: 'either',
        }),
        createPredicate({
          id: 'either-text',
          fieldMetadataId: 'text',
          value: 'alternative',
          rowLevelPermissionPredicateGroupId: 'either',
        }),
      ],
      rowLevelPermissionPredicateGroups: [
        createGroup('either', {
          logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.OR,
        }),
      ],
    });
    const requestRecordCreation = jest.fn().mockResolvedValue(undefined);
    jest
      .mocked(useRecordCreationForm)
      .mockReturnValue({ requestRecordCreation });
    const { result } = renderHook(() =>
      useCreateNewRecord({ objectMetadataItem }),
    );

    await result.current.createNewRecord({ name: 'User input' });

    expect(requestRecordCreation).toHaveBeenCalledWith({
      initialDraftRecord: { amount: exactValue, name: 'User input' },
      createRecord: expect.any(Function),
    });
  });

  it('keeps required AND siblings and never prefills competing OR branches', () => {
    expect(
      buildDefaults(
        [
          createPredicate({ rowLevelPermissionPredicateGroupId: 'root' }),
          createPredicate({
            id: 'direct',
            fieldMetadataId: 'text',
            value: 'alternative',
            rowLevelPermissionPredicateGroupId: 'either',
          }),
          createPredicate({
            id: 'nested',
            fieldMetadataId: 'dynamic',
            value: null,
            workspaceMemberFieldMetadataId: 'not-loaded',
            rowLevelPermissionPredicateGroupId: 'nested',
          }),
          createPredicate({
            id: 'required',
            fieldMetadataId: 'number',
            value: '5',
            rowLevelPermissionPredicateGroupId: 'unary',
          }),
        ],
        [
          createGroup('nested', {
            parentRowLevelPermissionPredicateGroupId: 'either',
          }),
          createGroup('either', {
            logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.OR,
            parentRowLevelPermissionPredicateGroupId: 'root',
          }),
          createGroup('root'),
          createGroup('unary', {
            logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.OR,
          }),
          createGroup('empty', {
            parentRowLevelPermissionPredicateGroupId: 'unary',
          }),
        ],
      ),
    ).toEqual({ amount: exactValue, quantity: 5 });
  });

  it('ignores malformed links and omitted group IDs without losing explicit ungrouped defaults', () => {
    expect(
      buildDefaults(
        [
          createPredicate(),
          createPredicate({
            id: 'cycle',
            fieldMetadataId: 'text',
            value: 'cycle',
            rowLevelPermissionPredicateGroupId: 'cycle',
          }),
          createPredicate({
            id: 'foreign',
            roleId: 'another-role',
            fieldMetadataId: 'text',
            value: 'foreign',
            rowLevelPermissionPredicateGroupId: 'root',
          }),
          createPredicate({
            id: 'other-object',
            fieldMetadataId: 'text',
            value: 'other',
            rowLevelPermissionPredicateGroupId: 'foreign-object',
          }),
          createPredicate({
            id: 'omitted',
            fieldMetadataId: 'text',
            value: 'omitted',
            rowLevelPermissionPredicateGroupId: undefined,
          }),
        ],
        [
          createGroup('cycle', {
            parentRowLevelPermissionPredicateGroupId: 'cycle',
          }),
          createGroup('root'),
          createGroup('foreign-object', { objectMetadataId: 'another-object' }),
        ],
      ),
    ).toEqual({ amount: exactValue });
  });

  it('merges dynamic and static composite leaves and reads relation foreign keys without inventing defaults', () => {
    const fullNameField = {
      ...objectMetadataItem.fields[0],
      id: 'full-name',
      name: 'fullName',
      type: FieldMetadataType.FULL_NAME,
    };
    const relationField = {
      ...objectMetadataItem.fields[0],
      id: 'company',
      name: 'company',
      type: FieldMetadataType.RELATION,
      settings: { relationType: RelationType.MANY_TO_ONE },
    };
    const memberRelationField = {
      ...relationField,
      id: 'member-company',
      name: 'memberCompany',
    };
    const options = {
      objectMetadataItem: {
        ...objectMetadataItem,
        fields: [fullNameField, relationField],
      },
      workspaceMemberFields: [fullNameField, memberRelationField],
      currentWorkspaceMemberRecord: {
        fullName: { firstName: 'Member', lastName: 'Surname' },
        memberCompanyId: 'company-id',
        memberCompany: { id: 'not-the-foreign-key' },
      },
    };
    const predicates = [
      createPredicate({
        id: 'first',
        operand: RowLevelPermissionPredicateOperand.CONTAINS,
        fieldMetadataId: 'full-name',
        subFieldName: 'firstName',
        value: null,
        workspaceMemberFieldMetadataId: 'full-name',
        workspaceMemberSubFieldName: 'firstName',
      }),
      createPredicate({
        id: 'last',
        operand: RowLevelPermissionPredicateOperand.CONTAINS,
        fieldMetadataId: 'full-name',
        subFieldName: 'lastName',
        value: null,
        workspaceMemberFieldMetadataId: 'full-name',
        workspaceMemberSubFieldName: 'lastName',
      }),
      createPredicate({
        id: 'static-first',
        operand: RowLevelPermissionPredicateOperand.CONTAINS,
        fieldMetadataId: 'full-name',
        subFieldName: 'firstName',
        value: 'Static',
      }),
      createPredicate({
        id: 'relation',
        fieldMetadataId: 'company',
        value: null,
        workspaceMemberFieldMetadataId: 'member-company',
      }),
    ];

    expect(buildDefaults(predicates, [], options)).toEqual({
      fullName: { firstName: 'Static', lastName: 'Surname' },
      companyId: 'company-id',
    });
    expect(
      buildDefaults(predicates, [], {
        ...options,
        currentWorkspaceMemberRecord: {
          ...options.currentWorkspaceMemberRecord,
          memberCompanyId: null,
        },
      }),
    ).toEqual({ fullName: { firstName: 'Static', lastName: 'Surname' } });
    expect(
      buildDefaults(
        predicates.map((predicate) =>
          predicate.id === 'relation'
            ? {
                ...predicate,
                operand: RowLevelPermissionPredicateOperand.IS_NOT,
              }
            : predicate,
        ),
        [],
        options,
      ),
    ).toEqual({ fullName: { firstName: 'Static', lastName: 'Surname' } });
    expect(() =>
      buildDefaults(predicates, [], {
        ...options,
        currentWorkspaceMemberRecord: {
          fullName: options.currentWorkspaceMemberRecord.fullName,
        },
      }),
    ).toThrow(
      'Current workspace member field value not found for field: memberCompany',
    );
  });
});
