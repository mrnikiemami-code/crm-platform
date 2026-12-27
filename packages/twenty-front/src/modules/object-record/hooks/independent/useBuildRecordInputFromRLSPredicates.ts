import {
  type CurrentWorkspaceMember,
  currentWorkspaceMemberState,
} from '@/auth/states/currentWorkspaceMemberState';
import { useObjectMetadataItem } from '@/object-metadata/hooks/useObjectMetadataItem';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getObjectPermissionsForObject } from '@/object-metadata/utils/getObjectPermissionsForObject';
import { useFindOneRecord } from '@/object-record/hooks/useFindOneRecord';
import { useObjectPermissions } from '@/object-record/hooks/useObjectPermissions';
import { isCompositeFieldType } from '@/object-record/object-filter-dropdown/utils/isCompositeFieldType';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { buildCompositeValueFromSubField } from '@/object-record/record-table/utils/buildValueFromFilter';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { buildRecordInputFromRLSStaticFilters } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/buildRecordInputFromRLSStaticFilters';
import { convertPredicateToRecordFilter } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessPredicateConversion';
import { useUserTimezone } from '@/ui/input/components/internal/date/hooks/useUserTimezone';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { isUndefined } from '@sniptt/guards';
import {
  CoreObjectNameSingular,
  type ObjectPermissions,
  RelationType,
  type RowLevelPermissionPredicate,
  type RowLevelPermissionPredicateGroup,
  RowLevelPermissionPredicateGroupLogicalOperator,
  ViewFilterOperand,
} from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

type GroupedPredicate = RowLevelPermissionPredicate & {
  rowLevelPermissionPredicateGroupId?: string | null;
};

type PredicateGroupBranch = {
  parent: PredicateGroupBranch | undefined;
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator;
  childCount: number;
  isRequired: boolean;
};

const getRequiredPredicateGroups = (
  predicates: readonly GroupedPredicate[],
  groups: readonly RowLevelPermissionPredicateGroup[],
  objectMetadataId: string,
) => {
  const groupsById = new Map<string, RowLevelPermissionPredicateGroup | null>();
  const groupedRoles = new Set<string>();

  for (const group of groups) {
    if (group.objectMetadataId === objectMetadataId) {
      groupsById.set(group.id, groupsById.has(group.id) ? null : group);
      groupedRoles.add(group.roleId);
    }
  }

  const incompleteRoles = new Set<string>();
  const branches = new Map<string, PredicateGroupBranch | null>();

  const attachGroup = (
    groupId: string,
    roleId: string,
  ): PredicateGroupBranch | undefined => {
    const group = groupsById.get(groupId);

    if (
      group?.roleId !== roleId ||
      (group.logicalOperator !==
        RowLevelPermissionPredicateGroupLogicalOperator.AND &&
        group.logicalOperator !==
          RowLevelPermissionPredicateGroupLogicalOperator.OR)
    ) {
      return undefined;
    }

    if (branches.has(groupId)) {
      return branches.get(groupId) ?? undefined;
    }

    branches.set(groupId, null);
    const parentId = group.parentRowLevelPermissionPredicateGroupId;
    const parent = isDefined(parentId)
      ? attachGroup(parentId, roleId)
      : undefined;

    if (isDefined(parentId) && !isDefined(parent)) {
      return undefined;
    }

    if (isDefined(parent)) {
      parent.childCount++;
    }

    const branch = {
      parent,
      logicalOperator: group.logicalOperator,
      childCount: 0,
      isRequired: false,
    };

    branches.delete(groupId);
    branches.set(groupId, branch);

    return branch;
  };

  for (const predicate of predicates) {
    if (predicate.objectMetadataId !== objectMetadataId) {
      continue;
    }

    const groupId = predicate.rowLevelPermissionPredicateGroupId;

    if (isDefined(groupId)) {
      const branch = attachGroup(groupId, predicate.roleId);

      if (isDefined(branch)) {
        branch.childCount++;
      } else {
        incompleteRoles.add(predicate.roleId);
      }
    } else if (groupId === undefined && groupedRoles.has(predicate.roleId)) {
      incompleteRoles.add(predicate.roleId);
    }
  }

  // Parents are inserted before their children; an OR must not pick a default branch.
  for (const branch of branches.values()) {
    if (isDefined(branch)) {
      branch.isRequired =
        (branch.parent?.isRequired ?? true) &&
        (branch.logicalOperator ===
          RowLevelPermissionPredicateGroupLogicalOperator.AND ||
          branch.childCount === 1);
    }
  }

  return (predicate: GroupedPredicate) => {
    const groupId = predicate.rowLevelPermissionPredicateGroupId;

    if (groupId === null) {
      return true;
    }

    if (incompleteRoles.has(predicate.roleId)) {
      return false;
    }

    return (
      groupId === undefined ||
      (groupsById.get(groupId)?.roleId === predicate.roleId &&
        branches.get(groupId)?.isRequired === true)
    );
  };
};

