import { type RecordAccessPolicy } from 'twenty-shared/types';
import { isDefined, parseRecordAccessPolicy } from 'twenty-shared/utils';

export type RecordAccessPolicyState = 'never_defined' | 'active' | 'cleared';

export const getRecordAccessPolicyState = (
  policy: RecordAccessPolicy | null | undefined,
  previousState: RecordAccessPolicyState | null = 'never_defined',
): RecordAccessPolicyState | null => {
  if (policy === undefined) {
    return previousState;
  }

  return policy === null ? 'cleared' : 'active';
};

export type RecordAccessPolicyLifecycleResolution =
  // the object keeps its native open behaviour
  | { kind: 'none' }
  // `null` is a damaged active policy: the gate must deny, never open
  | { kind: 'policy'; policy: RecordAccessPolicy | null };

const parsePolicyOrDamaged = (rawPolicy: unknown): RecordAccessPolicy | null =>
  isDefined(rawPolicy) ? parseRecordAccessPolicy(rawPolicy) : null;

// One shared reading of the stored state and JSONB pair so the cache and every
// guard agree: a policy is only absent when the lifecycle says it was never
// defined or explicitly cleared AND the JSONB really is empty. Any mismatch or
// damage fails closed.
export const resolveRecordAccessPolicyLifecycle = ({
  recordAccessPolicyState,
  recordAccessPolicy,
}: {
  recordAccessPolicyState?: string | null;
  recordAccessPolicy?: unknown;
}): RecordAccessPolicyLifecycleResolution => {
  if (recordAccessPolicyState === 'active') {
    return {
      kind: 'policy',
      policy: parsePolicyOrDamaged(recordAccessPolicy),
    };
  }

  if (
    recordAccessPolicyState === 'cleared' ||
    recordAccessPolicyState === 'never_defined'
  ) {
    return isDefined(recordAccessPolicy)
      ? { kind: 'policy', policy: null }
      : { kind: 'none' };
  }

  // pre-backfill rows carry no marker yet: their JSONB is still authoritative
  if (!isDefined(recordAccessPolicyState)) {
    return isDefined(recordAccessPolicy)
      ? { kind: 'policy', policy: parsePolicyOrDamaged(recordAccessPolicy) }
      : { kind: 'none' };
  }

  // an unknown marker cannot be trusted to mean open
  return { kind: 'policy', policy: null };
};

// A row is guarded as active when its marker or its stored JSONB says a policy
// is present; dropping such a row could reopen records.
export const isRecordAccessPolicyRowActive = ({
  recordAccessPolicyState,
  recordAccessPolicy,
}: {
  recordAccessPolicyState?: string | null;
  recordAccessPolicy?: unknown;
}): boolean =>
  resolveRecordAccessPolicyLifecycle({
    recordAccessPolicyState,
    recordAccessPolicy,
  }).kind === 'policy';
