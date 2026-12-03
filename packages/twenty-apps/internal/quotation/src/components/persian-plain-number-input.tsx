import {
  type CSSProperties,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useReducer,
} from 'react';

import {
  DECIMAL_SEPARATOR,
  toAsciiDigits,
  toPersianDigits,
} from 'src/domain/money/money-input-text';

// Quantity and percent: digits with an optional decimal, no money grouping.
// Like the money field it never rewrites its text while typing — the host restores
// the caret best-effort, so a length-changing rewrite put the next keystroke between
// digits. Character mapping is one-for-one here; the trailing separator is dropped
// when the field is left because "۱٫" cannot be parsed as a quantity.
const MAX_FRACTION_DIGITS = 6;
const NUMBER_CHARACTER = /^[0-9۰-۹٠-٩.٫]$/;

const isTypeableNumber = (raw: string): boolean => {
  const ascii = toAsciiDigits(raw);
  const separatorMatches = ascii.match(/[.\u066b]/g) ?? [];

  if (separatorMatches.length > 1) {
    return false;
  }

  const [integerPart = '', fractionPart = ''] = ascii.split(/[.\u066b]/);

  return (
    /^\d*$/.test(integerPart) &&
    /^\d*$/.test(fractionPart) &&
    fractionPart.length <= MAX_FRACTION_DIGITS
  );
};

type PersianPlainNumberInputProps = {
  value: string;
  onValueChange: (next: string) => void;
  style?: CSSProperties;
  'aria-label'?: string;
};

export const PersianPlainNumberInput = ({
  value,
  onValueChange,
  style,
  'aria-label': ariaLabel,
}: PersianPlainNumberInputProps) => {
  const [, forceRender] = useReducer((current: number) => current + 1, 0);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { key } = event;

    if (event.ctrlKey || event.metaKey || event.altKey || key.length !== 1) {
      return;
    }

    if (!NUMBER_CHARACTER.test(key)) {
      event.preventDefault();
    }
  };

  const onBeforeInput = (event: FormEvent<HTMLInputElement>) => {
    // The host bridge can forward beforeinput without its native event.
    const typed = (event.nativeEvent as InputEvent | undefined)?.data;

    if (typed === null || typed === undefined) {
      return;
    }

    if (!NUMBER_CHARACTER.test(typed)) {
      event.preventDefault();
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;

    if (isTypeableNumber(raw)) {
      const displayText = toPersianDigits(raw).replace(
        /\./g,
        DECIMAL_SEPARATOR,
      );

      if (displayText !== value) {
        onValueChange(displayText);
      }

      return;
    }

    // Only a paste can land here now. Touching the DOM value directly races the
    // host patch and swallowed the next keystroke, so let React restore it.
    forceRender();
  };

  const onBlur = () => {
    if (!value.endsWith(DECIMAL_SEPARATOR) && !value.endsWith('.')) {
      return;
    }

    onValueChange(value.slice(0, -1));
  };

  return (
    <input
      type="text"
      dir="ltr"
      style={{ direction: 'ltr', textAlign: 'right', ...style }}
      value={value}
      aria-label={ariaLabel}
      inputMode="decimal"
      autoComplete="off"
      onKeyDown={onKeyDown}
      onBeforeInput={onBeforeInput}
      onChange={onChange}
      onBlur={onBlur}
    />
  );
};
