import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import {
  buildRecordAccessRoleValue,
  parseRecordAccessRoleIds,
} from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { type JsonValue } from 'type-fest';

import { DEFAULT_ADVANCED_FILTER_DROPDOWN_OFFSET } from '@/object-record/advanced-filter/constants/DefaultAdvancedFilterDropdownOffset';
import { FormMultiSelectFieldInput } from '@/object-record/record-field/ui/form-types/components/FormMultiSelectFieldInput';
import { FormWorkspaceMemberFilterValueInput } from '@/object-record/record-field/ui/form-types/components/FormWorkspaceMemberFilterValueInput';
import { type VariablePickerComponent } from '@/object-record/record-field/ui/form-types/types/VariablePickerComponent';
import { useSettingsAllRoles } from '@/settings/roles/hooks/useSettingsAllRoles';
import { Select } from '@/ui/input/components/Select';

const StyledInput = styled.div`
  align-items: flex-start;
  display: flex;
  flex: 1;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

const StyledValue = styled.div`
  flex: 1;
  min-width: 0;
`;

type RecordAccessWorkspaceMemberOrRoleInputProps = {
  recordFilterId: string;
  value: string;
  onChange: (value: JsonValue) => void;
  VariablePicker: VariablePickerComponent;
};

export const RecordAccessWorkspaceMemberOrRoleInput = ({
  recordFilterId,
  value,
  onChange,
  VariablePicker,
}: RecordAccessWorkspaceMemberOrRoleInputProps) => {
  const roles = useSettingsAllRoles();
  const roleIds = parseRecordAccessRoleIds(value);
  const isRoleMode = roleIds !== undefined;

  // Keep unavailable references visible and removable instead of silently
  // dropping them when a role has been deleted.
  const roleOptions = roles
    .filter((role) => role.canBeAssignedToUsers)
    .map((role) => ({ label: role.label, value: role.id }));
  const availableRoleIds = new Set(roleOptions.map((option) => option.value));

  for (const roleId of roleIds ?? []) {
    if (!availableRoleIds.has(roleId)) {
      roleOptions.push({
        label: `${t`Unavailable`} (${roleId})`,
        value: roleId,
      });
    }
  }

  return (
    <StyledInput>
      <Select<'users' | 'roles'>
        dropdownId={`record-access-value-kind-${recordFilterId}`}
        dropdownOffset={DEFAULT_ADVANCED_FILTER_DROPDOWN_OFFSET}
        options={[
          { label: t`Users`, value: 'users' },
          { label: t`Roles`, value: 'roles' },
        ]}
        value={isRoleMode ? 'roles' : 'users'}
        onChange={(kind) => {
          if (kind === 'roles' && !isRoleMode) {
            onChange(buildRecordAccessRoleValue([]));
          } else if (kind === 'users' && isRoleMode) {
            onChange('');
          }
        }}
      />
      <StyledValue>
        {isRoleMode ? (
          <FormMultiSelectFieldInput
            label=""
            placeholder={t`Roles`}
            defaultValue={roleIds ?? []}
            options={roleOptions}
            onChange={(selected) => {
              if (Array.isArray(selected)) {
                onChange(buildRecordAccessRoleValue(selected));
              }
            }}
            fitDropdownToControl
          />
        ) : (
          <FormWorkspaceMemberFilterValueInput
            label=""
            defaultValue={value}
            onChange={onChange}
            VariablePicker={VariablePicker}
          />
        )}
      </StyledValue>
    </StyledInput>
  );
};
