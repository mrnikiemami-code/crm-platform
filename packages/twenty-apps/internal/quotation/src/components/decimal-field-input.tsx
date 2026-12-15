import { type CSSProperties, type KeyboardEvent } from 'react';

import {
  completeDecimalFieldText,
  DECIMAL_SEPARATOR,
  formatAsciiCompactForPeopleInput,
  toPersianDigits,
  toAsciiDigits,
  type DecimalFieldKind,
} from 'src/domain/money/money-input-text';

export type DecimalFieldInputProps = {
  kind: DecimalFieldKind;
  value: string;
  onValueChange: (next: string) => void;
  style?: CSSProperties;
  className?: string;
  readOnly?: boolean;
  'aria-label'?: string;
};

// No delayed cleanup, digit salvage or precision truncation. While editing the
// raw text is the state and the exact plan refuses malformed figures. Only a
// complete value may be formatted, on blur, without changing its meaning.
export const DecimalFieldInput = ({
  kind, value, onValueChange, style, className, readOnly = false, 'aria-label': ariaLabel,
}: DecimalFieldInputProps) => {
  const invalid = value.trim() !== '' && !completeDecimalFieldText(value, kind).ok;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.nativeEvent?.isComposing &&
        event.key.length === 1 && /\p{L}/u.test(event.key) && !/^[eE]$/.test(event.key)) {
      // Best effort for direct React use; the host cancels the native event.
      event.preventDefault();
    }
  };

  return (
    <input
      type="text"
      data-decimal-input={kind}
      dir="ltr"
      style={{
        direction: 'ltr',
        textAlign: 'right',
        ...style,
        // Always present: React drops a colour that appears and disappears next
        // to the `border` shorthand the form passes in.
        borderColor: invalid ? 'var(--t-color-red9, #dc2626)' : 'var(--qd-border, #d0d0d0)',
      }}
      value={value}
      className={className}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      readOnly={readOnly}
      inputMode="decimal"
      autoComplete="off"
      onKeyDown={onKeyDown}
      onChange={(event) => onValueChange(toPersianDigits(toAsciiDigits(event.target.value)).replace(/\./g, DECIMAL_SEPARATOR))}
      onBlur={(event) => {
        const raw = event.target.value;
        const normalized = completeDecimalFieldText(raw, kind);
        if (!normalized.ok) return;
        const formatted = kind === 'money'
          ? formatAsciiCompactForPeopleInput(normalized.value)
          : toPersianDigits(normalized.value).replace('.', DECIMAL_SEPARATOR);
        if (formatted !== raw) onValueChange(formatted);
      }}
    />
  );
};
