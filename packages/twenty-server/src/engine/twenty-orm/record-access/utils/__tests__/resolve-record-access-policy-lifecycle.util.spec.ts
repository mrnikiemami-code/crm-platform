import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { type RecordAccessPolicy } from 'twenty-shared/types';

import {
  getRecordAccessPolicyState,
  isRecordAccessPolicyRowActive,
  resolveRecordAccessPolicyLifecycle,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-policy-lifecycle.util';

const VALID_POLICY: RecordAccessPolicy = {
  version: 1,
  read: {
    match: 'any',
    rules: [
      {
        kind: 'member',
        path: [
          {
            fieldUniversalIdentifier:
              STANDARD_OBJECTS.opportunity.fields.owner.universalIdentifier,
          },
        ],
      },
    ],
  },
};

describe('getRecordAccessPolicyState', () => {
  it('distinguishes omitted, cleared and active policies on creation and update', () => {
    expect(getRecordAccessPolicyState(undefined)).toBe('never_defined');
    expect(getRecordAccessPolicyState(null)).toBe('cleared');
    expect(getRecordAccessPolicyState(VALID_POLICY)).toBe('active');
    for (const state of ['never_defined', 'active', 'cleared', null] as const) {
      expect(getRecordAccessPolicyState(undefined, state)).toBe(state);
      expect(getRecordAccessPolicyState(null, state)).toBe('cleared');
      expect(getRecordAccessPolicyState(VALID_POLICY, state)).toBe('active');
    }
  });
});

describe('resolveRecordAccessPolicyLifecycle', () => {
  it('keeps native open behaviour when policy was never defined', () => {
    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: 'never_defined',
        recordAccessPolicy: null,
      }),
    ).toEqual({ kind: 'none' });
  });

  it('keeps native open behaviour when policy was explicitly cleared', () => {
    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: 'cleared',
        recordAccessPolicy: null,
      }),
    ).toEqual({ kind: 'none' });
  });

  it('enforces a valid active policy', () => {
    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: 'active',
        recordAccessPolicy: VALID_POLICY,
      }),
    ).toEqual({ kind: 'policy', policy: VALID_POLICY });
  });

  it('fails closed when an active policy is null or damaged', () => {
    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: 'active',
        recordAccessPolicy: null,
      }),
    ).toEqual({ kind: 'policy', policy: null });

    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: 'active',
        recordAccessPolicy: { version: 99, read: 'everything' },
      }),
    ).toEqual({ kind: 'policy', policy: null });
  });

  it('fails closed on inconsistent state and JSONB pairs', () => {
    for (const recordAccessPolicyState of ['cleared', 'never_defined']) {
      expect(
        resolveRecordAccessPolicyLifecycle({
          recordAccessPolicyState,
          recordAccessPolicy: VALID_POLICY,
        }),
      ).toEqual({ kind: 'policy', policy: null });
    }

    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: 'unknown_state',
        recordAccessPolicy: null,
      }),
    ).toEqual({ kind: 'policy', policy: null });
  });

  it('treats pre-backfill rows without a state marker from their stored JSONB', () => {
    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: null,
        recordAccessPolicy: VALID_POLICY,
      }),
    ).toEqual({ kind: 'policy', policy: VALID_POLICY });

    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: undefined,
        recordAccessPolicy: null,
      }),
    ).toEqual({ kind: 'none' });

    expect(
      resolveRecordAccessPolicyLifecycle({
        recordAccessPolicyState: null,
        recordAccessPolicy: { version: 99 },
      }),
    ).toEqual({ kind: 'policy', policy: null });
  });

  it('guards rows as active whenever they carry a policy or fail-closed state', () => {
    expect(
      isRecordAccessPolicyRowActive({
        recordAccessPolicyState: 'active',
        recordAccessPolicy: VALID_POLICY,
      }),
    ).toBe(true);
    expect(
      isRecordAccessPolicyRowActive({
        recordAccessPolicyState: 'cleared',
        recordAccessPolicy: null,
      }),
    ).toBe(false);
    expect(
      isRecordAccessPolicyRowActive({
        recordAccessPolicyState: 'never_defined',
        recordAccessPolicy: null,
      }),
    ).toBe(false);
    expect(
      isRecordAccessPolicyRowActive({
        recordAccessPolicyState: 'active',
        recordAccessPolicy: null,
      }),
    ).toBe(true);
    expect(
      isRecordAccessPolicyRowActive({
        recordAccessPolicyState: 'cleared',
        recordAccessPolicy: VALID_POLICY,
      }),
    ).toBe(true);
  });
});
