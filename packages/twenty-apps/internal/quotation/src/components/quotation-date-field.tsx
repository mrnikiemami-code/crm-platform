type Props = {
  label: string;
  value: string;
  disabled: boolean;
  onValueChange: (value: string) => void;
};

// Use the existing allowlisted native-control bridge. A reloaded date mounts
// with fresh initial host props rather than relying on a mutable remote title.
export const QuotationDateField = ({ label, value, disabled, onValueChange }: Props) => (
  <div
    key={JSON.stringify([value, disabled])}
    className="twenty-native-quotation-date"
    title={JSON.stringify({ value, disabled })}
    aria-label={label}
    onClick={(event) => {
      const next = (event.target as unknown as { value?: string }).value;
      if (typeof next === 'string' && (next === '' || /^\d{4}-\d{2}-\d{2}$/.test(next))) {
        onValueChange(next);
      }
    }}
  />
);