export const mergeCompositeValues = (
  existingValue: unknown,
  incomingValue: unknown,
) =>
  isPlainObject(existingValue) && isPlainObject(incomingValue)
    ? { ...existingValue, ...incomingValue }
    : incomingValue;

export const getRecordInputFieldName = (
  fieldMetadataItem: Pick<
    FieldMetadataItem,
    'name' | 'type' | 'settings' | 'relation'
  >,
) =>
  fieldMetadataItem.type === 'RELATION' &&
  (fieldMetadataItem.settings?.relationType ??
    fieldMetadataItem.relation?.type) === RelationType.MANY_TO_ONE
    ? `${fieldMetadataItem.name}Id`
    : fieldMetadataItem.name;

export const getWorkspaceMemberFieldValue = ({
  workspaceMemberFieldMetadataId,
  workspaceMemberSubFieldName,
  workspaceMemberFieldsById,
  currentWorkspaceMemberRecord,
}: {
  workspaceMemberFieldMetadataId: string;
  workspaceMemberSubFieldName?: string | null;
  workspaceMemberFieldsById: ReadonlyMap<string, FieldMetadataItem>;
  currentWorkspaceMemberRecord?: Readonly<Record<string, unknown>> | null;
}): unknown => {
  const field = workspaceMemberFieldsById.get(workspaceMemberFieldMetadataId);

  if (!isDefined(field)) {
    throw new Error(
      `Workspace member field metadata item not found for id: ${workspaceMemberFieldMetadataId}`,
    );
  }

  let value = currentWorkspaceMemberRecord?.[getRecordInputFieldName(field)];

  if (isCompositeFieldType(field.type)) {
    if (!workspaceMemberSubFieldName) {
      throw new Error(
        `Workspace member subfield name not found for field: ${field.name}`,
      );
    }

    value = isPlainObject(value)
      ? value[workspaceMemberSubFieldName]
      : undefined;
  }

  if (isUndefined(value)) {
    throw new Error(
      `Current workspace member field value not found for field: ${field.name}`,
    );
  }

  return value;
};

// Copying the member's value is only a useful default if that value itself
// can satisfy the operand. IS_AFTER is inclusive (gte) in the native filter.
const canPrefillWorkspaceMemberValue = (operand: ViewFilterOperand): boolean =>
  operand === ViewFilterOperand.IS ||
  operand === ViewFilterOperand.CONTAINS ||
  operand === ViewFilterOperand.GREATER_THAN_OR_EQUAL ||
  operand === ViewFilterOperand.LESS_THAN_OR_EQUAL ||
  operand === ViewFilterOperand.IS_AFTER;

const indexFieldsById = (fields: readonly FieldMetadataItem[] = []) => {
  const fieldsById = new Map<string, FieldMetadataItem>();

  for (const field of fields) {
    fieldsById.set(field.id, field);
  }

  return fieldsById;
};

