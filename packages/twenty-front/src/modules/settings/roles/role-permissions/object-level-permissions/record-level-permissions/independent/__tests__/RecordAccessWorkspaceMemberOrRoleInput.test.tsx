import { act, render } from '@testing-library/react';
import {
  buildRecordAccessRoleValue,
  parseRecordAccessRoleIds,
} from 'twenty-shared/utils';

import { FormMultiSelectFieldInput } from '@/object-record/record-field/ui/form-types/components/FormMultiSelectFieldInput';
import { FormWorkspaceMemberFilterValueInput } from '@/object-record/record-field/ui/form-types/components/FormWorkspaceMemberFilterValueInput';
import { useSettingsAllRoles } from '@/settings/roles/hooks/useSettingsAllRoles';
import { RecordAccessWorkspaceMemberOrRoleInput } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/RecordAccessWorkspaceMemberOrRoleInput';
import { Select } from '@/ui/input/components/Select';

jest.mock('@/settings/roles/hooks/useSettingsAllRoles', () => ({
  useSettingsAllRoles: jest.fn(),
}));
jest.mock('@/ui/input/components/Select', () => ({
  Select: jest.fn(() => null),
}));
jest.mock(
  '@/object-record/record-field/ui/form-types/components/FormMultiSelectFieldInput',
  () => ({ FormMultiSelectFieldInput: jest.fn(() => null) }),
);
jest.mock(
  '@/object-record/record-field/ui/form-types/components/FormWorkspaceMemberFilterValueInput',
  () => ({ FormWorkspaceMemberFilterValueInput: jest.fn(() => null) }),
);

const FIRST_ROLE = 'a0000000-0000-4000-8000-000000000001';
const SECOND_ROLE = 'a0000000-0000-4000-8000-000000000002';

it('switches between the existing member picker and persistent multi-role values', () => {
  jest.mocked(useSettingsAllRoles).mockReturnValue([
    { id: FIRST_ROLE, label: 'Team 1', canBeAssignedToUsers: true },
    { id: SECOND_ROLE, label: 'Team 2', canBeAssignedToUsers: true },
  ] as ReturnType<typeof useSettingsAllRoles>);
  const onChange = jest.fn();
  const renderVariablePicker = () => null;
  const element = (value: string) => (
    <RecordAccessWorkspaceMemberOrRoleInput
      recordFilterId="test"
      value={value}
      onChange={onChange}
      VariablePicker={renderVariablePicker}
    />
  );
  const { rerender } = render(element(''));

  expect(FormWorkspaceMemberFilterValueInput).toHaveBeenCalled();
  expect(FormMultiSelectFieldInput).not.toHaveBeenCalled();

  act(() => jest.mocked(Select).mock.calls[0][0].onChange?.('roles'));
  expect(onChange).toHaveBeenLastCalledWith(buildRecordAccessRoleValue([]));
  rerender(element(buildRecordAccessRoleValue([])));

  const picker = jest.mocked(FormMultiSelectFieldInput).mock.calls.at(-1)?.[0];

  expect(picker?.options).toEqual([
    { label: 'Team 1', value: FIRST_ROLE },
    { label: 'Team 2', value: SECOND_ROLE },
  ]);
  act(() => picker?.onChange([FIRST_ROLE, SECOND_ROLE]));
  const value = onChange.mock.calls.at(-1)?.[0];

  expect(parseRecordAccessRoleIds(value)).toEqual([FIRST_ROLE, SECOND_ROLE]);
  rerender(element(value));
  expect(
    jest.mocked(FormMultiSelectFieldInput).mock.calls.at(-1)?.[0].defaultValue,
  ).toEqual([FIRST_ROLE, SECOND_ROLE]);

  act(() => jest.mocked(Select).mock.calls.at(-1)?.[0].onChange?.('users'));
  expect(onChange).toHaveBeenLastCalledWith('');
  rerender(element(''));
  expect(
    jest.mocked(FormWorkspaceMemberFilterValueInput).mock.calls.at(-1)?.[0]
      .defaultValue,
  ).toBe('');
});
