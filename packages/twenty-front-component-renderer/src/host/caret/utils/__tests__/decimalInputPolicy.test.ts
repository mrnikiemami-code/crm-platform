import { localizeDecimalInputInPlace, prepareMoneyInputForEditing, rejectDecimalTypo } from '../decimalInputPolicy';

describe('decimalInputPolicy', () => {
  it('localizes digits and decimals without moving selection or silently repairing invalid input', () => {
    const input = document.createElement('input');
    input.value = '12.٣4';
    input.setSelectionRange(1, 3, 'backward');
    localizeDecimalInputInPlace(input);
    expect(input.value).toBe('۱۲٫۳۴');
    expect(input.selectionStart).toBe(1);
    expect(input.selectionEnd).toBe(3);
    expect(input.selectionDirection).toBe('backward');
    input.value = '-1e3.4.5';
    localizeDecimalInputInPlace(input);
    expect(input.value).toBe('-۱e۳٫۴٫۵');
  });
  it('removes only valid grouping on focus and preserves selection', () => {
    const input = document.createElement('input');
    input.value = '۱۲٬۳۴۵٫۶';
    input.setSelectionRange(4, 6);
    prepareMoneyInputForEditing(input);
    expect(input.value).toBe('۱۲۳۴۵٫۶');
    expect(input.selectionStart).toBe(3);
    expect(input.selectionEnd).toBe(5);
    input.value = '1,2';
    prepareMoneyInputForEditing(input);
    expect(input.value).toBe('1,2');
  });
  it('does not drop signs or exponent notation into another value', () => {
    expect(rejectDecimalTypo('d')).toBe(true);
    expect(rejectDecimalTypo('د')).toBe(true);
    for (const value of ['-', '+', 'e', 'E', '8', '۱', '.', '1e3', null]) {
      expect(rejectDecimalTypo(value)).toBe(false);
    }
  });
});