export const buildRecordInputFromRLSPredicates = ({
  objectMetadataItem,
  permissions,
  currentWorkspaceMember,
  currentWorkspaceMemberRecord,
  workspaceMemberFields,
  timeZone,
}: {
  objectMetadataItem: EnrichedObjectMetadataItem;
  permissions: Pick<
    ObjectPermissions,
    'rowLevelPermissionPredicates' | 'rowLevelPermissionPredicateGroups'
  >;
  currentWorkspaceMember?: CurrentWorkspaceMember;
  currentWorkspaceMemberRecord?: Readonly<Record<string, unknown>> | null;
  workspaceMemberFields?: readonly FieldMetadataItem[];
  timeZone: string;
}): Partial<ObjectRecord> => {
  const predicates: readonly GroupedPredicate[] =
    permissions.rowLevelPermissionPredicates;
  const groups = permissions.rowLevelPermissionPredicateGroups;
  const recordInput: Partial<ObjectRecord> = {};

  if (predicates.length === 0) {
    return recordInput;
  }

  const isRequiredPredicate =
    groups.length > 0
      ? getRequiredPredicateGroups(predicates, groups, objectMetadataItem.id)
      : (predicate: GroupedPredicate) =>
          !isDefined(predicate.rowLevelPermissionPredicateGroupId);
  const fieldMetadataItemMap = indexFieldsById(objectMetadataItem.fields);
  const staticFilters: RecordFilter[] = [];
  let workspaceMemberFieldsById:
    | ReadonlyMap<string, FieldMetadataItem>
    | undefined;

  for (const predicate of predicates) {
    if (
      predicate.objectMetadataId !== objectMetadataItem.id ||
      !isRequiredPredicate(predicate)
    ) {
      continue;
    }

    const field = fieldMetadataItemMap.get(predicate.fieldMetadataId);
    const filter = convertPredicateToRecordFilter(predicate, field);

    if (
      !isDefined(field) ||
      !isDefined(filter) ||
      isDefined(filter.relationTargetFieldMetadataId)
    ) {
      continue;
    }

    if (!isDefined(filter.rlsDynamicValue)) {
      staticFilters.push(filter);
      continue;
    }

    if (!canPrefillWorkspaceMemberValue(filter.operand)) {
      continue;
    }

    workspaceMemberFieldsById ??= indexFieldsById(workspaceMemberFields);
    const value = getWorkspaceMemberFieldValue({
      ...filter.rlsDynamicValue,
      workspaceMemberFieldsById,
      currentWorkspaceMemberRecord,
    });
    // An unresolved member value is unsatisfiable in the backend. Do not
    // overwrite a native default with null or try to invent a permitted value.
    if (!isDefined(value)) {
      continue;
    }

    const inputFieldName = getRecordInputFieldName(field);

    if (!isCompositeFieldType(field.type)) {
      recordInput[inputFieldName] = value;
      continue;
    }

    if (!filter.subFieldName) {
      throw new Error(
        `Subfield name not found for composite field: ${field.name}`,
      );
    }

    const compositeValue = buildCompositeValueFromSubField({
      compositeFieldType: field.type,
      subFieldName: filter.subFieldName,
      value,
    });

    if (!isDefined(compositeValue)) {
      throw new Error(`Composite subfield not found for field: ${field.name}`);
    }

    recordInput[inputFieldName] = mergeCompositeValues(
      recordInput[inputFieldName],
      compositeValue,
    );
  }

  if (staticFilters.length > 0) {
    const staticInput = buildRecordInputFromRLSStaticFilters({
      currentRecordFilters: staticFilters,
      fieldMetadataItemMap,
      objectMetadataItem,
      currentWorkspaceMember,
      timeZone,
    });

    for (const [fieldName, value] of Object.entries(staticInput)) {
      recordInput[fieldName] = mergeCompositeValues(
        recordInput[fieldName],
        value,
      );
    }
  }

  return recordInput;
};

type RecordInputOptions = { objectMetadataItem?: EnrichedObjectMetadataItem };

export const useBuildRecordInputFromRLSPredicates = ({
  objectMetadataItem: defaultObjectMetadataItem,
}: RecordInputOptions = {}) => {
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const { userTimezone } = useUserTimezone();
  const { record: currentWorkspaceMemberRecord } = useFindOneRecord({
    objectNameSingular: CoreObjectNameSingular.WorkspaceMember,
    objectRecordId: currentWorkspaceMember?.id,
  });
  const { objectMetadataItem: workspaceMemberObjectMetadataItem } =
    useObjectMetadataItem({
      objectNameSingular: CoreObjectNameSingular.WorkspaceMember,
    });
  const { objectPermissionsByObjectMetadataId } = useObjectPermissions();

  return {
    buildRecordInputFromRLSPredicates: ({
      objectMetadataItem = defaultObjectMetadataItem,
    }: RecordInputOptions = {}) => {
      if (!isDefined(objectMetadataItem)) {
        throw new Error(
          'Object metadata item is required to build RLS defaults',
        );
      }

      return buildRecordInputFromRLSPredicates({
        objectMetadataItem,
        permissions: getObjectPermissionsForObject(
          objectPermissionsByObjectMetadataId,
          objectMetadataItem.id,
        ),
        currentWorkspaceMember: currentWorkspaceMember ?? undefined,
        currentWorkspaceMemberRecord,
        workspaceMemberFields: workspaceMemberObjectMetadataItem?.fields,
        timeZone: userTimezone,
      });
    },
  };
};
