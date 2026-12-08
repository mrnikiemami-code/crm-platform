import { QuotationImmutabilityService } from 'src/modules/quotation/services/quotation-immutability.service';

describe('T06 canonical quotation line write boundary', () => {
  it.each([
    { unitPriceExact: '1.000000' },
    { priceSourceKind: 'MANUAL', selectedPriceId: null },
    { quantityExact: '2.000000' },
    {},
  ])('refuses direct line mutations without claiming a version: %j', async (patch) => {
    const findOne = jest.fn().mockResolvedValue({ id: 'line-1', quotationId: 'q-1' });
    const orm = {
      executeInWorkspaceContext: jest.fn(async (work: () => unknown) => work()),
      getRepository: jest.fn(() => ({ findOne })),
    };
    const service = new QuotationImmutabilityService(orm as never, {} as never, {} as never, {} as never);
    const validate = jest.spyOn(service, 'assertQuotationLineMutationAllowed').mockResolvedValue(undefined);
    await expect(service.assertQuotationLineMutationAllowedByLineId({
      authContext: {} as never, quotationLineId: 'line-1', patch,
    })).rejects.toThrow(/QUOTATION_DRAFT_SAVE_REQUIRED/);
    expect(validate).toHaveBeenCalledWith({
      authContext: {}, quotationId: 'q-1', validateOnly: true,
    });
  });
});
