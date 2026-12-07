import { QuotationUiService } from 'src/modules/quotation/services/quotation-ui.service';
import { QuotationQueryValidationException } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';

const authContext = { workspace: { id: 'workspace-1' } } as never;

const buildService = () => {
  const find = jest.fn().mockResolvedValue([]);
  const count = jest.fn().mockResolvedValue(0);
  const findOne = jest.fn().mockResolvedValue({ id: 'person-1', name: 'customer' });
  const resolveRoleId = jest.fn().mockResolvedValue('role-1');
  const workspaceOrmManager = {
    executeInWorkspaceContext: jest.fn(
      (callback: () => Promise<unknown>) => callback(),
    ),
    getRepository: jest.fn((name: string) =>
      name === 'quotation' ? { find, count } : { findOne },
    ),
  };

  const service = new QuotationUiService(
    workspaceOrmManager as never,
    { resolveRoleId } as never,
    {} as never,
  );

  return { service, find, count, findOne, resolveRoleId, workspaceOrmManager };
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
      where: { id: 'hidden-company' }, select: { id: true, name: true },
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
    const { service, find, count } = buildService();
    count.mockResolvedValue(1);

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
        issuerLegalName: '  واحد فروش  ',
      },
    ]);

    const rows = await service.listCustomerDocuments({
      authContext,
      personId: 'person-1',
      companyId: null,
    });

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { personId: 'person-1' },
        select: expect.objectContaining({ issuerLegalName: true }),
      }),
    );

    expect(rows).toEqual({ total: 1, page: 1, pageCount: 1, pageSize: 8, documents: [
      {
        id: 'quotation-1',
        typeId: 'QUOTATION',
        status: 'SENT',
        number: 'Q-100',
        customerLabel: 'customer',
        currencyCode: 'IRR',
        totalExact: '1000',
        expiresAt: '2026-12-10T00:00:00.000Z',
        issueDate: '2026-12-01T00:00:00.000Z',
        issuerLabel: 'واحد فروش',
        version: 2,
      },
    ] });
  });

  it('reads a person party through its own name columns', async () => {
    const { service, findOne, find, count } = buildService();
    // The ORM formats the selected composite columns back into `name`.
    findOne.mockResolvedValue({ id: 'person-1', name: { firstName: 'Sara', lastName: 'Ahmadi' } });
    count.mockResolvedValue(1);
    find.mockResolvedValue([
      {
        id: 'quotation-1',
        status: 'DRAFT',
        version: 1,
        quotationNumber: null,
        currencyCode: 'IRR',
        totalExact: '10',
        expiresAt: null,
        sentAt: null,
        createdAt: '2026-11-30T00:00:00.000Z',
      },
    ]);

    const page = await service.listCustomerDocuments({
      authContext,
      personId: 'person-1',
      companyId: null,
    });

    // A person has no `name` column; selecting one made every person list fail.
    expect(findOne).toHaveBeenCalledWith({
      where: { id: 'person-1' },
      select: { id: true, nameFirstName: true, nameLastName: true },
    });
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { personId: 'person-1' } }),
    );
    // A customer label sourced from an unread composite is what made a name search
    // silently return nothing on every Person record.
    expect(page.documents[0].customerLabel).toBe('Sara Ahmadi');
  });

  it('searches the authorised customer name instead of only the number', async () => {
    const { service, find, count, findOne } = buildService();
    findOne.mockResolvedValue({ id: 'person-1', name: { firstName: 'Sara', lastName: 'Ahmadi' } });
    find.mockResolvedValue([]);
    count.mockResolvedValue(0);

    await service.listCustomerDocuments({
      authContext, personId: 'person-1', companyId: null,
      query: { search: 'sara' },
    });

    // The party name matched, so no number filter may be added.
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { personId: 'person-1' } }),
    );
  });

  it('reads a company party through its single name column', async () => {
    const { service, findOne } = buildService();
    findOne.mockResolvedValue({ id: 'company-1', name: 'Acme' });

    await service.listCustomerDocuments({
      authContext,
      personId: null,
      companyId: 'company-1',
    });

    expect(findOne).toHaveBeenCalledWith({
      where: { id: 'company-1' },
      select: { id: true, name: true },
    });
  });

  it('counts all authorised matches and fetches only the requested page', async () => {
    const { service, find, count } = buildService();
    count.mockResolvedValue(243);
    const result = await service.listCustomerDocuments({
      authContext, personId: 'person-1', companyId: null,
      query: { page: 3, pageSize: 20, status: 'SENT', sort: 'AMOUNT_ASC', search: 'customer' },
    });
    expect(count).toHaveBeenCalledWith(expect.objectContaining({
      where: { personId: 'person-1', status: 'SENT' },
    }));
    expect(find).toHaveBeenCalledWith(expect.objectContaining({
      where: { personId: 'person-1', status: 'SENT' },
      skip: 40, take: 20,
      order: expect.objectContaining({ id: 'ASC' }),
    }));
    expect(result).toMatchObject({ total: 243, page: 3, pageSize: 20, pageCount: 13 });
  });

  it.each([{ page: 0 }, { pageSize: 101 }, { sort: 'invalid' }, { type: 'SALES_INVOICE' }])(
    'rejects invalid query %j before querying any records', async (query) => {
      const { service, workspaceOrmManager } = buildService();
      await expect(service.listCustomerDocuments({
        authContext, personId: 'person-1', companyId: null, query,
      })).rejects.toBeInstanceOf(QuotationQueryValidationException);
      expect(workspaceOrmManager.getRepository).not.toHaveBeenCalled();
    },
  );
});

