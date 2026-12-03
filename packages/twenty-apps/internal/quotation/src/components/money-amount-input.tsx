import { DecimalFieldInput, type DecimalFieldInputProps } from 'src/components/decimal-field-input';

export const MoneyAmountInput = (props: Omit<DecimalFieldInputProps, 'kind'>) => (
  <DecimalFieldInput {...props} kind="money" />
);
