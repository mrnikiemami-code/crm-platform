import { parseRecordAccessPolicy } from '@/utils/record-access/parseRecordAccessPolicy';
import { resolveRecordAccessScope } from '@/utils/record-access/resolveRecordAccessScope';

const OWNER_FIELD = '0b0ef5a5-7a6f-4b8e-9a43-2d5bdcb8a001';
const COMPANY_FIELD = '0b0ef5a5-7a6f-4b8e-9a43-2d5bdcb8a002';

const ownerRuleSet = {
  match: 'any',
  rules: [
    { kind: 'member', path: [{ fieldUniversalIdentifier: OWNER_FIELD }] },
  ],
} as const;

describe('parseRecordAccessPolicy', () => {
  it('accepts a complete policy with independent operations', () => {
    const policy = parseRecordAccessPolicy({
      version: 1,
      read: ownerRuleSet,
      create: 'all',
      update: { before: 'same-as-read', after: 'all' },
      delete: {
        match: 'all',
        rules: [
          { kind: 'creator' },
          {
            kind: 'inherit',
            path: [{ fieldUniversalIdentifier: COMPANY_FIELD }],
            requireParentWritable: true,
          },
        ],
      },
    });

    expect(policy).not.toBeNull();
    expect(resolveRecordAccessScope(policy!, 'create')).toBe('all');
    expect(resolveRecordAccessScope(policy!, 'update-before')).toEqual(
      ownerRuleSet,
    );
    expect(resolveRecordAccessScope(policy!, 'update-after')).toBe('all');
    expect(resolveRecordAccessScope(policy!, 'restore')).toEqual(ownerRuleSet);
    expect(resolveRecordAccessScope(policy!, 'destroy')).toEqual(ownerRuleSet);
  });

  it('makes update.after follow update.before by default', () => {
    const policy = parseRecordAccessPolicy({
      version: 1,
      read: 'all',
      update: { before: ownerRuleSet },
    });

    expect(resolveRecordAccessScope(policy!, 'update-after')).toEqual(
      ownerRuleSet,
    );
  });

  it.each([
    ['not an object', 'all'],
    ['unknown version', { version: 2, read: 'all' }],
    ['missing read', { version: 1 }],
    ['unknown key', { version: 1, read: 'all', write: 'all' }],
    ['empty rule set', { version: 1, read: { match: 'any', rules: [] } }],
    [
      'unknown rule kind',
      { version: 1, read: { match: 'any', rules: [{ kind: 'owner' }] } },
    ],
    [
      'non uuid field reference',
      {
        version: 1,
        read: {
          match: 'any',
          rules: [
            { kind: 'member', path: [{ fieldUniversalIdentifier: 'owner' }] },
          ],
        },
      },
    ],
    [
      'inherit without a path',
      {
        version: 1,
        read: { match: 'any', rules: [{ kind: 'inherit', path: [] }] },
      },
    ],
    [
      'unknown match',
      { version: 1, read: { match: 'some', rules: [{ kind: 'creator' }] } },
    ],
  ])('rejects %s', (_, value) => {
    expect(parseRecordAccessPolicy(value)).toBeNull();
  });
});