describe('QuotationUiService.assertDocumentActionAccess', () => {
  const setup = () => {
    const quote = { id: 'quotation-1', personId: 'person-1', companyId: null };
    const quoteFind = jest.fn().mockResolvedValue(quote);
    const partyFind = jest.fn().mockResolvedValue({ id: 'person-1' });
    const query = {
      setFindOptions: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({ id: 'quotation-1' }),
    };
    const applyWriteRowLevelPermissions = jest.fn();
    const getRepository = jest.fn((name: string) => name === 'quotation'
      ? { findOne: quoteFind, createQueryBuilder: () => query, applyWriteRowLevelPermissions }
      : { findOne: partyFind });
    const manager = {
      executeInWorkspaceContext: jest.fn((callback: () => Promise<unknown>) => callback()),
      getRepository,
    };
    const service = new QuotationUiService(manager as never,
      { resolveRoleId: jest.fn().mockResolvedValue('role-1') } as never, {} as never);
    return { service, quoteFind, partyFind, query, applyWriteRowLevelPermissions, getRepository };
  };

  it('refuses a guessed or hidden quotation before checking anything else', async () => {
    const { service, quoteFind, partyFind } = setup();
    quoteFind.mockResolvedValue(null);
    await expect(service.assertDocumentActionAccess(authContext, 'quotation-1', false))
      .rejects.toBeInstanceOf(QuotationQueryValidationException);
    expect(partyFind).not.toHaveBeenCalled();
  });

  it('refuses a quotation whose attached customer is not readable', async () => {
    const { service, partyFind } = setup();
    partyFind.mockResolvedValue(null);
    await expect(service.assertDocumentActionAccess(authContext, 'quotation-1', false))
      .rejects.toBeInstanceOf(QuotationQueryValidationException);
  });

  it('applies the original role and native update policy, not just visibility', async () => {
    const { service, query, applyWriteRowLevelPermissions, getRepository } = setup();
    await service.assertDocumentActionAccess(authContext, 'quotation-1', false);
    expect(applyWriteRowLevelPermissions).not.toHaveBeenCalled();
    expect(getRepository).toHaveBeenCalledWith('quotation', { unionOf: ['role-1'] });
    query.getOne.mockResolvedValue(null);
    await expect(service.assertDocumentActionAccess(authContext, 'quotation-1', true))
      .rejects.toBeInstanceOf(QuotationQueryValidationException);
    expect(applyWriteRowLevelPermissions).toHaveBeenCalledWith(query, 'update');
  });
});

