import {
  type CSSProperties,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import {
  DECIMAL_SEPARATOR,
  formatAsciiCompactForPeopleInput,
  sanitizeMoneyTyping,
  THOUSANDS_SEPARATOR,
  toAsciiDigits,
  toPersianDigits,
} from 'src/domain/money/money-input-text';

// A money field that never rewrites its own text while the user types.
// The front-component host restores the caret best-effort (it applies the value
// asynchronously), so regrouping mid-typing dropped the caret inside the figure:
// the next keystroke landed between digits and the whole invoice stopped adding up.
// Typing therefore maps characters one-for-one — same length, same caret — and
// thousand grouping is applied when the field is left.
const MAX_FRACTION_DIGITS = 6;
const FIGURE_CHARACTER = /^[0-9۰-۹٠-٩.,٫٬]$/;

const toDisplayEquivalent = (raw: string): string =>
  toPersianDigits(raw)
    .replace(/,/g, THOUSANDS_SEPARATOR)
    .replace(/\./g, DECIMAL_SEPARATOR);

// Only the characters a figure can contain, and only one decimal separator with
// at most six fraction digits. Anything else is refused rather than rewritten.
const isTypeableFigure = (raw: string): boolean => {
  const ascii = toAsciiDigits(raw).replace(/[,\u066c]/g, '');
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

type MoneyAmountInputProps = {
  value: string;
  onValueChange: (next: string) => void;
  style?: CSSProperties;
  'aria-label'?: string;
};

export const MoneyAmountInput = ({
  value,
  onValueChange,
  style,
  'aria-label': ariaLabel,
}: MoneyAmountInputProps) => {
  // A rejected character must never enter the field: keeping it out here means the
  // render never has to correct the text behind a caret the host placed for us.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { key } = event;

    if (event.ctrlKey || event.metaKey || event.altKey || key.length !== 1) {
      return;
    }

    if (!FIGURE_CHARACTER.test(key)) {
      event.preventDefault();
    }
  };

  const onBeforeInput = (event: FormEvent<HTMLInputElement>) => {
    // The host bridge can forward beforeinput without its native event.
    const typed = (event.nativeEvent as InputEvent | undefined)?.data;

    if (typed === null || typed === undefined) {
      return;
    }

    if (!FIGURE_CHARACTER.test(typed)) {
      event.preventDefault();
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;

    if (isTypeableFigure(raw)) {
      const displayText = toDisplayEquivalent(raw);

      if (displayText !== value) {
        onValueChange(displayText);
      }

      return;
    }

    // Only a paste can land here now; put the figure back and park the caret at its
    // end so the next keystroke appends instead of landing inside the figure.
    event.target.value = value;

    try {
      event.target.setSelectionRange(value.length, value.length);
    } catch {
      // Host refused the selection; the restored figure still stands.
    }
  };

  // Grouping and digit finishing happen on leave, when the caret no longer matters.
  // A trailing separator is dropped here: it cannot be parsed, and one unparseable
  // line refuses every total the draft computes.
  const onBlur = () => {
    const { integerDigits, fractionDigits } = sanitizeMoneyTyping(value);

    if (integerDigits === '' && fractionDigits === '') {
      if (value !== '') {
        onValueChange('');
      }

      return;
    }

    const compact =
      fractionDigits === ''
        ? integerDigits
        : `${integerDigits}.${fractionDigits}`;

    onValueChange(formatAsciiCompactForPeopleInput(compact));
  };

  return (
    <input
      type="text"
      // Digits and separators read left-to-right even inside this RTL form.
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
