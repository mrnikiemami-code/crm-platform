import { FieldMetadataType, ViewFilterOperand } from '@/types';
import { turnRecordFilterIntoRecordGqlOperationFilter } from '@/utils/filter/turnRecordFilterIntoGqlOperationFilter';
import { normalizeExactNumericFilterValue } from '@/utils/filter/utils/exactNumericFilter';
import { getFilterOperandsForFilterableFieldType } from '@/utils/filter/utils/getFilterOperandsForFilterableFieldType';
import { getFilterTypeFromFieldType } from '@/utils/filter/utils/getFilterTypeFromFieldType';
import { getFilterValueValidationIssue } from '@/utils/filter/utils/validation-schemas/getFilterValueValidationIssue';

const decimal = '9007199254740993.123456789012345678';
const fieldMetadataItemById = new Map([
  [
    'numeric',
    {
      id: 'numeric',
      name: 'amount',
      label: 'Amount',
      type: FieldMetadataType.NUMERIC,
    },
  ],
  [
    'number',
    {
      id: 'number',
      name: 'normalNumber',
      label: 'Number',
      type: FieldMetadataType.NUMBER,
    },
  ],
]);

const filter = (
  operand: ViewFilterOperand,
  value: string,
  fieldMetadataId = 'numeric',
) =>
  turnRecordFilterIntoRecordGqlOperationFilter({
    fieldMetadataItemById,
    filterValueDependencies: {},
    recordFilter: { fieldMetadataId, operand, type: 'NUMBER', value },
  });

describe('exact NUMERIC filtering', () => {
  it('uses numeric operators rather than text operators', () => {
    const type = getFilterTypeFromFieldType(FieldMetadataType.NUMERIC);
    expect(type).toBe('NUMBER');
    expect(
      getFilterOperandsForFilterableFieldType({ filterType: type }),
    ).toEqual([
      ViewFilterOperand.IS,
      ViewFilterOperand.IS_NOT,
      ViewFilterOperand.GREATER_THAN_OR_EQUAL,
      ViewFilterOperand.LESS_THAN_OR_EQUAL,
      ViewFilterOperand.IS_EMPTY,
      ViewFilterOperand.IS_NOT_EMPTY,
    ]);
  });

  it('preserves exact digits and never coerces a NUMERIC comparison into a FloatFilter', () => {
    expect(filter(ViewFilterOperand.IS, decimal)).toEqual({
      amount: { eq: decimal },
    });
    expect(filter(ViewFilterOperand.IS_NOT, decimal)).toEqual({
      not: { amount: { eq: decimal } },
    });
    expect(filter(ViewFilterOperand.GREATER_THAN_OR_EQUAL, decimal)).toEqual({
      amount: { gte: decimal },
    });
    expect(filter(ViewFilterOperand.LESS_THAN_OR_EQUAL, decimal)).toEqual({
      amount: { lte: decimal },
    });
    expect(filter(ViewFilterOperand.IS, '9007199254740992')).not.toEqual(
      filter(ViewFilterOperand.IS, '9007199254740993'),
    );
    expect(filter(ViewFilterOperand.IS, '42', 'number')).toEqual({
      normalNumber: { eq: 42 },
    });
  });

  it('supports null tests without generating ILIKE for NUMERIC', () => {
    expect(filter(ViewFilterOperand.IS_EMPTY, '')).toEqual({
      amount: { is: 'NULL' },
    });
    expect(filter(ViewFilterOperand.IS_NOT_EMPTY, '')).toEqual({
      not: { amount: { is: 'NULL' } },
    });
  });

  it.each(['0', '-0.000000000000001', '+2.5e-200', '1e500', decimal])(
    'preserves valid decimal %s in the input and validation path',
    (value) => {
      expect(normalizeExactNumericFilterValue(value)).toBe(value);
      expect(
        getFilterValueValidationIssue({
          fieldType: FieldMetadataType.NUMERIC,
          operand: ViewFilterOperand.IS,
          value,
        }),
      ).toBeUndefined();
      expect(filter(ViewFilterOperand.IS, value)).toEqual({
        amount: { eq: value },
      });
    },
  );

  it.each(['NaN', 'Infinity', '1x', '1e', '.', '1e999999999999999999'])(
    'rejects invalid or unsafe decimal syntax %s',
    (value) => {
      expect(normalizeExactNumericFilterValue(value)).toBeNull();
      expect(
        getFilterValueValidationIssue({
          fieldType: FieldMetadataType.NUMERIC,
          operand: ViewFilterOperand.IS,
          value,
        }),
      ).toBeDefined();
      expect(() => filter(ViewFilterOperand.IS, value)).toThrow();
    },
  );

  it('rejects legacy text operations rather than silently changing their meaning', () => {
    expect(() => filter(ViewFilterOperand.CONTAINS, '42')).toThrow();
    expect(
      getFilterValueValidationIssue({
        fieldType: FieldMetadataType.NUMERIC,
        operand: ViewFilterOperand.CONTAINS,
        value: '42',
      }),
    ).toBeDefined();
  });
});
