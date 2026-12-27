import { isDeepStrictEqual, types } from 'node:util';

import { computeCompositeColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-column-name.util';

import {
  compositeTypeDefinitions,
  FieldMetadataType,
  type RecordGqlOperationFilter,
} from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { findPostgresDefaultNullEquivalentValue } from 'src/engine/api/common/common-args-processors/data-arg-processor/utils/find-postgres-default-null-equivalent-value.util';
import { resolveFilterKeyFieldMetadata } from 'src/engine/api/graphql/graphql-query-runner/graphql-query-parsers/utils/resolve-filter-key-field-metadata.util';
import { assertArrayOperatorValueIsNonEmptyArray } from 'src/engine/api/graphql/graphql-query-runner/utils/assert-array-operator-value-is-non-empty-array.util';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { buildFieldMapsFromFlatObjectMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/build-field-maps-from-flat-object-metadata.util';
import { isMorphOrRelationFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-morph-or-relation-flat-field-metadata.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { normalizeRecordAccessUuid } from 'src/engine/twenty-orm/utils/resolve-metadata-record-access.util';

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
    const literal = expression.slice(leading ? 1 : 0, trailing ? -1 : undefined);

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

const normalizeComparable = (
  value: unknown,
  type: FieldMetadataType,
): unknown => {
  switch (type) {
    case FieldMetadataType.RELATION:
    case FieldMetadataType.MORPH_RELATION:
    case FieldMetadataType.UUID:
      return normalizeRecordAccessUuid(value) ?? value;
    case FieldMetadataType.DATE:
    case FieldMetadataType.DATE_TIME: {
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
    case FieldMetadataType.NUMBER:
    case FieldMetadataType.NUMERIC: {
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
        switch (operator) {
          case 'gt':
            return left > right;
          case 'gte':
            return left >= right;
          case 'lt':
            return left < right;
          case 'lte':
            return left <= right;
        }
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

export const createRecordMatcher = ({
  filter,
  flatObjectMetadata,
  flatFieldMetadataMaps,
  shouldIgnoreSoftDeleteDefaultFilter,
}: Omit<MatchArgs, 'record'>) => {
  const fieldMaps = buildFieldMapsFromFlatObjectMetadata(
    flatFieldMetadataMaps,
    flatObjectMetadata,
  );

  const evaluateField = (
    record: MatchArgs['record'],
    key: string,
    conditions: unknown,
  ): SqlTruth => {
    const { fieldMetadata, isReferencedByFieldName } =
      resolveFilterKeyFieldMetadata({
        filterKey: key,
        ...fieldMaps,
        flatFieldMetadataMaps,
      });

    if (!isDefined(fieldMetadata)) {
      throw new Error(
        `Field metadata item "${key}" not found for "${flatObjectMetadata.nameSingular}"`,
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

  const evaluateNode = (record: MatchArgs['record'], node: unknown): SqlTruth => {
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

export const isRecordMatchingRLSRowLevelPermissionPredicate = (
  args: MatchArgs,
): boolean => createRecordMatcher(args)(args.record);