describe('QuotationUiService.transition record authority', () => {
  it('uses actor-scoped lifecycle reads and explicitly gates the transactional mutation', async () => {
    const findOne = jest.fn()
      .mockResolvedValueOnce({ id: 'quotation-1', status: 'READY_TO_SEND', version: 2 })
      .mockResolvedValueOnce({ id: 'quotation-1', status: 'SENT', version: 3 });
    const getRepository = jest.fn(() => ({ findOne }));
    const manager = {
      getRepository,
      executeInWorkspaceContext: jest.fn((callback: () => Promise<unknown>) => callback()),
    };
    const assertQuotationUpdateAllowed = jest.fn().mockResolvedValue(undefined);
    const service = new QuotationUiService(
      manager as never,
      { resolveRoleId: jest.fn().mockResolvedValue('role-1') } as never,
      { assertQuotationUpdateAllowed } as never,
    );
    expect(await service.transition({
      authContext, quotationId: 'quotation-1', toStatus: 'SENT', version: 2,
    })).toMatchObject({ status: 'SENT', version: 3 });
    expect(getRepository.mock.calls).toEqual([
      ['quotation', { unionOf: ['role-1'] }],
      ['quotation', { unionOf: ['role-1'] }],
    ]);
    expect(assertQuotationUpdateAllowed).toHaveBeenCalledWith({
      authContext, quotationId: 'quotation-1',
      patch: expect.objectContaining({ status: 'SENT', version: 2 }),
      enforceActorRecordAuthority: true,
    });
  });

  it('refuses a same-status transition before mutating or resealing', async () => {
    const findOne = jest.fn().mockResolvedValue({
      id: 'quotation-1',
      status: 'READY_TO_SEND',
      version: 3,
    });
    const assertQuotationUpdateAllowed = jest.fn();
    const service = new QuotationUiService(
      {
        getRepository: jest.fn(() => ({ findOne })),
        executeInWorkspaceContext: jest.fn((callback: () => Promise<unknown>) =>
          callback(),
        ),
      } as never,
      { resolveRoleId: jest.fn().mockResolvedValue('role-1') } as never,
      { assertQuotationUpdateAllowed } as never,
    );

    await expect(
      service.transition({
        authContext,
        quotationId: 'quotation-1',
        toStatus: 'READY_TO_SEND',
        version: 3,
      }),
    ).rejects.toThrow(/TRANSITION_NOT_ALLOWED/);
    expect(assertQuotationUpdateAllowed).not.toHaveBeenCalled();
  });
});

describe('QuotationUiService.getLifecycle revision history', () => {
  it('uses the actor role and quotation filter, and returns the actual sealed version', async () => {
    const find = jest.fn().mockResolvedValue([{
      id: 'revision-1', name: 'QT-1 v1', version: 1, status: 'ISSUED',
      issuedAt: new Date('2026-12-06T10:00:00Z'), snapshotHash: 'a'.repeat(64),
    }]);
    const getRepository = jest.fn((name: string) => name === 'quotationRevision'
      ? { find }
      : { findOne: jest.fn().mockResolvedValue({
        id: 'quotation-1', name: 'test', status: 'READY_TO_SEND', version: 3, quotationNumber: 'QT-1',
      }) });
    const service = new QuotationUiService({
      executeInWorkspaceContext: (callback: () => Promise<unknown>) => callback(),
      getRepository,
    } as never, {
      resolveRoleId: jest.fn().mockResolvedValue('role-1'),
      resolveHeldPermissions: jest.fn().mockResolvedValue([]),
    } as never, {} as never);

    const lifecycle = await service.getLifecycle({ authContext, quotationId: 'quotation-1' });

    expect(getRepository).toHaveBeenCalledWith('quotationRevision', { unionOf: ['role-1'] });
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { quotationId: 'quotation-1' } }));
    expect(lifecycle.revisionHistory).toEqual([expect.objectContaining({
      name: 'QT-1 v1', version: 1, issuedAt: '2026-12-06T10:00:00.000Z', snapshotHash: 'a'.repeat(64),
    })]);
  });
});
