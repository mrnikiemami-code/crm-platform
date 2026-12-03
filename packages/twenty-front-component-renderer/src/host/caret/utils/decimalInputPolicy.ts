export const isDecimalInputKind = (value: unknown): boolean =>
  value === 'money' || value === 'quantity' || value === 'rate';

// Only an ordinary mistyped letter is blocked at the native keystroke boundary.
// Signs, exponent notation, repeated separators and excess precision are NOT
// salvaged: the editor retains the malformed figure and refuses save. Paste,
// composition and replacement are left intact for the exact application parser.
export const rejectDecimalTypo = (text: string | null | undefined): boolean =>
  typeof text === 'string' &&
  [...text].length === 1 &&
  /\p{L}/u.test(text) &&
  !/^[eE]$/.test(text);

// A valid, already formatted amount can be edited without stale group
// separators. Remove only validated grouping, synchronously in the real DOM.
export const prepareMoneyInputForEditing = (element: HTMLInputElement): void => {
  const original = element.value;
  if (!/^[0-9۰-۹٠-٩]{1,3}(?:[,٬][0-9۰-۹٠-٩]{3})+(?:[.٫][0-9۰-۹٠-٩]{1,6})?$/.test(original)) {
    return;
  }
  const start = element.selectionStart;
  const end = element.selectionEnd;
  const ungroup = (text: string) => text.replace(/[,٬]/g, '');
  element.value = ungroup(original);
  if (start !== null && end !== null) {
    element.setSelectionRange(ungroup(original.slice(0, start)).length, ungroup(original.slice(0, end)).length);
  }
};

// Convert glyphs only, synchronously in the owning DOM. The length is unchanged,
// so the caret and selection are preserved. Grouping remains blur-only.
export const localizeDecimalInputInPlace = (element: HTMLInputElement): void => {
  const localized = element.value.replace(/[0-9٠-٩]/g, (digit) =>
    '۰۱۲۳۴۵۶۷۸۹'[digit.charCodeAt(0) >= 0x660
      ? digit.charCodeAt(0) - 0x660
      : digit.charCodeAt(0) - 0x30],
  ).replace(/\./g, '٫');
  if (localized === element.value) return;
  const start = element.selectionStart;
  const end = element.selectionEnd;
  const direction = element.selectionDirection;
  element.value = localized;
  if (start !== null && end !== null) {
    element.setSelectionRange(start, end, direction ?? undefined);
  }
};
