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
