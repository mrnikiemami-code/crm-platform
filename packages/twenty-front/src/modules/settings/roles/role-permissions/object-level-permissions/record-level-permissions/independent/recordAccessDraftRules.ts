import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { type RoleWithPartialMembers } from '@/settings/roles/types/RoleWithPartialMembers';
import {
  type RowLevelPermissionPredicate,
  type RowLevelPermissionPredicateGroup,
} from '~/generated-metadata/graphql';

type RoleRules = Pick<
  RoleWithPartialMembers,
  'rowLevelPermissionPredicates' | 'rowLevelPermissionPredicateGroups'
>;

type ScopedRule = { id: string; objectMetadataId: string; roleId: string };

const sameScope = (left: ScopedRule, right: ScopedRule) =>
  left.id === right.id &&
  left.roleId === right.roleId &&
  left.objectMetadataId === right.objectMetadataId;

// Match the existing editor conversion without writing its normalized values
// back to an unchanged predicate (e.g. JSON values and nullable fields).
const editorValue = (rule: RowLevelPermissionPredicate) =>
  rule.workspaceMemberFieldMetadataId != null
    ? ''
    : typeof rule.value === 'string'
      ? rule.value
      : rule.value == null
        ? ''
        : JSON.stringify(rule.value);

export const sameRecordAccessPredicate = (
  left: RowLevelPermissionPredicate,
  right: RowLevelPermissionPredicate,
) =>
  sameScope(left, right) &&
  left.fieldMetadataId === right.fieldMetadataId &&
  left.operand === right.operand &&
  editorValue(left) === editorValue(right) &&
  (left.subFieldName ?? null) === (right.subFieldName ?? null) &&
  (left.workspaceMemberFieldMetadataId ?? null) ===
    (right.workspaceMemberFieldMetadataId ?? null) &&
  (left.workspaceMemberSubFieldName ?? null) ===
    (right.workspaceMemberSubFieldName ?? null) &&
  (left.rowLevelPermissionPredicateGroupId ?? null) ===
    (right.rowLevelPermissionPredicateGroupId ?? null) &&
  (left.positionInRowLevelPermissionPredicateGroup ?? null) ===
    (right.positionInRowLevelPermissionPredicateGroup ?? null);

export const sameRecordAccessGroup = (
  left: RowLevelPermissionPredicateGroup,
  right: RowLevelPermissionPredicateGroup,
) =>
  sameScope(left, right) &&
  left.logicalOperator === right.logicalOperator &&
  (left.parentRowLevelPermissionPredicateGroupId ?? null) ===
    (right.parentRowLevelPermissionPredicateGroupId ?? null) &&
  (left.positionInRowLevelPermissionPredicateGroup ?? null) ===
    (right.positionInRowLevelPermissionPredicateGroup ?? null);

const reconcileScope = <T extends ScopedRule>(
  previous: T[],
  next: T[],
  roleId: string,
  objectMetadataId: string,
  equal: (left: T, right: T) => boolean,
): T[] => {
  const remaining = new Map(next.map((rule) => [rule.id, rule]));
  const result: T[] = [];
  let changed = false;

  for (const rule of previous) {
    if (rule.roleId !== roleId || rule.objectMetadataId !== objectMetadataId) {
      result.push(rule);
      continue;
    }

    const replacement = remaining.get(rule.id);
    remaining.delete(rule.id);

    if (replacement === undefined) {
      changed = true;
      continue;
    }

    if (equal(rule, replacement)) {
      result.push(rule);
    } else {
      result.push(replacement);
      changed = true;
    }
  }

  if (remaining.size > 0) {
    result.push(...remaining.values());
    changed = true;
  }

  return changed ? result : previous;
};

export const replaceRecordAccessObjectRules = (
  previous: RoleWithPartialMembers,
  roleId: string,
  objectMetadataId: string,
  predicates: RowLevelPermissionPredicate[],
  groups: RowLevelPermissionPredicateGroup[],
): RoleWithPartialMembers => {
  if (previous.id !== roleId) {
    return previous;
  }

  const previousPredicates = previous.rowLevelPermissionPredicates ?? [];
  const previousGroups = previous.rowLevelPermissionPredicateGroups ?? [];
  const nextPredicates = reconcileScope(
    previousPredicates,
    predicates,
    roleId,
    objectMetadataId,
    sameRecordAccessPredicate,
  );
  const nextGroups = reconcileScope(
    previousGroups,
    groups,
    roleId,
    objectMetadataId,
    sameRecordAccessGroup,
  );

  if (nextPredicates === previousPredicates && nextGroups === previousGroups) {
    return previous;
  }

  return {
    ...previous,
    rowLevelPermissionPredicates: nextPredicates,
    rowLevelPermissionPredicateGroups: nextGroups,
  };
};

export type RecordAccessObjectRules = {
  predicates: RowLevelPermissionPredicate[];
  groups: RowLevelPermissionPredicateGroup[];
};

