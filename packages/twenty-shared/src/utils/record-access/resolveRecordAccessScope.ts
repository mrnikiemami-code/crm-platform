import {
  type RecordAccessDerivedScope,
  type RecordAccessOperation,
  type RecordAccessPolicy,
  type RecordAccessScope,
} from '@/types/RecordAccessPolicy';

const resolveDerivedScope = (
  policy: RecordAccessPolicy,
  derivedScope: RecordAccessDerivedScope | undefined,
): RecordAccessScope =>
  derivedScope === undefined || derivedScope === 'same-as-read'
    ? policy.read
    : derivedScope;

export const resolveRecordAccessScope = (
  policy: RecordAccessPolicy,
  operation: RecordAccessOperation,
): RecordAccessScope => {
  switch (operation) {
    case 'read':
      return policy.read;
    case 'create':
      return resolveDerivedScope(policy, policy.create);
    case 'update-before':
      return resolveDerivedScope(policy, policy.update?.before);
    case 'update-after': {
      const after = policy.update?.after;

      return after === undefined || after === 'same-as-before'
        ? resolveDerivedScope(policy, policy.update?.before)
        : after;
    }
    case 'delete':
      return resolveDerivedScope(policy, policy.delete);
    case 'restore':
      return resolveDerivedScope(policy, policy.restore);
    case 'destroy':
      return resolveDerivedScope(policy, policy.destroy);
  }
};
