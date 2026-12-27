import {
  FieldMetadataType,
  type FilterableAndTSVectorFieldType,
  type ViewFilterOperand,
} from '@/types';
import { isRecordFilterOperandExpectingValue } from '@/utils/filter/isRecordFilterOperandExpectingValue';
import { isRecordFilterValueValid } from '@/utils/filter/isRecordFilterValueValid';
import { convertViewFilterValueToString } from '@/utils/filter/utils/convertViewFilterValueToString';
import {
  isExactNumericComparisonOperand,
  normalizeExactNumericFilterValue,
} from '@/utils/filter/utils/exactNumericFilter';
import { getFilterTypeFromFieldType } from '@/utils/filter/utils/getFilterTypeFromFieldType';
import { FILTER_VALUE_FORMAT_HINTS } from '@/utils/filter/utils/validation-schemas/filterValueSchemasMap';
import { getFilterValueSchema } from '@/utils/filter/utils/validation-schemas/getFilterValueSchema';
import { isDefined } from '@/utils/validation/isDefined';

export type FilterValueValidationIssue = {
  stringifiedValue: string;
  operand: ViewFilterOperand;
  filterType: FilterableAndTSVectorFieldType;
  hint: string;
};

export const getFilterValueValidationIssue = ({
  fieldType,
  operand,
  subFieldName,
  value,
}: {
  fieldType: FieldMetadataType;
  operand: ViewFilterOperand;
  subFieldName?: string | null;
  value: unknown;
}): FilterValueValidationIssue | undefined => {
  const stringifiedValue = convertViewFilterValueToString(value);

  if (!isRecordFilterValueValid({ operand, value: stringifiedValue })) {
    return undefined;
  }

  const filterType = getFilterTypeFromFieldType(fieldType);

  // The NUMBER schema coerces into a floating-point number. Keep NUMERIC
  // validation consistent with its exact filter construction.
  if (
    fieldType === FieldMetadataType.NUMERIC &&
    isRecordFilterOperandExpectingValue(operand)
  ) {
    const hasNumericOperand = isExactNumericComparisonOperand(operand);

    if (
      hasNumericOperand &&
      normalizeExactNumericFilterValue(stringifiedValue) !== null
    ) {
      return undefined;
    }

    return {
      stringifiedValue,
      operand,
      filterType,
      hint: hasNumericOperand
        ? 'Expected a valid decimal'
        : 'Unsupported NUMERIC comparison operand',
    };
  }

  const valueSchema = getFilterValueSchema({
    filterType,
    operand,
    subFieldName,
  });

  if (!isDefined(valueSchema)) {
    return undefined;
  }

  const parseResult = valueSchema.safeParse(stringifiedValue);

  if (parseResult.success) {
    return undefined;
  }

  return {
    stringifiedValue,
    operand,
    filterType,
    hint:
      FILTER_VALUE_FORMAT_HINTS[operand] ??
      parseResult.error.issues[0]?.message ??
      '',
  };
};
