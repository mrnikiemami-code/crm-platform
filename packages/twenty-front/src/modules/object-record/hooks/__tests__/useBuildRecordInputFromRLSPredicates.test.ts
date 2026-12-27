import { renderHook } from '@testing-library/react';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getObjectPermissionsForObject } from '@/object-metadata/utils/getObjectPermissionsForObject';
import { useBuildRecordInputFromRLSPredicates } from '@/object-record/hooks/useBuildRecordInputFromRLSPredicates';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { buildRecordInputFromFilter } from '@/object-record/record-table/utils/buildRecordInputFromFilter';
import { buildRecordInputFromRLSStaticFilters } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/buildRecordInputFromRLSStaticFilters';
import { convertPredicateToRecordFilter } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion';
import { ViewFilterOperand } from 'twenty-shared/types';
import {
  type RowLevelPermissionPredicate,
  RowLevelPermissionPredicateOperand,
} from '~/generated-metadata/graphql';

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
  });
});
