import {
  compositeTypeDefinitions,
  type RecordGqlOperationFilter,
} from 'twenty-shared/types';
import { capitalize, isDefined, isPlainObject } from 'twenty-shared/utils';

import { resolveFilterKeyFieldMetadata } from 'src/engine/api/graphql/graphql-query-runner/graphql-query-parsers/utils/resolve-filter-key-field-metadata.util';
import { assertArrayOperatorValueIsNonEmptyArray } from 'src/engine/api/graphql/graphql-query-runner/utils/assert-array-operator-value-is-non-empty-array.util';
import { computeWhereConditionParts } from 'src/engine/api/graphql/graphql-query-runner/utils/compute-where-condition-parts';
import { isCompositeFieldMetadataType } from 'src/engine/metadata-modules/field-metadata/utils/is-composite-field-metadata-type.util';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { buildFieldMapsFromFlatObjectMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/build-field-maps-from-flat-object-metadata.util';
import { isMorphOrRelationFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-morph-or-relation-flat-field-metadata.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { type SqlCondition } from 'src/engine/twenty-orm/types/row-access-policy.type';

const SQL_IDENTIFIER_PATTERN = /^[a-zA-Z0-9_]+$/;
const TRUE_CONDITION = '1=1';

const invalidFilter = (message: string): never => {
  throw new TwentyOrmException(
    message,
    TwentyOrmExceptionCode.MALFORMED_METADATA,
  );
};

const conjoin = (conditions: string[]): string =>
  conditions.length > 1
    ? `(${conditions.join(' AND ')})`
    : (conditions[0] ?? TRUE_CONDITION);

export const renderRowLevelPermissionFilterToSql = ({
  recordFilter,
  tableAlias,
  objectMetadata,
  flatFieldMetadataMaps,
}: {
  recordFilter: RecordGqlOperationFilter;
  tableAlias: string;
  objectMetadata: FlatObjectMetadata;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
}): SqlCondition | null => {
  if (!isPlainObject(recordFilter)) {
    return invalidFilter('Expected a row level permission filter object');
  }

  if (Object.keys(recordFilter).length === 0) {
    return null;
  }

  if (!SQL_IDENTIFIER_PATTERN.test(tableAlias)) {
    return invalidFilter('Invalid row level permission table alias');
  }

  const fieldMaps = buildFieldMapsFromFlatObjectMetadata(
    flatFieldMetadataMaps,
    objectMetadata,
  );
  const parameters: Record<string, unknown> = {};

  const renderOperators = (
    operators: unknown,
    column: string,
    fieldMetadata: OrmFlatFieldMetadata,
    subFieldKey?: string,
  ): string[] => {
    if (
      !SQL_IDENTIFIER_PATTERN.test(column) ||
      !isPlainObject(operators) ||
      Object.keys(operators).length === 0
    ) {
      return invalidFilter(
        'Invalid row level permission column or operator filter',
      );
    }

    return Object.entries(operators).map(([operator, value]) => {
      assertArrayOperatorValueIsNonEmptyArray({
        key: subFieldKey ?? column,
        operator,
        value,
      });

      const { sql, params } = computeWhereConditionParts({
        operator,
        objectNameSingular: tableAlias,
        key: column,
        subFieldKey,
        value,
        fieldMetadataType: fieldMetadata.type,
      });

      Object.assign(parameters, params);

      return `(${sql})`;
    });
  };

  const renderField = (filterKey: string, value: unknown): string => {
    const { fieldMetadata, isReferencedByFieldName } =
      resolveFilterKeyFieldMetadata({
        filterKey,
        ...fieldMaps,
        flatFieldMetadataMaps,
      });

    if (!isDefined(fieldMetadata)) {
      return invalidFilter(
        `Row level permission field "${filterKey}" does not exist on "${tableAlias}"`,
      );
    }

    if (
      isReferencedByFieldName &&
      isMorphOrRelationFlatFieldMetadata(fieldMetadata)
    ) {
      return invalidFilter(
        'Cannot render row level permission: traversing a relation requires an additional join',
      );
    }

    if (!isCompositeFieldMetadataType(fieldMetadata.type)) {
      return conjoin(renderOperators(value, filterKey, fieldMetadata));
    }

    const definition = compositeTypeDefinitions.get(fieldMetadata.type);

    if (
      !isDefined(definition) ||
      !isPlainObject(value) ||
      Object.keys(value).length === 0
    ) {
      return invalidFilter(
        'Invalid row level permission composite field filter',
      );
    }

    return conjoin(
      Object.entries(value).flatMap(([subField, operators]) => {
        if (!definition.properties.some(({ name }) => name === subField)) {
          return invalidFilter(
            `"${subField}" is not a sub field of composite type "${fieldMetadata.type}"`,
          );
        }

        return renderOperators(
          operators,
          `${fieldMetadata.name}${capitalize(subField)}`,
          fieldMetadata,
          subField,
        );
      }),
    );
  };

  const renderNode = (node: unknown): string => {
    if (!isPlainObject(node)) {
      return invalidFilter('Expected a row level permission filter object');
    }

    return conjoin(
      Object.entries(node).map(([key, value]) => {
        if (key === 'not') {
          return `NOT (${renderNode(value)})`;
        }

        if (key === 'and' || key === 'or') {
          const children = Array.isArray(value) ? value : [value];

          return children.length === 0
            ? TRUE_CONDITION
            : `(${children.map(renderNode).join(key === 'and' ? ' AND ' : ' OR ')})`;
        }

        return renderField(key, value);
      }),
    );
  };

  return { sql: renderNode(recordFilter), parameters };
};
