import {
  type CSSProperties,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  DECIMAL_SEPARATOR,
  formatAsciiCompactForPeopleInput,
  sanitizeMoneyTyping,
  THOUSANDS_SEPARATOR,
  toAsciiDigits,
  toPersianDigits,
} from 'src/domain/money/money-input-text';

// A money field that never rewrites its own text mid-keystroke.
// The figure is rendered by the front-component host in another realm: a bridged
// `keydown`/`beforeinput` cannot stop a character from landing, and the only way back
// to a clean figure is a new value prop, which the host writes asynchronously. Doing
// that correction on every keystroke raced the next one and silently dropped a digit
// (type "d" then "8" and the 8 vanished). So a rejected character is held here for one
// short settle window while the parent still receives the clean figure — its totals
// keep computing — and the correction lands once the burst is over.
const MAX_FRACTION_DIGITS = 6;
const FIGURE_CHARACTER = /^[0-9۰-۹٠-٩.,٫٬]$/;
const SETTLE_MS = 250;

const toDisplayEquivalent = (raw: string): string =>
  toPersianDigits(raw)
    .replace(/,/g, THOUSANDS_SEPARATOR)
    .replace(/\./g, DECIMAL_SEPARATOR);

const toUngroupedDisplay = (raw: string): string => {
  const { integerDigits, fractionDigits, hasDecimalSeparator } =
    sanitizeMoneyTyping(raw);

  if (integerDigits === '' && fractionDigits === '' && !hasDecimalSeparator) {
    return '';
  }

  const compact = hasDecimalSeparator
    ? `${integerDigits === '' ? '0' : integerDigits}.${fractionDigits}`
    : integerDigits;

  return toDisplayEquivalent(compact);
};

// Only the characters a figure can contain, and only one decimal separator with at
// most six fraction digits. Everything else is junk the host inserted for us.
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
  // Set only while a rejected character is on screen; null means the field shows the
  // parent's figure and the DOM needs no write at all.
  const [heldText, setHeldText] = useState<string | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelSettle = () => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
  };

  useEffect(() => cancelSettle, []);

  // Best effort only: a host that honours the bridged keydown never inserts the
  // character, and the settle window below is what cleans up on the hosts that do.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { key } = event;

    if (event.ctrlKey || event.metaKey || event.altKey || key.length !== 1) {
      return;
    }

    if (!FIGURE_CHARACTER.test(key)) {
      event.preventDefault();
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const cleaned = toUngroupedDisplay(raw);

    if (cleaned !== value) {
      onValueChange(cleaned);
    }

    cancelSettle();

    if (isTypeableFigure(raw)) {
      setHeldText(null);

      return;
    }

    setHeldText(raw);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      setHeldText(null);
    }, SETTLE_MS);
  };

  // Grouping happens on leave, when the caret no longer matters. A trailing separator
  // is dropped too: it cannot be parsed, and one unparseable line refuses the totals.
  const onBlur = () => {
    cancelSettle();
    setHeldText(null);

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
      value={heldText ?? value}
      aria-label={ariaLabel}
      inputMode="decimal"
      autoComplete="off"
      onKeyDown={onKeyDown}
      onChange={onChange}
      onBlur={onBlur}
    />
  );
};
