import { FieldInputEventContext } from '@/object-record/record-field/ui/contexts/FieldInputEventContext';
import { useTextField } from '@/object-record/record-field/ui/meta-types/hooks/useTextField';
import {
  useFinancialInputLocale,
  WorkspaceCurrencySelect,
} from '@/object-record/record-field/ui/form-types/components/FinancialRecordFieldInputs';
import {
  asciiAmountText,
  type FinancialTextFieldKind,
  formatExactAmountInput,
  localizeAmountDigits,
  parseExactAmountInput,
} from '@/object-record/record-field/ui/utils/financialTextField';
import { RecordFieldComponentInstanceContext } from '@/object-record/record-field/ui/states/contexts/RecordFieldComponentInstanceContext';
import { FieldInputContainer } from '@/ui/field/input/components/FieldInputContainer';
import { TextInput } from '@/ui/field/input/components/TextInput';
import { useAvailableComponentInstanceIdOrThrow } from '@/ui/utilities/state/component-state/hooks/useAvailableComponentInstanceIdOrThrow';
import { t } from '@lingui/core/macro';
import { useContext, useState } from 'react';
import { useToast } from 'twenty-ui/primitives/feedback';

const ExactAmountInlineInput = ({ required }: { required: boolean }) => {
  const { fieldDefinition, fieldValue, draftValue, setDraftValue } = useTextField();
  const { onEnter, onEscape, onClickOutside, onTab, onShiftTab } = useContext(FieldInputEventContext);
  const { enqueueToast } = useToast();
  const locale = useFinancialInputLocale();
  const instanceId = useAvailableComponentInstanceIdOrThrow(RecordFieldComponentInstanceContext);
  const [text, setText] = useState(() =>
    // The focused editor starts ungrouped so inserting/deleting a digit
    // cannot leave stale group separators; the native display stays grouped.
    formatExactAmountInput(String(draftValue ?? fieldValue ?? ''), locale, false),
  );

  const argsFor = (raw: string) => {
    const parsed = parseExactAmountInput(raw, required);
    if (!parsed.valid) {
      enqueueToast({ variant: 'error', children: t`مبلغ معتبر با حداکثر شش رقم اعشار وارد کنید.` });
      return { skipPersist: true };
    }
    return { newValue: parsed.value, skipPersist: false };
  };

  return (
    <FieldInputContainer>
      <TextInput
        instanceId={instanceId}
        placeholder={fieldDefinition.metadata.placeHolder}
        autoFocus
        copyButton={false}
        value={text}
        onChange={(value) => {
          const next = localizeAmountDigits(asciiAmountText(value), locale);
          setText(next);
          setDraftValue(next);
        }}
        onEnter={(value) => onEnter?.(argsFor(value))}
        onEscape={() => onEscape?.({ skipPersist: true })}
        onTab={(value) => onTab?.(argsFor(value))}
        onShiftTab={(value) => onShiftTab?.(argsFor(value))}
        onClickOutside={(event, value) => onClickOutside?.({ ...argsFor(value), event })}
      />
    </FieldInputContainer>
  );
};

const CurrencyInlineInput = () => {
  const { fieldDefinition, fieldValue } = useTextField();
  const { onSubmit } = useContext(FieldInputEventContext);

  return (
    <FieldInputContainer>
      <WorkspaceCurrencySelect
        label={fieldDefinition.label}
        value={fieldValue}
        onChange={(code) => {
          if (code && code !== fieldValue) onSubmit?.({ newValue: code });
        }}
      />
    </FieldInputContainer>
  );
};

export const FinancialTextFieldInput = ({ kind }: { kind: FinancialTextFieldKind }) =>
  kind === 'currency'
    ? <CurrencyInlineInput />
    : <ExactAmountInlineInput required={kind === 'amount-required'} />;
