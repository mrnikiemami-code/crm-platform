import { isValidUuid } from '@/utils/validation/isValidUuid';

// A distinct envelope is intentional: older relation-filter implementations
// cannot mistake a role UUID for a WorkspaceMember UUID.
export const parseRecordAccessRoleIds = (
  rawValue: unknown,
): string[] | null | undefined => {
  let value = rawValue;

  if (typeof value === 'string') {
    if (!value.trimStart().startsWith('{')) {
      return undefined;
    }

    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }

  if (
    typeof value !== 'object' ||
    value === null ||
    !Object.prototype.hasOwnProperty.call(value, 'recordAccessRoleIds')
  ) {
    return undefined;
  }

  const ids = (value as Record<string, unknown>).recordAccessRoleIds;

  if (
    Object.keys(value).length !== 1 ||
    !Array.isArray(ids) ||
    !ids.every((id): id is string => typeof id === 'string' && isValidUuid(id))
  ) {
    return null;
  }

  return [...new Set(ids.map((id) => id.toLowerCase()))];
};

export const buildRecordAccessRoleValue = (roleIds: string[]): string =>
  JSON.stringify({ recordAccessRoleIds: [...new Set(roleIds)] });
