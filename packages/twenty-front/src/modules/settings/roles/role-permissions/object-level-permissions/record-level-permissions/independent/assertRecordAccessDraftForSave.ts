import { parseRecordAccessRoleIds } from 'twenty-shared/utils';

type Rule = {
  id: string;
  roleId: string;
  objectMetadataId: string;
};

type Group = Rule & {
  logicalOperator: string;
  parentRowLevelPermissionPredicateGroupId?: string | null;
};

type Predicate = Rule & {
  value?: unknown;
  rowLevelPermissionPredicateGroupId?: string | null;
};

type RoleSnapshot = {
  id: string;
  rowLevelPermissionPredicates?: Predicate[] | null;
  rowLevelPermissionPredicateGroups?: Group[] | null;
};

export const hasLoadedRecordAccessRules = (
  roleId: string,
  draft: RoleSnapshot,
): draft is RoleSnapshot & {
  rowLevelPermissionPredicates: Predicate[];
  rowLevelPermissionPredicateGroups: Group[];
} =>
  roleId.length > 0 &&
  draft.id === roleId &&
  Array.isArray(draft.rowLevelPermissionPredicates) &&
  Array.isArray(draft.rowLevelPermissionPredicateGroups);

export class InvalidRecordAccessDraftError extends Error {}

const invalid = (): never => {
  throw new InvalidRecordAccessDraftError(
    'Incomplete or inconsistent record access rules. Reload the role before saving.',
  );
};

// Check both snapshots before the first mutation. Only an explicit empty
// collection is a deletion. Missing data cannot establish the previous scope.
export const assertRecordAccessDraftForSave = (
  roleId: string,
  draft: RoleSnapshot,
  persisted: RoleSnapshot | undefined,
  isCreateMode: boolean,
) => {
  if (
    !hasLoadedRecordAccessRules(roleId, draft) ||
    (!isCreateMode && !persisted)
  ) {
    return invalid();
  }

  const predicates = draft.rowLevelPermissionPredicates;
  const groups = draft.rowLevelPermissionPredicateGroups;

  const validateScope = <T extends Rule>(
    current: T[],
    previous: T[] | null | undefined,
  ) => {
    if (persisted && (!Array.isArray(previous) || persisted.id !== roleId)) {
      return invalid();
    }

    const owners = new Map<string, string>();

    for (const rule of previous ?? []) {
      if (
        !rule.id ||
        !rule.objectMetadataId ||
        rule.roleId !== roleId ||
        owners.has(rule.id)
      ) {
        return invalid();
      }

      owners.set(rule.id, rule.objectMetadataId);
    }

    const byId = new Map<string, T>();

    for (const rule of current) {
      const owner = owners.get(rule.id);

      if (
        !rule.id ||
        !rule.objectMetadataId ||
        rule.roleId !== roleId ||
        byId.has(rule.id) ||
        (owner !== undefined && owner !== rule.objectMetadataId)
      ) {
        return invalid();
      }

      byId.set(rule.id, rule);
    }

    return byId;
  };

  validateScope(predicates, persisted?.rowLevelPermissionPredicates);

  // An unfinished role selection must fail before any role-save mutation.
  for (const predicate of predicates) {
    const roleIds = parseRecordAccessRoleIds(predicate.value);

    if (roleIds === null || roleIds?.length === 0) {
      return invalid();
    }
  }

  const byId = validateScope(
    groups,
    persisted?.rowLevelPermissionPredicateGroups,
  );
  const children = new Map<string, Group[]>();
  const pending: Group[] = [];

  for (const group of groups) {
    if (group.logicalOperator !== 'AND' && group.logicalOperator !== 'OR') {
      return invalid();
    }

    const parent = group.parentRowLevelPermissionPredicateGroupId;

    if (parent == null) {
      pending.push(group);
      continue;
    }

    if (byId.get(parent)?.objectMetadataId !== group.objectMetadataId) {
      return invalid();
    }

    const siblings = children.get(parent) ?? [];

    siblings.push(group);
    children.set(parent, siblings);
  }

  // Each group has at most one parent. A cycle is unreachable from any root.
  for (const group of pending) {
    for (const child of children.get(group.id) ?? []) {
      pending.push(child);
    }
  }

  if (pending.length !== groups.length) {
    return invalid();
  }

  for (const predicate of predicates) {
    const groupId = predicate.rowLevelPermissionPredicateGroupId;

    if (
      groupId != null &&
      byId.get(groupId)?.objectMetadataId !== predicate.objectMetadataId
    ) {
      return invalid();
    }
  }
};
