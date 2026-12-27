import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { buildRecordInputFromFilter } from '@/object-record/record-table/utils/buildRecordInputFromFilter';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { FieldMetadataType, ViewFilterOperand } from 'twenty-shared/types';
import {
  isDefined,
  normalizeExactNumericFilterValue,
} from 'twenty-shared/utils';

const getExactNumericDefault = (filter: RecordFilter): string | undefined => {
  switch (filter.operand) {
    case ViewFilterOperand.IS:
    case ViewFilterOperand.GREATER_THAN_OR_EQUAL:
    case ViewFilterOperand.LESS_THAN_OR_EQUAL:
      // Both bounds are inclusive: the boundary itself satisfies the rule,
      // without floating-point rounding or an artificial +/- 1 adjustment.
      return normalizeExactNumericFilterValue(filter.value) ?? undefined;
    case ViewFilterOperand.IS_NOT_EMPTY:
      return '0';
    default:
      // A negative, empty or unsupported predicate does not supply a value.
      return undefined;
  }
};

// Record defaults are suggestions; the server remains responsible for RLS.
// Only NUMERIC is special here. NUMBER and all other field types keep the
// native builder and its existing behavior.
export const buildRecordInputFromRLSStaticFilters = ({
  fieldMetadataItemMap,
  ...args
}: Parameters<typeof buildRecordInputFromFilter>[0] & {
  fieldMetadataItemMap: ReadonlyMap<string, FieldMetadataItem>;
}): Partial<ObjectRecord> => {
  const nativeFilters: RecordFilter[] = [];
  const numericDefaults: Partial<ObjectRecord> = {};

  for (const filter of args.currentRecordFilters) {
    const field = fieldMetadataItemMap.get(filter.fieldMetadataId);

    if (field?.type !== FieldMetadataType.NUMERIC) {
      nativeFilters.push(filter);
      continue;
    }

    // Match the native builder: relation traversal cannot prefill a column.
    if (isDefined(filter.relationTargetFieldMetadataId)) {
      continue;
    }

    const value = getExactNumericDefault(filter);

    if (isDefined(value)) {
      numericDefaults[field.name] = value;
    }
  }

  return {
    ...buildRecordInputFromFilter({
      ...args,
      currentRecordFilters: nativeFilters,
    }),
    ...numericDefaults,
  };
};
