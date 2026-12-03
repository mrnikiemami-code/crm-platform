import {
  type CSSProperties,
  type ChangeEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  DECIMAL_SEPARATOR,
  toAsciiDigits,
  toPersianDigits,
} from 'src/domain/money/money-input-text';

// Quantity and percent: digits with an optional decimal, no money grouping.
// Same host constraint as the money field — a rejected character cannot be stopped
// before it lands, and correcting it on every keystroke dropped the digit typed right
// after it. The junk is held for one settle window while the parent gets the clean
// number; the trailing separator is dropped when the field is left because "۱٫"
// cannot be parsed as a quantity.
const MAX_FRACTION_DIGITS = 6;
const NUMBER_CHARACTER = /^[0-9۰-۹٠-٩.٫]$/;
const SETTLE_MS = 250;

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

// Every character that can belong to a number, in display form. Anything else (letters,
// a second separator, a seventh fraction digit) is dropped.
const toNumberDisplay = (raw: string): string => {
  let integerPart = '';
  let fractionPart = '';
  let seenSeparator = false;

  for (const character of toAsciiDigits(raw)) {
    if (character === '.' || character === '\u066b') {
      seenSeparator = true;

      continue;
    }

    if (character < '0' || character > '9') {
      continue;
    }

    if (seenSeparator) {
      if (fractionPart.length < MAX_FRACTION_DIGITS) {
        fractionPart += character;
      }

      continue;
    }

    integerPart += character;
  }

  const digits = toPersianDigits(integerPart);

  if (!seenSeparator) {
    return digits;
  }

  return `${digits === '' ? '۰' : digits}${DECIMAL_SEPARATOR}${toPersianDigits(fractionPart)}`;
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
  // Set only while a rejected character is on screen; null means the field shows the
  // parent's number and the DOM needs no write at all.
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

    if (!NUMBER_CHARACTER.test(key)) {
      event.preventDefault();
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const cleaned = toNumberDisplay(raw);

    if (cleaned !== value) {
      onValueChange(cleaned);
    }

    cancelSettle();

    if (isTypeableNumber(raw)) {
      setHeldText(null);

      return;
    }

    setHeldText(raw);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      setHeldText(null);
    }, SETTLE_MS);
  };

  const onBlur = () => {
    cancelSettle();
    setHeldText(null);

    if (!value.endsWith(DECIMAL_SEPARATOR)) {
      return;
    }

    onValueChange(value.slice(0, -1));
  };

  return (
    <input
      type="text"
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
