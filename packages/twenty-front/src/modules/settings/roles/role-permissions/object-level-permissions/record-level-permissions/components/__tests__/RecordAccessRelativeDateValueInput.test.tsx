import { useFieldMetadataItemById } from '@/object-metadata/hooks/useFieldMetadataItemById';
import { useObjectMetadataItem } from '@/object-metadata/hooks/useObjectMetadataItem';
import { AdvancedFilterContext } from '@/object-record/advanced-filter/states/context/AdvancedFilterContext';
import { useApplyObjectFilterDropdownFilterValue } from '@/object-record/object-filter-dropdown/hooks/useApplyObjectFilterDropdownFilterValue';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { SettingsRolePermissionsObjectLevelRecordLevelPermissionValueInput } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/components/SettingsRolePermissionsObjectLevelRecordLevelPermissionValueInput';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FieldMetadataType, ViewFilterOperand } from 'twenty-shared/types';
import { messages as persianMessages } from '~/locales/generated/fa-IR';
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

beforeAll(() => {
  i18n.loadAndActivate({ locale: 'fa-IR', messages: persianMessages });
});

afterAll(() => {
  i18n.activate('en');
});

it.each([FieldMetadataType.DATE, FieldMetadataType.DATE_TIME] as const)(
  'renders Persian relative date controls and accepts Persian digits for %s',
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
      <I18nProvider i18n={i18n}>
        <AdvancedFilterContext.Provider value={{ objectMetadataItem }}>
          <SettingsRolePermissionsObjectLevelRecordLevelPermissionValueInput
            recordFilterId={recordFilter.id}
          />
        </AdvancedFilterContext.Provider>
      </I18nProvider>,
    );

    expect(screen.getByRole('button', { name: 'بعدی' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'روز' })).toBeVisible();
    const amountInput = screen.getByRole('textbox');
    expect(amountInput).toHaveValue('2');

    await user.clear(amountInput);
    await user.type(amountInput, '۳');

    expect(applyValue).toHaveBeenLastCalledWith('NEXT_3_DAY;;UTC;;MONDAY;;');
  },
);
