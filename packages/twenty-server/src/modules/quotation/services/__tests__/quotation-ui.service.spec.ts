import { QuotationUiService } from 'src/modules/quotation/services/quotation-ui.service';
import { QuotationQueryValidationException } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';

const authContext = { workspace: { id: 'workspace-1' } } as never;

const buildService = () => {
  const find = jest.fn().mockResolvedValue([]);
  const findOne = jest.fn().mockResolvedValue({ id: 'person-1' });
  const resolveRoleId = jest.fn().mockResolvedValue('role-1');
  const workspaceOrmManager = {
    executeInWorkspaceContext: jest.fn(
      (callback: () => Promise<unknown>) => callback(),
    ),
    getRepository: jest.fn((name: string) =>
      name === 'quotation' ? { find } : { findOne },
    ),
  };

  const service = new QuotationUiService(
    workspaceOrmManager as never,
    { resolveRoleId } as never,
    {} as never,
  );

  return { service, find, findOne, resolveRoleId, workspaceOrmManager };
};

describe('QuotationUiService.listCustomerDocuments', () => {
  it('rejects a request that names both parties', async () => {
    const { service, find } = buildService();

    await expect(
      service.listCustomerDocuments({
        authContext,
        personId: 'person-1',
        companyId: 'company-1',
      }),
    ).rejects.toBeInstanceOf(QuotationQueryValidationException);

    expect(find).not.toHaveBeenCalled();
  });

  it('rejects a request that names no party', async () => {
    const { service, find } = buildService();

    await expect(
      service.listCustomerDocuments({
        authContext,
        personId: null,
        companyId: '   ',
      }),
    ).rejects.toBeInstanceOf(QuotationQueryValidationException);

    expect(find).not.toHaveBeenCalled();
  });

  it('denies callers with no resolved role before accessing any repository', async () => {
    const { service, resolveRoleId, workspaceOrmManager } = buildService();
    resolveRoleId.mockResolvedValue(null);

    await expect(service.listCustomerDocuments({
      authContext, personId: 'person-1', companyId: null,
    })).rejects.toBeInstanceOf(QuotationQueryValidationException);

    expect(workspaceOrmManager.getRepository).not.toHaveBeenCalled();
  });

  it('denies a forged or inaccessible customer ID without querying documents', async () => {
    const { service, findOne, find, workspaceOrmManager } = buildService();
    findOne.mockResolvedValue(null);

    await expect(service.listCustomerDocuments({
      authContext, personId: null, companyId: 'hidden-company',
    })).rejects.toBeInstanceOf(QuotationQueryValidationException);

    expect(workspaceOrmManager.getRepository).toHaveBeenCalledWith(
      'company', { unionOf: ['role-1'] },
    );
    expect(findOne).toHaveBeenCalledWith({
      where: { id: 'hidden-company' }, select: { id: true },
    });
    expect(find).not.toHaveBeenCalled();
  });

  it('uses the same caller role for both party and quotation reads', async () => {
    const { service, workspaceOrmManager, resolveRoleId } = buildService();
    await service.listCustomerDocuments({
      authContext, personId: 'person-1', companyId: null,
    });
    expect(resolveRoleId).toHaveBeenCalledWith(authContext);
    expect(workspaceOrmManager.executeInWorkspaceContext).toHaveBeenCalledWith(
      expect.any(Function), authContext,
    );
    expect(workspaceOrmManager.getRepository.mock.calls).toEqual([
      ['person', { unionOf: ['role-1'] }],
      ['quotation', { unionOf: ['role-1'] }],
    ]);
  });

  it('scopes the read to the person and shapes rows for the register', async () => {
    const { service, find } = buildService();

    find.mockResolvedValue([
      {
        id: 'quotation-1',
        status: 'SENT',
        version: 2,
        quotationNumber: 'Q-100',
        currencyCode: 'IRR',
        totalExact: '1000',
        expiresAt: '2026-12-10T00:00:00.000Z',
        sentAt: '2026-12-01T00:00:00.000Z',
        createdAt: '2026-11-30T00:00:00.000Z',
      },
    ]);

    const rows = await service.listCustomerDocuments({
      authContext,
      personId: 'person-1',
      companyId: null,
    });

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { personId: 'person-1' } }),
    );

    expect(rows).toEqual([
      {
        id: 'quotation-1',
        typeId: 'QUOTATION',
        status: 'SENT',
        number: 'Q-100',
        customerLabel: null,
        currencyCode: 'IRR',
        totalExact: '1000',
        expiresAt: '2026-12-10T00:00:00.000Z',
        issueDate: '2026-12-01T00:00:00.000Z',
        issuerLabel: null,
        version: 2,
      },
    ]);
  });
});
