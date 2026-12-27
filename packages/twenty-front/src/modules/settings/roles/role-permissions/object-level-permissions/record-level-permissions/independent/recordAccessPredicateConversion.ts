import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { type CompositeFieldSubFieldName } from '@/settings/data-model/types/CompositeFieldSubFieldName';
import {
  RecordFilterGroupLogicalOperator,
  type ViewFilterOperand,
} from 'twenty-shared/types';
import { getFilterTypeFromFieldType, isDefined } from 'twenty-shared/utils';
import {
  type RowLevelPermissionPredicate,
  type RowLevelPermissionPredicateGroup,
  RowLevelPermissionPredicateGroupLogicalOperator,
  type RowLevelPermissionPredicateOperand,
} from '~/generated-metadata/graphql';

export const convertPredicateToRecordFilter = (
  predicate: RowLevelPermissionPredicate,
  fieldMetadataItem: FieldMetadataItem | undefined,
): RecordFilter | null => {
  if (!isDefined(fieldMetadataItem)) {
    return null;
  }

  const { value, workspaceMemberFieldMetadataId, workspaceMemberSubFieldName } =
    predicate;
  const editorValue = !isDefined(value)
    ? ''
    : typeof value === 'string'
      ? value
      : JSON.stringify(value);

  return {
    id: predicate.id,
    fieldMetadataId: predicate.fieldMetadataId,
    label: fieldMetadataItem.label,
    type: getFilterTypeFromFieldType(fieldMetadataItem.type),
    operand: predicate.operand as unknown as ViewFilterOperand,
    value: editorValue,
    displayValue: editorValue,
    subFieldName: predicate.subFieldName as
      | CompositeFieldSubFieldName
      | null
      | undefined,
    recordFilterGroupId:
      predicate.rowLevelPermissionPredicateGroupId ?? undefined,
    positionInRecordFilterGroup:
      predicate.positionInRowLevelPermissionPredicateGroup,
    rlsDynamicValue: isDefined(workspaceMemberFieldMetadataId)
      ? {
          workspaceMemberFieldMetadataId,
          workspaceMemberSubFieldName: workspaceMemberSubFieldName ?? null,
        }
      : null,
  };
};

export const convertRecordFilterToPredicate = (
  filter: RecordFilter,
  roleId: string,
  objectMetadataId: string,
): RowLevelPermissionPredicate => {
  const dynamicValue = filter.rlsDynamicValue;

  return {
    __typename: 'RowLevelPermissionPredicate',
    id: filter.id,
    fieldMetadataId: filter.fieldMetadataId,
    roleId,
    objectMetadataId,
    operand: filter.operand as unknown as RowLevelPermissionPredicateOperand,
    value: isDefined(dynamicValue) ? null : filter.value || null,
    subFieldName: filter.subFieldName ?? null,
    rowLevelPermissionPredicateGroupId: filter.recordFilterGroupId ?? null,
    positionInRowLevelPermissionPredicateGroup:
      filter.positionInRecordFilterGroup ?? null,
    workspaceMemberFieldMetadataId:
      dynamicValue?.workspaceMemberFieldMetadataId ?? null,
    workspaceMemberSubFieldName:
      dynamicValue?.workspaceMemberSubFieldName ?? null,
  };
};

export const convertPredicateGroupToRecordFilterGroup = ({
  id,
  logicalOperator,
  parentRowLevelPermissionPredicateGroupId,
  positionInRowLevelPermissionPredicateGroup,
}: RowLevelPermissionPredicateGroup): RecordFilterGroup => ({
  id,
  logicalOperator:
    logicalOperator === RowLevelPermissionPredicateGroupLogicalOperator.AND
      ? RecordFilterGroupLogicalOperator.AND
      : RecordFilterGroupLogicalOperator.OR,
  parentRecordFilterGroupId: parentRowLevelPermissionPredicateGroupId ?? null,
  positionInRecordFilterGroup:
    positionInRowLevelPermissionPredicateGroup ?? null,
});

export const convertRecordFilterGroupToPredicateGroup = (
  {
    id,
    logicalOperator,
    parentRecordFilterGroupId,
    positionInRecordFilterGroup,
  }: RecordFilterGroup,
  roleId: string,
  objectMetadataId: string,
): RowLevelPermissionPredicateGroup => ({
  __typename: 'RowLevelPermissionPredicateGroup',
  id,
  roleId,
  objectMetadataId,
  logicalOperator:
    logicalOperator === RecordFilterGroupLogicalOperator.AND
      ? RowLevelPermissionPredicateGroupLogicalOperator.AND
      : RowLevelPermissionPredicateGroupLogicalOperator.OR,
  parentRowLevelPermissionPredicateGroupId: parentRecordFilterGroupId ?? null,
  positionInRowLevelPermissionPredicateGroup:
    positionInRecordFilterGroup ?? null,
});
