import {
  buildRecordAccessRoleValue,
  parseRecordAccessRoleIds,
} from '@/utils/filter/utils/recordAccessRoleValue';

const FIRST = 'a0000000-0000-4000-8000-000000000001';
const SECOND = 'a0000000-0000-4000-8000-000000000002';

describe('record access role value', () => {
  it('round-trips distinct roles without creating a legacy relation value', () => {
    const value = buildRecordAccessRoleValue([FIRST, SECOND, FIRST]);

    expect(JSON.parse(value)).toEqual({ recordAccessRoleIds: [FIRST, SECOND] });
    expect(parseRecordAccessRoleIds(value)).toEqual([FIRST, SECOND]);
    expect(parseRecordAccessRoleIds({ recordAccessRoleIds: [FIRST] })).toEqual([
      FIRST,
    ]);
  });

  it('does not reinterpret legacy static or dynamic member values', () => {
    expect(parseRecordAccessRoleIds(FIRST)).toBeUndefined();
    expect(parseRecordAccessRoleIds([FIRST])).toBeUndefined();
    expect(
      parseRecordAccessRoleIds({
        selectedRecordIds: [FIRST],
        isCurrentWorkspaceMemberSelected: true,
      }),
    ).toBeUndefined();
    expect(parseRecordAccessRoleIds('normal text')).toBeUndefined();
  });

  it('distinguishes an empty selection and rejects malformed or ambiguous role values', () => {
    expect(parseRecordAccessRoleIds(buildRecordAccessRoleValue([]))).toEqual(
      [],
    );
    expect(
      parseRecordAccessRoleIds({ recordAccessRoleIds: ['not-a-uuid'] }),
    ).toBeNull();
    expect(
      parseRecordAccessRoleIds({
        recordAccessRoleIds: [FIRST],
        selectedRecordIds: [SECOND],
      }),
    ).toBeNull();
    expect(parseRecordAccessRoleIds({ recordAccessRoleIds: FIRST })).toBeNull();
  });
});
