import { resolveFrontComponentConfirmationResult } from '../FrontComponentConfirmationModalResultEffect';

describe('front component confirmation result routing', () => {
  const id = 'front-component-a';
  it('routes current caller format and the observed legacy format', () => {
    expect(resolveFrontComponentConfirmationResult({ caller: { type: 'frontComponent', frontComponentId: id }, confirmationResult: 'confirm' }, id)).toBe('confirm');
    expect(resolveFrontComponentConfirmationResult({ frontComponentId: id, confirmationResult: 'cancel' }, id)).toBe('cancel');
    expect(resolveFrontComponentConfirmationResult({ frontComponentId: id, confirmationResult: 'confirm' }, id)).toBe('confirm');
  });

  it('rejects unrelated components, other callers and malformed results', () => {
    expect(resolveFrontComponentConfirmationResult({ frontComponentId: 'other', confirmationResult: 'confirm' }, id)).toBeUndefined();
    expect(resolveFrontComponentConfirmationResult({ caller: { type: 'commandMenuItem', commandMenuItemId: id }, frontComponentId: id, confirmationResult: 'confirm' }, id)).toBeUndefined();
    expect(resolveFrontComponentConfirmationResult({ caller: { type: 'frontComponent', frontComponentId: 'other' }, frontComponentId: id, confirmationResult: 'confirm' }, id)).toBeUndefined();
    expect(resolveFrontComponentConfirmationResult({ caller: null, frontComponentId: id, confirmationResult: 'confirm' }, id)).toBeUndefined();
    expect(resolveFrontComponentConfirmationResult({ frontComponentId: id, confirmationResult: true }, id)).toBeUndefined();
    expect(resolveFrontComponentConfirmationResult(null, id)).toBeUndefined();
  });
});
