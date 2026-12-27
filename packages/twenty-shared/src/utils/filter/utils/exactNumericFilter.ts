import { ViewFilterOperand, type RecordGqlOperationFilter } from '@/types';
import { CustomError } from '@/utils/errors';

// Keep PostgreSQL NUMERIC's digits intact. Only the optional exponent is
// inspected as an integer; the decimal itself never passes through Number.
export const normalizeExactNumericFilterValue = (
  value: string,
): string | null => {
  const normalized = value.trim();
  const match = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?$/.exec(
    normalized,
  );

  if (!match || !Number.isSafeInteger(Number(match[1] ?? 0))) {
    return null;
  }

  return normalized;
};

export const isExactNumericComparisonOperand = (operand: ViewFilterOperand) =>
  operand === ViewFilterOperand.IS ||
  operand === ViewFilterOperand.IS_NOT ||
  operand === ViewFilterOperand.GREATER_THAN_OR_EQUAL ||
  operand === ViewFilterOperand.LESS_THAN_OR_EQUAL;

export const buildExactNumericFilter = ({
  fieldName,
  operand,
  value,
}: {
  fieldName: string;
  operand: ViewFilterOperand;
  value: string;
}): RecordGqlOperationFilter => {
  const decimal = normalizeExactNumericFilterValue(value);

  if (decimal === null) {
    throw new CustomError(
      'Expected a valid decimal for NUMERIC filter',
      'INVALID_NUMERIC_FILTER_VALUE',
    );
  }

  switch (operand) {
    case ViewFilterOperand.IS:
      return { [fieldName]: { eq: decimal } };
    case ViewFilterOperand.IS_NOT:
      return { not: { [fieldName]: { eq: decimal } } };
    case ViewFilterOperand.GREATER_THAN_OR_EQUAL:
      return { [fieldName]: { gte: decimal } };
    case ViewFilterOperand.LESS_THAN_OR_EQUAL:
      return { [fieldName]: { lte: decimal } };
    default:
      throw new CustomError(
        `Unknown operand ${operand} for NUMERIC filter`,
        'UNKNOWN_OPERAND_FOR_FILTER',
      );
  }
};
