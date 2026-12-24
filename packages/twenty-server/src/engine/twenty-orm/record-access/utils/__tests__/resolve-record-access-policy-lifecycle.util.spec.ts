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

  it.each([null, VALID_POLICY, { version: 99 }])(
    'fails closed on a stored row without an initialized marker (%j)',
    (recordAccessPolicy) => {
      for (const recordAccessPolicyState of [undefined, null]) {
        const row = { recordAccessPolicyState, recordAccessPolicy };

        expect(resolveRecordAccessPolicyLifecycle(row)).toEqual({
          kind: 'policy',
          policy: null,
        });
        expect(isRecordAccessPolicyRowActive(row)).toBe(true);
      }
    },
  );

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
