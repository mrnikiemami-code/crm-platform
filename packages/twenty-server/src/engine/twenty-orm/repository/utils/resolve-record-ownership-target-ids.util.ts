import { isString } from '@sniptt/guards';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import { isPlainObject, isValidUuid } from 'twenty-shared/utils';

export const normalizeRecordOwnershipTargetIds = (
  ids: unknown[],
): string[] | undefined => {
  if (
    ids.length === 0 ||
    ids.length > QUERY_MAX_RECORDS ||
    !ids.every((id): id is string => isString(id) && isValidUuid(id))
  ) {
    return undefined;
  }

  return [...new Set(ids.map((id) => id.toLowerCase()))];
};

export const resolveRecordOwnershipTargetIds = (
  filter: unknown,
): string[] | undefined => {
  if (
    !isPlainObject(filter) ||
    Object.keys(filter).length !== 1 ||
    !isPlainObject(filter.id) ||
    Object.keys(filter.id).length !== 1
  ) {
    return undefined;
  }

  if (isString(filter.id.eq)) {
    return normalizeRecordOwnershipTargetIds([filter.id.eq]);
  }

  return Array.isArray(filter.id.in)
    ? normalizeRecordOwnershipTargetIds(filter.id.in)
    : undefined;
};