const groupByObject = (role: RoleRules | null | undefined, roleId: string) => {
  const objects = new Map<string, RecordAccessObjectRules>();
  const objectRules = (objectMetadataId: string) => {
    const existing = objects.get(objectMetadataId);
    if (existing !== undefined) {
      return existing;
    }
    const rules: RecordAccessObjectRules = { predicates: [], groups: [] };
    objects.set(objectMetadataId, rules);
    return rules;
  };

  for (const predicate of role?.rowLevelPermissionPredicates ?? []) {
    if (predicate.roleId === roleId) {
      objectRules(predicate.objectMetadataId).predicates.push(predicate);
    }
  }

  for (const group of role?.rowLevelPermissionPredicateGroups ?? []) {
    if (group.roleId === roleId) {
      objectRules(group.objectMetadataId).groups.push(group);
    }
  }

  return objects;
};

const sameRules = <T extends ScopedRule>(
  previous: T[],
  next: T[],
  equal: (left: T, right: T) => boolean,
) => {
  if (previous.length !== next.length) {
    return false;
  }
  const byId = new Map(previous.map((rule) => [rule.id, rule]));
  return next.every((rule) => {
    const existing = byId.get(rule.id);
    return existing !== undefined && equal(existing, rule);
  });
};

// An object which lost its last predicate/group still produces an empty
// mutation. Objects which are merely visited or reordered never do.
export const getChangedRecordAccessObjects = (
  draft: RoleRules,
  persisted: RoleRules | null | undefined,
  roleId: string,
): Map<string, RecordAccessObjectRules> => {
  const after = groupByObject(draft, roleId);
  const before = groupByObject(persisted, roleId);
  const result = new Map<string, RecordAccessObjectRules>();

  for (const objectMetadataId of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(objectMetadataId) ?? {
      predicates: [],
      groups: [],
    };
    const next = after.get(objectMetadataId) ?? { predicates: [], groups: [] };

    if (
      !sameRules(
        previous.predicates,
        next.predicates,
        sameRecordAccessPredicate,
      ) ||
      !sameRules(previous.groups, next.groups, sameRecordAccessGroup)
    ) {
      result.set(objectMetadataId, next);
    }
  }

  return result;
};

// Never treat malformed or disconnected groups as an empty policy. Root
// groups and ungrouped predicates are independent AND branches in the ORM.
export const hasCompleteRecordAccessEditorGraph = (
  predicates: RowLevelPermissionPredicate[],
  groups: RowLevelPermissionPredicateGroup[],
): boolean => {
  const groupIds = new Set(groups.map((group) => group.id));
  if (groupIds.size !== groups.length) {
    return false;
  }

  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const group of groups) {
    const parentId = group.parentRowLevelPermissionPredicateGroupId;
    if (parentId == null) {
      roots.push(group.id);
      continue;
    }
    if (!groupIds.has(parentId)) {
      return false;
    }
    const siblings = children.get(parentId) ?? [];
    siblings.push(group.id);
    children.set(parentId, siblings);
  }

  const pending = [...roots];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const groupId = pending.pop();
    if (groupId === undefined || visited.has(groupId)) {
      return false;
    }
    visited.add(groupId);
    for (const childId of children.get(groupId) ?? []) {
      pending.push(childId);
    }
  }

  return (
    visited.size === groups.length &&
    predicates.every(
      (predicate) =>
        predicate.rowLevelPermissionPredicateGroupId == null ||
        groupIds.has(predicate.rowLevelPermissionPredicateGroupId),
    )
  );
};

// Retain the native payload rule: only groups referenced by a predicate (or
// its ancestors) are saved. Resolve ancestry once per group, not per scan.
export const getRecordAccessReferencedGroups = ({
  predicates,
  groups,
}: RecordAccessObjectRules): RowLevelPermissionPredicateGroup[] => {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const referenced = new Set<string>();

  for (const predicate of predicates) {
    let groupId = predicate.rowLevelPermissionPredicateGroupId;
    while (groupId != null && !referenced.has(groupId)) {
      referenced.add(groupId);
      groupId = byId.get(groupId)?.parentRowLevelPermissionPredicateGroupId;
    }
  }

  return groups.filter((group) => referenced.has(group.id));
};

export type RecordAccessGroupChild = RecordFilter | RecordFilterGroup;

export const buildRecordAccessEditorChildren = (
  filters: RecordFilter[],
  groups: RecordFilterGroup[],
) => {
  const children = new Map<string, RecordAccessGroupChild[]>();
  const topLevel: RecordAccessGroupChild[] = [];
  const add = (
    parentId: string | null | undefined,
    child: RecordAccessGroupChild,
  ) => {
    if (parentId == null) {
      topLevel.push(child);
      return;
    }
    const siblings = children.get(parentId) ?? [];
    siblings.push(child);
    children.set(parentId, siblings);
  };

  for (const group of groups) {
    add(group.parentRecordFilterGroupId, group);
  }
  for (const filter of filters) {
    add(filter.recordFilterGroupId, filter);
  }
  for (const siblings of children.values()) {
    siblings.sort(
      (left, right) =>
        (left.positionInRecordFilterGroup ?? 0) -
        (right.positionInRecordFilterGroup ?? 0),
    );
  }

  return { childrenByGroupId: children, topLevelChildren: topLevel };
};
