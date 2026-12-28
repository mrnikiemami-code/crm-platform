import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import {
  buildRecordAccessRoleValue,
  parseRecordAccessRoleIds,
} from 'twenty-shared/utils';

import { FormMultiSelectFieldInput } from '@/object-record/record-field/ui/form-types/components/FormMultiSelectFieldInput';
import { useUpsertRecordFilter } from '@/object-record/record-filter/hooks/useUpsertRecordFilter';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { useSettingsAllRoles } from '@/settings/roles/hooks/useSettingsAllRoles';

const StyledInput = styled.div`
  flex: 3 1 200px;
  min-width: 0;
`;

type RecordAccessResponsibleRoleInputProps = {
  recordFilter: RecordFilter;
};

export const RecordAccessResponsibleRoleInput = ({
  recordFilter,
}: RecordAccessResponsibleRoleInputProps) => {
  const roles = useSettingsAllRoles();
  const { upsertRecordFilter } = useUpsertRecordFilter();
  const selectedRoleIds = parseRecordAccessRoleIds(recordFilter.value) ?? [];
  const options = roles.map((role) => ({ label: role.label, value: role.id }));
  const availableRoleIds = new Set(options.map(({ value }) => value));

  for (const roleId of selectedRoleIds) {
    if (!availableRoleIds.has(roleId)) {
      options.push({ label: `${t`Unavailable`} (${roleId})`, value: roleId });
    }
  }

  return (
    <StyledInput>
      <FormMultiSelectFieldInput
        label=""
        placeholder={t`Responsible role`}
        defaultValue={selectedRoleIds}
        options={options}
        onChange={(selected) => {
          if (Array.isArray(selected)) {
            upsertRecordFilter({
              ...recordFilter,
              value: buildRecordAccessRoleValue(selected),
              displayValue: options
                .filter((option) => selected.includes(option.value))
                .map(({ label }) => label)
                .join(', '),
              rlsDynamicValue: null,
            });
          }
        }}
        fitDropdownToControl
      />
    </StyledInput>
  );
};
