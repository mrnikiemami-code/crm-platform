import {
  isQuotationAccountingRegister,
  isQuotationAccountingRegisterComponent,
  notifyQuotationRegisterChanged,
  subscribeQuotationRegisterChanges,
} from '../quotationRegisterInvalidation';

describe('quotation register invalidation', () => {
  it('scopes the change to the same application and another component, and unsubscribes', () => {
    const onChange = jest.fn();
    const stop = subscribeQuotationRegisterChanges('app-a', 'register', onChange);
    notifyQuotationRegisterChanged({ applicationId: 'app-b', sourceFrontComponentId: 'draft' });
    notifyQuotationRegisterChanged({ applicationId: 'app-a', sourceFrontComponentId: 'register' });
    expect(onChange).not.toHaveBeenCalled();
    notifyQuotationRegisterChanged({ applicationId: 'app-a', sourceFrontComponentId: 'draft' });
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
    notifyQuotationRegisterChanged({ applicationId: 'app-a', sourceFrontComponentId: 'draft' });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
  it('only recognizes the stable accounting register identity', () => {
    expect(isQuotationAccountingRegister('5f8a2c31-9d47-4e6b-b1a8-3c7d9e0f2a41')).toBe(true);
    expect(isQuotationAccountingRegister('draft')).toBe(false);
    expect(
      isQuotationAccountingRegisterComponent({ name: 'accounting-documents' }),
    ).toBe(true);
    expect(
      isQuotationAccountingRegisterComponent({
        universalIdentifier: '5f8a2c31-9d47-4e6b-b1a8-3c7d9e0f2a41',
      }),
    ).toBe(true);
    expect(isQuotationAccountingRegisterComponent({ name: 'quotation-draft-form' })).toBe(
      false,
    );
  });
});
