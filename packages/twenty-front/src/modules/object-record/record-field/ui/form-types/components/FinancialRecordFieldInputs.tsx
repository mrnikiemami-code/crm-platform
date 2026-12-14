import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { FormFieldInputInnerContainer } from '@/object-record/record-field/ui/form-types/components/FormFieldInputInnerContainer';
import { FormFieldInputRowContainer } from '@/object-record/record-field/ui/form-types/components/FormFieldInputRowContainer';
import {
  asciiAmountText,
  formatExactAmountInput,
  localizeAmountDigits,
  parseExactAmountInput,
} from '@/object-record/record-field/ui/utils/financialTextField';
import { StyledTextInput } from '@/ui/field/input/components/TextInput';
import { FormFieldInputContainer } from '@/ui/input/components/FormFieldInputContainer';
import { Select } from '@/ui/input/components/Select';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { t } from '@lingui/core/macro';
import { useEffect, useId, useState } from 'react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { Field } from 'twenty-ui/primitives/input';

export const useFinancialInputLocale = () =>
  useAtomStateValue(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;

type ExactAmountFieldProps = {
  label: string;
  value: string;
  required: boolean;
  onChange: (value: string | null) => void;
  onError?: (error: string | undefined) => void;
};

export const ExactAmountFormField = ({
  label, value, required, onChange, onError,
}: ExactAmountFieldProps) => {
  const id = useId();
  const locale = useFinancialInputLocale();
  const [text, setText] = useState(() => formatExactAmountInput(value, locale));
  const parsed = parseExactAmountInput(text, required);
  const error = parsed.valid ? undefined : t`مبلغ معتبر با حداکثر شش رقم اعشار وارد کنید.`;

  useEffect(() => {
    onError?.(error);
  }, [error, onError]);

  return (
    <FormFieldInputContainer>
      <Field.Label htmlFor={id}>{label}</Field.Label>
      <FormFieldInputRowContainer>
        <FormFieldInputInnerContainer formFieldInputInstanceId={id} hasRightElement={false}>
          <StyledTextInput
            id={id}
            inputMode="decimal"
            autoComplete="off"
            dir="ltr"
            value={text}
            aria-invalid={Boolean(error)}
            onFocus={() => setText(formatExactAmountInput(text, locale, false))}
            onBlur={() => setText(formatExactAmountInput(text, locale))}
            onChange={(event) => {
              const nextText = localizeAmountDigits(asciiAmountText(event.target.value), locale);
              const next = parseExactAmountInput(nextText, required);
              setText(nextText);
              // Preserve an invalid draft instead of accidentally submitting the
              // previous valid value. The creation form also blocks its submission.
              onChange(next.valid ? next.value : nextText);
              onError?.(next.valid ? undefined : t`مبلغ معتبر با حداکثر شش رقم اعشار وارد کنید.`);
            }}
          />
        </FormFieldInputInnerContainer>
      </FormFieldInputRowContainer>
      {error && <Field.Error match>{error}</Field.Error>}
    </FormFieldInputContainer>
  );
};

type CurrencySelectProps = {
  label: string;
  value: string;
  selectDefault?: boolean;
  onChange: (code: string) => void;
  onError?: (error: string | undefined) => void;
};

// Only this component reads the authoritative, permission-scoped workspace catalog.
// The stable code remains the stored value; labels are never persisted as codes.
const ActiveWorkspaceCurrencySelect = ({
  label, value, selectDefault = false, onChange, onError,
}: CurrencySelectProps) => {
  const id = useId();
  const { records, loading, error: queryError, pageInfo } = useFindManyRecords({
    objectNameSingular: 'quotationCurrency',
    filter: { isActive: { eq: true } },
    recordGqlFields: { id: true, code: true, name: true, isActive: true, isDefault: true },
    fetchPolicy: 'network-only',
    limit: 250,
  });
  const active = records.filter(
    (record) => record.isActive === true && typeof record.code === 'string' &&
      /^[A-Z]{3}$/.test(record.code) && typeof record.name === 'string' && record.name.trim() !== '',
  );
  const unique = active.filter(
    (record) => active.filter((other) => other.code === record.code).length === 1,
  );
  const options = unique.map((record) => ({
    value: String(record.code),
    label: String(record.name),
    searchKeywords: String(record.code),
  }));
  const unavailable = Boolean(queryError) || pageInfo?.hasNextPage === true;
  const defaultRows = unique.filter((record) => record.isDefault === true);
  const defaultCode = defaultRows.length === 1 ? String(defaultRows[0].code) : undefined;
  const selected = options.some((option) => option.value === value);
  const error = loading
    ? t`در حال دریافت ارزهای فعال…`
    : unavailable || options.length === 0
      ? t`فهرست کامل ارزهای فعال در دسترس نیست.`
      : !selected
        ? t`یک ارز فعال انتخاب کنید.`
        : undefined;

  useEffect(() => {
    if (selectDefault && !value && !loading && !unavailable && defaultCode) {
      onChange(defaultCode);
    }
  }, [defaultCode, loading, onChange, selectDefault, unavailable, value]);

  useEffect(() => {
    onError?.(error);
  }, [error, onError]);

  return (
    <FormFieldInputContainer>
      <Select
        label={label}
        dropdownId={id}
        fullWidth
        withSearchInput
        value={selected ? value : ''}
        emptyOption={{ value: '', label: t`انتخاب ارز` }}
        options={unavailable || loading ? [] : options}
        disabled={unavailable || loading || options.length === 0}
        onChange={onChange}
      />
      {error && <Field.Description>{error}</Field.Description>}
    </FormFieldInputContainer>
  );
};

const MissingCurrencyCatalog = ({ onError }: Pick<CurrencySelectProps, 'onError'>) => {
  const error = t`فهرست ارزهای فضای کاری در دسترس نیست.`;
  useEffect(() => {
    onError?.(error);
  }, [error, onError]);
  return <Field.Error match>{error}</Field.Error>;
};

export const WorkspaceCurrencySelect = (props: CurrencySelectProps) => {
  const { objectMetadataItems } = useObjectMetadataItems();
  return objectMetadataItems.some((object) => object.nameSingular === 'quotationCurrency')
    ? <ActiveWorkspaceCurrencySelect {...props} />
    : <MissingCurrencyCatalog onError={props.onError} />;
};
