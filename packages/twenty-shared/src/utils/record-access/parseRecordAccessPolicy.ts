import {
  type RecordAccessDerivedScope,
  type RecordAccessPathStep,
  type RecordAccessPolicy,
  type RecordAccessRule,
  type RecordAccessRuleSet,
  type RecordAccessScope,
  type RecordAccessUpdateScope,
} from '@/types/RecordAccessPolicy';
import { isPlainObject } from '@/utils/typeguard/isPlainObject';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hasOnlyKeys = (
  value: Record<string, unknown>,
  allowedKeys: readonly string[],
): boolean => Object.keys(value).every((key) => allowedKeys.includes(key));

const parsePath = (value: unknown): RecordAccessPathStep[] | null => {
  if (!Array.isArray(value)) {
    return null;
  }

  const path: RecordAccessPathStep[] = [];

  for (const step of value) {
    if (
      !isPlainObject(step) ||
      !hasOnlyKeys(step, ['fieldUniversalIdentifier']) ||
      typeof step.fieldUniversalIdentifier !== 'string' ||
      !UUID_PATTERN.test(step.fieldUniversalIdentifier)
    ) {
      return null;
    }

    path.push({ fieldUniversalIdentifier: step.fieldUniversalIdentifier });
  }

  return path;
};

const parseRule = (value: unknown): RecordAccessRule | null => {
  if (!isPlainObject(value)) {
    return null;
  }

  switch (value.kind) {
    case 'creator':
      return hasOnlyKeys(value, ['kind']) ? { kind: 'creator' } : null;
    case 'member': {
      const path = parsePath(value.path);

      return hasOnlyKeys(value, ['kind', 'path']) && path !== null
        ? { kind: 'member', path }
        : null;
    }
    case 'inherit': {
      const path = parsePath(value.path);

      if (
        !hasOnlyKeys(value, ['kind', 'path', 'requireParentWritable']) ||
        path === null ||
        path.length === 0 ||
        (value.requireParentWritable !== undefined &&
          typeof value.requireParentWritable !== 'boolean')
      ) {
        return null;
      }

      return value.requireParentWritable === true
        ? { kind: 'inherit', path, requireParentWritable: true }
        : { kind: 'inherit', path };
    }
    default:
      return null;
  }
};

const parseRuleSet = (value: unknown): RecordAccessRuleSet | null => {
  if (
    !isPlainObject(value) ||
    !hasOnlyKeys(value, ['match', 'rules']) ||
    (value.match !== 'any' && value.match !== 'all') ||
    !Array.isArray(value.rules) ||
    value.rules.length === 0
  ) {
    return null;
  }

  const rules: RecordAccessRule[] = [];

  for (const rule of value.rules) {
    const parsedRule = parseRule(rule);

    if (parsedRule === null) {
      return null;
    }

    rules.push(parsedRule);
  }

  return { match: value.match, rules };
};

const parseScope = (value: unknown): RecordAccessScope | null =>
  value === 'all' ? 'all' : parseRuleSet(value);

const parseDerivedScope = (
  value: unknown,
): RecordAccessDerivedScope | null | undefined => {
  if (value === undefined) {
    return undefined;
  }

  return value === 'same-as-read' ? 'same-as-read' : parseScope(value);
};

const parseUpdateScope = (
  value: unknown,
): RecordAccessUpdateScope | null | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (!isPlainObject(value) || !hasOnlyKeys(value, ['before', 'after'])) {
    return null;
  }

  const before = parseDerivedScope(value.before);
  const after =
    value.after === undefined || value.after === 'same-as-before'
      ? value.after
      : parseScope(value.after);

  if (before === null || after === null) {
    return null;
  }

  return {
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
  };
};

// Returns null for anything that is not a complete, known policy so callers
// can deny instead of guessing what a damaged policy meant
export const parseRecordAccessPolicy = (
  value: unknown,
): RecordAccessPolicy | null => {
  if (
    !isPlainObject(value) ||
    value.version !== 1 ||
    !hasOnlyKeys(value, [
      'version',
      'read',
      'create',
      'update',
      'delete',
      'restore',
      'destroy',
    ])
  ) {
    return null;
  }

  const read = parseScope(value.read);
  const create = parseDerivedScope(value.create);
  const update = parseUpdateScope(value.update);
  const softDelete = parseDerivedScope(value.delete);
  const restore = parseDerivedScope(value.restore);
  const destroy = parseDerivedScope(value.destroy);

  if (
    read === null ||
    create === null ||
    update === null ||
    softDelete === null ||
    restore === null ||
    destroy === null
  ) {
    return null;
  }

  return {
    version: 1,
    read,
    ...(create !== undefined ? { create } : {}),
    ...(update !== undefined ? { update } : {}),
    ...(softDelete !== undefined ? { delete: softDelete } : {}),
    ...(restore !== undefined ? { restore } : {}),
    ...(destroy !== undefined ? { destroy } : {}),
  };
};
