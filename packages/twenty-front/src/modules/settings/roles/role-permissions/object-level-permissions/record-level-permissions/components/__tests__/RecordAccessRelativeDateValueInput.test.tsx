import { useFieldMetadataItemById } from '@/object-metadata/hooks/useFieldMetadataItemById';
import { useObjectMetadataItem } from '@/object-metadata/hooks/useObjectMetadataItem';
import { AdvancedFilterContext } from '@/object-record/advanced-filter/states/context/AdvancedFilterContext';
import { useApplyObjectFilterDropdownFilterValue } from '@/object-record/object-filter-dropdown/hooks/useApplyObjectFilterDropdownFilterValue';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { SettingsRolePermissionsObjectLevelRecordLevelPermissionValueInput } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/components/SettingsRolePermissionsObjectLevelRecordLevelPermissionValueInput';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FieldMetadataType, ViewFilterOperand } from 'twenty-shared/types';
import { getMockObjectMetadataItemOrThrow } from '~/testing/utils/getMockObjectMetadataItemOrThrow';

jest.mock(
  '@/object-record/record-field/ui/form-types/components/FormRecordRichTextFieldInput',
  () => ({ FormRecordRichTextFieldInput: () => null }),
);

jest.mock('@/object-metadata/hooks/useFieldMetadataItemById');
jest.mock('@/object-metadata/hooks/useObjectMetadataItem');
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue');
jest.mock(
  '@/object-record/object-filter-dropdown/hooks/useUpsertObjectFilterDropdownCurrentFilter',
  () => ({
    useUpsertObjectFilterDropdownCurrentFilter: () => ({
      upsertObjectFilterDropdownCurrentFilter: jest.fn(),
    }),
  }),
);
jest.mock(
  '@/object-record/object-filter-dropdown/hooks/useApplyObjectFilterDropdownFilterValue',
);
jest.mock(
  '@/object-record/record-filter/hooks/useGetRelativeDateFilterWithUserTimezone',
  () => ({
    useGetRelativeDateFilterWithUserTimezone: () => ({
      getRelativeDateFilterWithUserTimezone: (value: object) => ({
        ...value,
        timezone: 'UTC',
        firstDayOfTheWeek: 'MONDAY',
      }),
    }),
  }),
);

it.each([FieldMetadataType.DATE, FieldMetadataType.DATE_TIME] as const)(
  'shows the relative date controls and updates the filter value for %s',
  async (fieldType) => {
    const user = userEvent.setup();
    const recordFilter: RecordFilter = {
      id: 'rule',
      fieldMetadataId: 'date-field',
      label: 'Date',
      displayValue: '',
      operand: ViewFilterOperand.IS_RELATIVE,
      type: fieldType,
      value: 'NEXT_2_DAY;;UTC;;MONDAY;;',
    };
    jest.mocked(useAtomComponentStateValue).mockReturnValue([recordFilter]);
    jest.mocked(useFieldMetadataItemById).mockReturnValue({
      fieldMetadataItem: { id: 'date-field', name: 'date', type: fieldType },
    } as ReturnType<typeof useFieldMetadataItemById>);
    const objectMetadataItem = getMockObjectMetadataItemOrThrow('task');
    jest.mocked(useObjectMetadataItem).mockReturnValue({
      objectMetadataItem: getMockObjectMetadataItemOrThrow('workspaceMember'),
    } as ReturnType<typeof useObjectMetadataItem>);
    const applyValue = jest.fn();
    jest.mocked(useApplyObjectFilterDropdownFilterValue).mockReturnValue({
      applyObjectFilterDropdownFilterValue: applyValue,
    });

    render(
      <AdvancedFilterContext.Provider value={{ objectMetadataItem }}>
        <SettingsRolePermissionsObjectLevelRecordLevelPermissionValueInput
          recordFilterId={recordFilter.id}
        />
      </AdvancedFilterContext.Provider>,
    );

    const amountInput = screen.getByRole('textbox');
    expect(amountInput).toHaveValue('2');

    await user.clear(amountInput);
    await user.type(amountInput, '3');

    expect(applyValue).toHaveBeenLastCalledWith('NEXT_3_DAY;;UTC;;MONDAY;;');
  },
);
