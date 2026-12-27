import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { useMemo } from 'react';
import {
  type ObjectPermissions,
  type RowLevelPermissionPredicate,
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from 'twenty-shared/types';
import { isDefined, parseJson } from 'twenty-shared/utils';
import { type SelectOption } from 'twenty-ui/primitives/input';

type FieldType = 'SELECT' | 'MULTI_SELECT';

type GroupedPredicate = RowLevelPermissionPredicate & {
  rowLevelPermissionPredicateGroupId?: string | null;
};

// A non-match must be provable from this field alone. Backend checks still own access.
type MayMatch = (value: string | null) => boolean;
const mayMatchUnknown: MayMatch = () => true;

const parseOptionValues = (value: RowLevelPermissionPredicate['value']) => {
  // An unset raw value is not the explicit empty option (['']).
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }

  const values: unknown =
    typeof value === 'string'
      ? value.trimStart().startsWith('[')
        ? parseJson<unknown>(value)
        : [value]
      : value;

  return Array.isArray(values) &&
    values.length > 0 &&
    values.every((option): option is string => typeof option === 'string')
    ? new Set(values)
    : undefined;
};

const compilePredicate = (
  predicate: GroupedPredicate,
  fieldMetadataId: string,
  fieldType: FieldType,
): MayMatch => {
  if (
    predicate.fieldMetadataId !== fieldMetadataId ||
    isDefined(predicate.workspaceMemberFieldMetadataId) ||
    isDefined(predicate.subFieldName)
  ) {
    return mayMatchUnknown;
  }

  const { operand, value } = predicate;

  switch (operand) {
    case RowLevelPermissionPredicateOperand.IS_EMPTY:
      return (option) => option === null;
    case RowLevelPermissionPredicateOperand.IS_NOT_EMPTY:
    case RowLevelPermissionPredicateOperand.IS_NOT_NULL:
      return (option) => option !== null;
    case RowLevelPermissionPredicateOperand.IS:
    case RowLevelPermissionPredicateOperand.CONTAINS: {
      const values = parseOptionValues(value);

      if (!isDefined(values)) {
        return mayMatchUnknown;
      }

      // A different MULTI_SELECT option may accompany a required option.
      const allowsNonEmptySelection = !values.has('') || values.size > 1;

      return (option) =>
        option === null
          ? values.has('')
          : fieldType === 'MULTI_SELECT'
            ? allowsNonEmptySelection
            : values.has(option);
    }
    case RowLevelPermissionPredicateOperand.IS_NOT:
    case RowLevelPermissionPredicateOperand.DOES_NOT_CONTAIN: {
      const values = parseOptionValues(value);

      if (!isDefined(values)) {
        return mayMatchUnknown;
      }

      return (option) =>
        option === null ? fieldType === 'MULTI_SELECT' : !values.has(option);
    }
    default:
      return mayMatchUnknown;
  }
};

const compileOptionFilter = (
  permissions: ObjectPermissions,
  objectMetadataId: string,
  fieldMetadataId: string,
  fieldType: FieldType,
): MayMatch => {
  const { rowLevelPermissionPredicateGroups } = permissions;
  const rowLevelPermissionPredicates: GroupedPredicate[] =
    permissions.rowLevelPermissionPredicates;

  if (
    !rowLevelPermissionPredicates.some(
      (predicate) =>
        predicate.objectMetadataId === objectMetadataId &&
        predicate.fieldMetadataId === fieldMetadataId,
    )
  ) {
    return mayMatchUnknown;
  }

  const roots: MayMatch[] = [];
  const groupsById = new Map<
    string,
    ObjectPermissions['rowLevelPermissionPredicateGroups'][number]
  >();
  const groupedRoleIds = new Set<string>();

  for (const group of rowLevelPermissionPredicateGroups) {
    if (group.objectMetadataId !== objectMetadataId) {
      continue;
    }

    if (groupsById.has(group.id)) {
      return mayMatchUnknown;
    }

    groupsById.set(group.id, group);
    groupedRoleIds.add(group.roleId);
  }

  const attachedGroups = new Map<string, MayMatch[]>();
  const visitingGroups = new Set<string>();
  const attachGroup = (
    groupId: string,
    roleId: string,
  ): MayMatch[] | undefined => {
    const group = groupsById.get(groupId);

    if (
      !isDefined(group) ||
      group.roleId !== roleId ||
      visitingGroups.has(groupId)
    ) {
      return undefined;
    }

    const existing = attachedGroups.get(groupId);

    if (isDefined(existing)) {
      return existing;
    }

    visitingGroups.add(groupId);
    const parentId = group.parentRowLevelPermissionPredicateGroupId;
    const parent = isDefined(parentId) ? attachGroup(parentId, roleId) : roots;
    visitingGroups.delete(groupId);

    if (!isDefined(parent)) {
      return undefined;
    }

    const children: MayMatch[] = [];

    switch (group.logicalOperator) {
      case RowLevelPermissionPredicateGroupLogicalOperator.AND:
        parent.push((option) => children.every((child) => child(option)));
        break;
      case RowLevelPermissionPredicateGroupLogicalOperator.OR:
        parent.push((option) => children.some((child) => child(option)));
        break;
      default:
        return undefined;
    }

    attachedGroups.set(groupId, children);

    return children;
  };

  for (const predicate of rowLevelPermissionPredicates) {
    if (predicate.objectMetadataId !== objectMetadataId) {
      continue;
    }

    const groupId = predicate.rowLevelPermissionPredicateGroupId;

    // An omitted group ID is not equivalent to an explicitly ungrouped rule.
    if (groupId === undefined && groupedRoleIds.has(predicate.roleId)) {
      return mayMatchUnknown;
    }

    const branches = isDefined(groupId)
      ? attachGroup(groupId, predicate.roleId)
      : roots;

    if (!isDefined(branches)) {
      return mayMatchUnknown;
    }

    branches.push(compilePredicate(predicate, fieldMetadataId, fieldType));
  }

  return (option) => roots.every((branch) => branch(option));
};

export const useFilteredSelectOptionsFromRLSPredicates = ({
  fieldMetadataId,
  fieldType,
  objectMetadataNameSingular,
  options,
}: {
  fieldMetadataId: string;
  fieldType: FieldType;
  objectMetadataNameSingular: string | undefined;
  options: SelectOption[];
}): { filteredOptions: SelectOption[]; canSelectEmpty: boolean } => {
  const { objectMetadataItems } = useObjectMetadataItems();
  const objectMetadataId = objectMetadataNameSingular
    ? objectMetadataItems.find(
        (item) => item.nameSingular === objectMetadataNameSingular,
      )?.id
    : undefined;
  const permissions = useObjectPermissionsForObject(objectMetadataId ?? '');

  return useMemo(() => {
    if (!isDefined(objectMetadataId)) {
      return { filteredOptions: options, canSelectEmpty: true };
    }

    const mayMatch = compileOptionFilter(
      permissions,
      objectMetadataId,
      fieldMetadataId,
      fieldType,
    );
    const filteredOptions =
      mayMatch === mayMatchUnknown
        ? options
        : options.filter((option) => mayMatch(option.value));

    return {
      filteredOptions:
        filteredOptions.length === options.length ? options : filteredOptions,
      canSelectEmpty: mayMatch(null),
    };
  }, [objectMetadataId, permissions, fieldMetadataId, fieldType, options]);
};
