import { prepareMoneyInputForEditing, rejectDecimalTypo } from '../decimalInputPolicy';

describe('decimalInputPolicy', () => {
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
