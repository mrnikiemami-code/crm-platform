import { isDeepStrictEqual, types } from 'node:util';

import { computeCompositeColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-column-name.util';

import {
  compositeTypeDefinitions,
  FieldMetadataType,
  type RecordGqlOperationFilter,
} from 'twenty-shared/types';
import { isDefined, isPlainObject, isValidUuid } from 'twenty-shared/utils';

import { findPostgresDefaultNullEquivalentValue } from 'src/engine/api/common/common-args-processors/data-arg-processor/utils/find-postgres-default-null-equivalent-value.util';
import { resolveFilterKeyFieldMetadata } from 'src/engine/api/graphql/graphql-query-runner/graphql-query-parsers/utils/resolve-filter-key-field-metadata.util';
import { assertArrayOperatorValueIsNonEmptyArray } from 'src/engine/api/graphql/graphql-query-runner/utils/assert-array-operator-value-is-non-empty-array.util';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { buildFieldMapsFromFlatObjectMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/build-field-maps-from-flat-object-metadata.util';
import { isMorphOrRelationFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-morph-or-relation-flat-field-metadata.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';

type SqlTruth = boolean | null;

const combineTruth = (values: SqlTruth[], operator: 'and' | 'or'): SqlTruth => {
  const decisive = operator === 'or';

  return values.includes(decisive)
    ? decisive
    : values.includes(null)
      ? null
      : !decisive;
};

const matchesLikePattern = (
  candidate: string,
  pattern: string,
  insensitive: boolean,
): boolean => {
  const value = insensitive ? candidate.toLowerCase() : candidate;
  const expression = insensitive ? pattern.toLowerCase() : pattern;

  // Common literal, prefix, suffix and substring filters need no DP table.
  if (!expression.includes('\\') && !expression.includes('_')) {
    if (!expression.includes('%')) {
      return value === expression;
    }

    const leading = expression.startsWith('%');
    const trailing = expression.endsWith('%');
    const literal = expression.slice(
      leading ? 1 : 0,
      trailing ? -1 : undefined,
    );

    if (!literal.includes('%')) {
      if (leading && trailing) return value.includes(literal);

      return leading ? value.endsWith(literal) : value.startsWith(literal);
    }
  }

  // One slot per Unicode code point, reused for every token.
  const characters = Array.from(value);
  const tokens = Array.from(expression);
  const matches = new Uint8Array(characters.length + 1);

  matches[0] = 1;

  for (let index = 0; index < tokens.length; index++) {
    const escaped = tokens[index] === '\\';
    const token = escaped ? tokens[++index] : tokens[index];

    if (token === undefined) {
      throw new Error(
        'Invalid trailing escape in row level permission pattern',
      );
    }

    if (!escaped && token === '%') {
      for (let position = 1; position < matches.length; position++) {
        matches[position] |= matches[position - 1];
      }
    } else {
      // Read the previous row from right to left before overwriting it.
      const wildcard = !escaped && token === '_';

      for (let position = characters.length; position > 0; position--) {
        matches[position] =
          wildcard || token === characters[position - 1]
            ? matches[position - 1]
            : 0;
      }
      matches[0] = 0;
    }
  }

  return matches[characters.length] === 1;
};

// Compare PostgreSQL NUMERIC strings without passing their digits through
// floating point or expanding exponent notation into a padded string.
const decimalParts = (value: unknown) => {
  if (
    typeof value !== 'string' &&
    (typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Math.abs(value) > Number.MAX_SAFE_INTEGER)
  ) {
    throw new Error('Invalid or imprecise row permission decimal');
  }

  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(
    String(value).trim(),
  );

  if (!match || (!match[2] && !match[3])) {
    throw new Error('Invalid row permission decimal');
  }

  const exponent = Number(match[4] ?? 0);
  const fraction = match[3] ?? '';
  const significant = (match[2] + fraction).replace(/^0+/, '');
  const magnitude = significant.length - fraction.length + exponent;

  if (!Number.isSafeInteger(exponent) || !Number.isSafeInteger(magnitude)) {
    throw new Error('Invalid row permission decimal exponent');
  }

  let end = significant.length;

  while (end > 0 && significant[end - 1] === '0') {
    end--;
  }

  return {
    sign: end === 0 ? 0 : match[1] === '-' ? -1 : 1,
    magnitude,
    digits: significant.slice(0, end),
  };
};

const compareDecimals = (
  left: ReturnType<typeof decimalParts>,
  right: ReturnType<typeof decimalParts>,
): number => {
  if (left.sign !== right.sign) return left.sign - right.sign;
  if (left.sign === 0) return 0;
  if (left.magnitude !== right.magnitude) {
    return left.sign * (left.magnitude - right.magnitude);
  }
  if (left.digits === right.digits) return 0;

  return left.sign * (left.digits < right.digits ? -1 : 1);
};

const matchesOrder = (operator: string, order: number): boolean => {
  switch (operator) {
    case 'eq':
    case 'eqStrict':
      return order === 0;
    case 'neq':
      return order !== 0;
    case 'lt':
      return order < 0;
    case 'lte':
      return order <= 0;
    case 'gt':
      return order > 0;
    case 'gte':
      return order >= 0;
    default:
      throw new Error('Unsupported row permission ordering operator');
  }
};

const timestampMicros = (value: unknown): bigint => {
  const millis = types.isDate(value)
    ? value.getTime()
    : typeof value === 'string'
      ? Date.parse(value)
      : NaN;

  if (!Number.isFinite(millis)) {
    throw new Error('Invalid date in row level permission comparison');
  }

  const fraction =
    typeof value === 'string' ? /\.(\d+)/.exec(value)?.[1] : undefined;

  if (fraction && /[1-9]/.test(fraction.slice(6))) {
    throw new Error('Unsupported sub-microsecond row permission timestamp');
  }

  const remainder = (fraction ?? '').slice(3, 6).padEnd(3, '0');

  return BigInt(millis) * BigInt(1000) + BigInt(remainder);
};

const normalizeComparable = (
  value: unknown,
  type: FieldMetadataType,
): unknown => {
  switch (type) {
    case FieldMetadataType.RELATION:
    case FieldMetadataType.MORPH_RELATION:
    case FieldMetadataType.UUID:
      return typeof value === 'string' && isValidUuid(value)
        ? value.toLowerCase()
        : value;
    case FieldMetadataType.DATE_TIME:
      return timestampMicros(value);
    case FieldMetadataType.DATE: {
      const timestamp = types.isDate(value)
        ? value.getTime()
        : typeof value === 'string'
          ? Date.parse(value)
          : NaN;

      if (!Number.isFinite(timestamp)) {
        throw new Error('Invalid date in row level permission comparison');
      }

      return timestamp;
    }
    case FieldMetadataType.NUMBER: {
      const number =
        typeof value === 'string' && value.trim() !== ''
          ? Number(value)
          : value;

      if (
        typeof number !== 'number' ||
        !Number.isFinite(number) ||
        Math.abs(number) > Number.MAX_SAFE_INTEGER
      ) {
        throw new Error(
          'Invalid or out-of-range number in row level permission comparison',
        );
      }

      return number;
    }
    default:
      return value;
  }
};

const evaluateOperator = ({
  operator,
  expected,
  actual,
  fieldType,
  valueType,
  subField,
}: {
  operator: string;
  expected: unknown;
  actual: unknown;
  fieldType: FieldMetadataType;
  valueType: FieldMetadataType;
  subField?: string;
}): SqlTruth => {
  const nullEquivalent = findPostgresDefaultNullEquivalentValue(
    expected,
    fieldType,
    subField,
  );
  const key = subField ?? fieldType;

  assertArrayOperatorValueIsNonEmptyArray({ operator, value: expected, key });

  if (operator === 'is' || operator === 'isStrictly') {
    if (expected !== 'NULL' && expected !== 'NOT_NULL') {
      throw new Error(`Invalid row level permission null test for "${key}"`);
    }

    return expected === 'NULL'
      ? !isDefined(actual) ||
          (operator === 'is' &&
            isDefined(nullEquivalent) &&
            isDeepStrictEqual(actual, nullEquivalent))
      : isDefined(actual);
  }

  switch (operator) {
    case 'isEmptyArray':
    case 'eq':
    case 'eqStrict':
    case 'neq':
    case 'in':
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
    case 'like':
    case 'ilike':
    case 'startsWith':
    case 'endsWith':
    case 'contains':
    case 'notContains':
    case 'containsAny':
    case 'containsIlike':
      break;
    default:
      throw new Error(
        `Cannot evaluate row level permission operator "${operator}" in memory`,
      );
  }

  if (!isDefined(actual)) {
    if (operator === 'containsIlike') return false;
    if (isDefined(nullEquivalent)) {
      if (['eq', 'ilike', 'like', 'isEmptyArray'].includes(operator))
        return true;
      if (operator === 'neq') return false;
    }

    return null;
  }

  if (valueType === FieldMetadataType.NUMERIC) {
    const left = decimalParts(actual);
    const compare = (other: unknown) =>
      compareDecimals(left, decimalParts(other));

    if (operator === 'in') {
      if (
        !Array.isArray(expected) ||
        expected.some((item) => !isDefined(item))
      ) {
        throw new Error('Invalid row permission decimal list');
      }

      return expected.some((item) => compare(item) === 0);
    }

    if (!isDefined(expected)) return null;

    return matchesOrder(operator, compare(expected));
  }

  const left = normalizeComparable(actual, valueType);

  if (operator === 'isEmptyArray') {
    return Array.isArray(left) && left.length === 0;
  }

  if (
    operator === 'in' ||
    operator === 'contains' ||
    operator === 'notContains' ||
    operator === 'containsAny'
  ) {
    if (
      !Array.isArray(expected) ||
      expected.some((value) => !isDefined(value))
    ) {
      throw new Error(`Invalid row level permission array for "${key}"`);
    }

    if (operator === 'in') {
      return expected.some((value) =>
        isDeepStrictEqual(left, normalizeComparable(value, valueType)),
      );
    }

    if (!Array.isArray(left)) {
      throw new Error(
        `Expected an array in row level permission column "${key}"`,
      );
    }

    const includesValue = (value: unknown) =>
      left.some((element) => isDeepStrictEqual(element, value));

    return operator === 'contains'
      ? expected.every(includesValue)
      : operator === 'containsAny'
        ? expected.some(includesValue)
        : !expected.some(includesValue);
  }

  if (
    operator === 'containsIlike' &&
    Array.isArray(left) &&
    typeof expected === 'string'
  ) {
    return left.some(
      (element) =>
        typeof element === 'string' &&
        matchesLikePattern(element, expected, true),
    );
  }

  if (!isDefined(expected)) return null;

  const right = normalizeComparable(expected, valueType);

  if (typeof left === 'bigint' && typeof right === 'bigint') {
    // computeWhereConditionParts uses [value, value + 1 ms) for DATE_TIME.
    // A composite's subfield uses the parent's SQL operator instead.
    const upper =
      right + BigInt(fieldType === FieldMetadataType.DATE_TIME ? 1000 : 1);

    return matchesOrder(operator, left < right ? -1 : left >= upper ? 1 : 0);
  }

  switch (operator) {
    case 'eq':
    case 'eqStrict':
      return isDeepStrictEqual(left, right);
    case 'neq':
      return !isDeepStrictEqual(left, right);
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      if (typeof left === 'number' && typeof right === 'number') {
        return matchesOrder(operator, left - right);
      }
      break;
    case 'like':
    case 'ilike':
    case 'startsWith':
    case 'endsWith':
      if (typeof left === 'string' && typeof right === 'string') {
        if (operator === 'startsWith') return left.startsWith(right);
        if (operator === 'endsWith') return left.endsWith(right);

        return matchesLikePattern(left, right, operator === 'ilike');
      }
      break;
  }

  throw new Error(
    `Cannot evaluate row level permission comparison for "${key}"`,
  );
};

type MatchArgs = {
  record: Record<string, unknown>;
  filter: RecordGqlOperationFilter;
  flatObjectMetadata: FlatObjectMetadata;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
  shouldIgnoreSoftDeleteDefaultFilter?: boolean;
};

const prepareRecordMatcher = (
  {
    filter,
    flatObjectMetadata,
    flatFieldMetadataMaps,
    shouldIgnoreSoftDeleteDefaultFilter,
  }: Omit<MatchArgs, 'record'>,
  batch: boolean,
) => {
  const fieldMaps = buildFieldMapsFromFlatObjectMetadata(
    flatFieldMetadataMaps,
    flatObjectMetadata,
  );

  const resolveField = (filterKey: string) =>
    resolveFilterKeyFieldMetadata({
      filterKey,
      ...fieldMaps,
      flatFieldMetadataMaps,
    });
  // Only metadata is shared within one batch. Every value and decision
  // still comes from the current record. Single writes need no extra map.
  const fields = batch
    ? new Map<string, ReturnType<typeof resolveField>>()
    : undefined;

  const evaluateField = (
    record: MatchArgs['record'],
    key: string,
    conditions: unknown,
  ): SqlTruth => {
    let resolved = fields?.get(key);

    if (!resolved) {
      resolved = resolveField(key);
      fields?.set(key, resolved);
    }

    const { fieldMetadata, isReferencedByFieldName } = resolved;

    if (!isDefined(fieldMetadata)) {
      throw new Error(
        `Field metadata item "${key}" not found for "${flatObjectMetadata.nameSingular}"`,
      );
    }

    // A generated tsvector is not an authoritative final value before
    // PostgreSQL writes the row. Reject even under NOT or an OR sibling.
    if (
      fieldMetadata.type === FieldMetadataType.TS_VECTOR &&
      isPlainObject(conditions) &&
      Object.prototype.hasOwnProperty.call(conditions, 'search')
    ) {
      throw new TwentyOrmException(
        'Cannot evaluate row level permission operator "search" in memory',
        TwentyOrmExceptionCode.RLS_VALIDATION_FAILED,
      );
    }

    const value = record[key];
    const composite = compositeTypeDefinitions.get(fieldMetadata.type);
    const evaluateOperators = (
      operators: unknown,
      actual: unknown,
      valueType: FieldMetadataType,
      subField?: string,
    ): SqlTruth => {
      // An omitted value, including a relation with no id, is not SQL NULL.
      if (actual === undefined) {
        throw new Error(
          `Final row level permission value is missing for "${key}"`,
        );
      }

      if (!isPlainObject(operators) || Object.keys(operators).length === 0) {
        throw new Error(
          `Invalid row level permission operator filter for "${key}"`,
        );
      }

      return combineTruth(
        Object.entries(operators).map(([operator, expected]) =>
          evaluateOperator({
            operator,
            expected,
            actual,
            fieldType: fieldMetadata.type,
            valueType,
            subField,
          }),
        ),
        'and',
      );
    };

    if (!isDefined(composite)) {
      if (!Object.prototype.hasOwnProperty.call(record, key)) {
        throw new Error(
          `Final row level permission value is missing for "${key}"`,
        );
      }

      const actual =
        isReferencedByFieldName &&
        isMorphOrRelationFlatFieldMetadata(fieldMetadata) &&
        isPlainObject(value)
          ? value.id
          : value;

      return evaluateOperators(conditions, actual, fieldMetadata.type);
    }

    if (!isPlainObject(conditions) || Object.keys(conditions).length === 0) {
      throw new Error(
        `Invalid row level permission composite filter for "${key}"`,
      );
    }

    return combineTruth(
      Object.entries(conditions).map(([subField, operators]) => {
        const property = composite.properties.find(
          ({ name }) => name === subField,
        );

        if (!isDefined(property)) {
          throw new Error(
            `Unknown row level permission composite field "${subField}"`,
          );
        }

        const column = computeCompositeColumnName(fieldMetadata, property);
        const hasColumn = Object.prototype.hasOwnProperty.call(record, column);

        if (
          !hasColumn &&
          value !== null &&
          (!isPlainObject(value) ||
            !Object.prototype.hasOwnProperty.call(value, subField))
        ) {
          throw new Error(
            `Final row level permission value is missing for "${column}"`,
          );
        }

        return evaluateOperators(
          operators,
          hasColumn
            ? record[column]
            : isPlainObject(value)
              ? value[subField]
              : null,
          property.isArray ? FieldMetadataType.ARRAY : property.type,
          subField,
        );
      }),
      'and',
    );
  };

  const evaluateNode = (
    record: MatchArgs['record'],
    node: unknown,
  ): SqlTruth => {
    if (!isPlainObject(node)) {
      throw new Error('Expected a row level permission filter object');
    }

    return combineTruth(
      Object.entries(node).map(([key, value]) => {
        if (key === 'not') {
          const result = evaluateNode(record, value);

          return result === null ? null : !result;
        }

        if (key === 'and' || key === 'or') {
          const children = Array.isArray(value) ? value : [value];

          return (
            children.length === 0 ||
            combineTruth(
              children.map((child) => evaluateNode(record, child)),
              key,
            )
          );
        }

        return evaluateField(record, key, value);
      }),
      'and',
    );
  };

  return (record: MatchArgs['record']): boolean =>
    (shouldIgnoreSoftDeleteDefaultFilter || !isDefined(record.deletedAt)) &&
    evaluateNode(record, filter) === true;
};

export const createRecordMatcher = (args: Omit<MatchArgs, 'record'>) =>
  prepareRecordMatcher(args, true);

export const isRecordMatchingRLSRowLevelPermissionPredicate = (
  args: MatchArgs,
): boolean => prepareRecordMatcher(args, false)(args.record);
