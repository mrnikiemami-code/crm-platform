import { DecimalFieldInput, type DecimalFieldInputProps } from 'src/components/decimal-field-input';

type PersianPlainNumberInputProps = Omit<DecimalFieldInputProps, 'kind'> & {
  kind?: 'quantity' | 'rate';
};

export const PersianPlainNumberInput = ({
  kind = 'quantity',
  ...props
}: PersianPlainNumberInputProps) => (
  <DecimalFieldInput {...props} kind={kind} />
);
