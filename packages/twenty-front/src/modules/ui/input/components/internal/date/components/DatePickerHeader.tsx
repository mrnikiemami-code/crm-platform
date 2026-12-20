import { t } from '@lingui/core/macro';
import { styled } from '@linaria/react';

import { Select } from '@/ui/input/components/Select';

import { useDateTimeFormat } from '@/localization/hooks/useDateTimeFormat';
import { getPersianMonthSelectOptions } from '@/localization/utils/jalali/getPersianMonthSelectOptions';
import { DatePickerInput } from '@/ui/input/components/internal/date/components/DatePickerInput';
import { DATE_PICKER_NAVIGATION_BUTTON_CLASS_NAME } from '@/ui/input/components/internal/date/styles/DatePickerNavigationButtonClassName';
import { getJalaliYearSelectOptions } from '@/ui/input/components/internal/date/utils/getJalaliYearSelectOptions';
import { getMonthSelectOptions } from '@/ui/input/components/internal/date/utils/getMonthSelectOptions';
import { ClickOutsideListenerContext } from '@/ui/utilities/pointer-event/contexts/ClickOutsideListenerContext';
import { IconChevronLeft, IconChevronRight } from 'twenty-ui/icon';
import { LightIconButton } from 'twenty-ui/components';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { Temporal } from 'temporal-polyfill';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { isDefined } from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const MONTH_AND_YEAR_DROPDOWN_MONTH_SELECT_ID =
  'date-picker-month-and-year-dropdown-month-select';
const MONTH_AND_YEAR_DROPDOWN_YEAR_SELECT_ID =
  'date-picker-month-and-year-dropdown-year-select';
const YEARS_SELECT_OPTIONS = Array.from(
  { length: 200 },
  (_, i) => new Date().getFullYear() + 50 - i,
).map((year) => ({ label: year.toString(), value: year }));

const StyledCustomDatePickerHeader = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[1]};
  justify-content: flex-end;
  padding-left: ${themeCssVariables.spacing[2]};
  padding-right: ${themeCssVariables.spacing[2]};

  padding-top: ${themeCssVariables.spacing[2]};
`;

type DatePickerHeaderProps = {
  date: string | null;
  onChange?: (date: string | null) => void;
  onChangeMonth: (month: number) => void;
  onChangeYear: (year: number) => void;
  onAddMonth: () => void;
  onSubtractMonth: () => void;
  prevMonthButtonDisabled: boolean;
  nextMonthButtonDisabled: boolean;
  hideInput?: boolean;
  nativeSelects?: boolean;
};

export const DatePickerHeader = ({
  date,
  onChange,
  onChangeMonth,
  onChangeYear,
  onAddMonth,
  onSubtractMonth,
  prevMonthButtonDisabled,
  nextMonthButtonDisabled,
  hideInput = false,
  nativeSelects = false,
}: DatePickerHeaderProps) => {
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const userLocale = currentWorkspaceMember?.locale ?? SOURCE_LOCALE;
  const { calendar } = useDateTimeFormat();
  const isPersianCalendar = calendar === 'persian';

  const dateParsed = isDefined(date)
    ? Temporal.PlainDate.from(date).withCalendar(
        isPersianCalendar ? 'persian' : 'iso8601',
      )
    : null;

  const monthOptions = isPersianCalendar
    ? getPersianMonthSelectOptions(userLocale)
    : getMonthSelectOptions(userLocale);
  const yearOptions = isPersianCalendar ? getJalaliYearSelectOptions() : YEARS_SELECT_OPTIONS;

  return (
    <>
      {!hideInput && <DatePickerInput date={date} onChange={onChange} />}
      <StyledCustomDatePickerHeader>
        {nativeSelects ? (
          <>
            <select aria-label="ماه" value={dateParsed?.month ?? ''}
              onChange={event => onChangeMonth(Number(event.target.value))}
              style={{ minWidth: 88, padding: 4, color: 'inherit', background: themeCssVariables.background.primary, border: '1px solid ' + themeCssVariables.border.color.medium, borderRadius: 6 }}>
              {monthOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <select aria-label="سال" value={dateParsed?.year ?? ''}
              onChange={event => onChangeYear(Number(event.target.value))}
              style={{ minWidth: 72, padding: 4, color: 'inherit', background: themeCssVariables.background.primary, border: '1px solid ' + themeCssVariables.border.color.medium, borderRadius: 6 }}>
              {yearOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </>
        ) : (
          <>
            <ClickOutsideListenerContext.Provider
              value={{
                excludedClickOutsideId: MONTH_AND_YEAR_DROPDOWN_MONTH_SELECT_ID,
              }}
            >
              <Select
                dropdownId={MONTH_AND_YEAR_DROPDOWN_MONTH_SELECT_ID}
                options={monthOptions}
                onChange={onChangeMonth}
                value={dateParsed?.month}
                fullWidth
              />
            </ClickOutsideListenerContext.Provider>
            <ClickOutsideListenerContext.Provider
              value={{
                excludedClickOutsideId: MONTH_AND_YEAR_DROPDOWN_YEAR_SELECT_ID,
              }}
            >
              <Select
                dropdownId={MONTH_AND_YEAR_DROPDOWN_YEAR_SELECT_ID}
                onChange={onChangeYear}
                value={dateParsed?.year}
                options={yearOptions}
                fullWidth
              />
            </ClickOutsideListenerContext.Provider>
          </>
        )}
        <LightIconButton
          className={DATE_PICKER_NAVIGATION_BUTTON_CLASS_NAME}
          onClick={onSubtractMonth}
          size="md"
          disabled={prevMonthButtonDisabled}
          aria-label={t`Previous`}
        >
          <IconChevronLeft />
        </LightIconButton>
        <LightIconButton
          className={DATE_PICKER_NAVIGATION_BUTTON_CLASS_NAME}
          onClick={onAddMonth}
          size="md"
          disabled={nextMonthButtonDisabled}
          aria-label={t`Next`}
        >
          <IconChevronRight />
        </LightIconButton>
      </StyledCustomDatePickerHeader>
    </>
  );
};
