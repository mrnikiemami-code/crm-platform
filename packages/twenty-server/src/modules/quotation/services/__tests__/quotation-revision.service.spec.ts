import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { QuotationQueryValidationException } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { QuotationRevisionService } from 'src/modules/quotation/services/quotation-revision.service';

type InsertedRevision = {
  name: string;
  version: number;
  status: string;
  snapshotHash: string;
  totalExact: string;
  issuedBy: string | null;
  quotationId: string;
  snapshotJson: { totals: { totalMicros: string } };
};

const header = {
  id: 'q-1',
  version: 3,
  quotationNumber: 'QT-1405-000031',
  currencyCode: 'IRR',
  taxPolicy: 'VAT_9',
  paymentTerms: '۳۰ روز',
  grossExact: '1000.000000',
  lineDiscountExact: '0.000000',
  documentDiscountExact: '0.000000',
  netExact: '1000.000000',
  taxExact: '90.000000',
  roundingExact: '0.000000',
  totalExact: '1090.000000',
  personId: null,
  companyId: 'c-1',
  issuerLegalName: 'Synthetic issuer',
  issuerNationalId: 'TEST-NATIONAL',
  issuerEconomicCode: 'TEST-ECONOMIC',
  issuerAddress: 'Synthetic address',
  issuerPhone: 'TEST-PHONE',
};

const lines = [
  {
    id: 'l-1',
    description: 'خدمت',
    name: 'خدمت',
    unit: 'ساعت',
    unitRecordId: 'unit-1',
    unitCode: 'UNIT_1',
    unitAccountingCode: '00200',
    quantityExact: '1.000000',
    unitPriceExact: '1000.000000',
    grossExact: '1000.000000',
    discountExact: '0.000000',
    documentDiscountExact: '0.000000',
    taxExact: '90.000000',
    totalExact: '1090.000000',
  },
];

type LineFixture = Omit<
  (typeof lines)[number],
  'unitRecordId' | 'unitCode' | 'unitAccountingCode'
> & {
  unitRecordId: string | null;
  unitCode: string | null;
  unitAccountingCode: string | null;
  itemId?: string | null;
  priceSourceKind?: 'MANUAL' | 'BASE' | 'LIST' | null;
};

const buildScope = ({
  existingRevisions = [] as { id: string; version: number; status: string }[],
  headerRow = header as typeof header | null,
  lineRows = lines as LineFixture[],
}: {
  existingRevisions?: { id: string; version: number; status: string }[];
  headerRow?: typeof header | null;
  lineRows?: LineFixture[];
} = {}) => {
  const inserted: InsertedRevision[] = [];

  const revisionRepository = {
    find: jest.fn().mockResolvedValue(existingRevisions),
    insert: jest.fn(async (row: InsertedRevision) => {
      inserted.push(row);

      return { identifiers: [{ id: 'rev-1' }] };
    }),
  };
  const quotationRepository = {
    findOne: jest.fn().mockResolvedValue(headerRow),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const lineRepository = { find: jest.fn().mockResolvedValue(lineRows) };
  const partyRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 'c-1', name: 'شرکت نمونه' }),
  };
  const catalogRepository = {
    find: jest
      .fn()
      .mockResolvedValue([
        { id: 'item-1', sku: 'SKU1', accountingCode: '100' },
      ]),
  };

  const scope = {
    workspaceId: 'workspace-1',
    executeRawQuery: jest.fn(async () => []),
    getRepository: jest.fn((name: string) => {
      if (name === 'quotationRevision') {
        return revisionRepository;
      }

      if (name === 'quotation') {
        return quotationRepository;
      }

      if (name === 'quotationLine') {
        return lineRepository;
      }

      if (name === 'company') return partyRepository;
      if (name === 'catalogItem') return catalogRepository;
      throw new Error(`unexpected repository ${name}`);
    }),
  } as unknown as WorkspaceTransactionScope;

  return {
    scope,
    inserted,
    revisionRepository,
    lineRepository,
    catalogRepository,
  };
};

const seal = ({
  scope,
  issuedBy = 'member-1',
}: {
  scope: WorkspaceTransactionScope;
  issuedBy?: string | null;
}) =>
  new QuotationRevisionService().sealIfMissing({
    transactionScope: scope,
    quotationId: 'q-1',
    issuedBy,
    issuedAt: new Date('2026-11-21T08:00:00.000Z'),
  });

describe('QuotationRevisionService', () => {
  it('does not consult the current catalog for an existing issued revision', async () => {
    const { scope } = buildScope({
      existingRevisions: [{ id: 'old', version: 1, status: 'ISSUED' }],
    });
    const resolveRoleId = jest.fn();
    await new QuotationRevisionService().assertPriceAuthorityBeforeFirstSeal({
      transactionScope: scope,
      quotationId: 'q-1',
      pricingDay: '2026-11-21',
      resolveRoleId,
    });
    expect(resolveRoleId).not.toHaveBeenCalled();
    expect(scope.getRepository).not.toHaveBeenCalledWith(
      'quotation',
      expect.anything(),
    );
  });

  it('refuses an unowned named-list claim before first issuance', async () => {
    const namedHeader = { ...header, selectedPriceListId: 'list-1' };
    const { scope, inserted } = buildScope({ headerRow: namedHeader });
    await expect(
      new QuotationRevisionService().assertPriceAuthorityBeforeFirstSeal({
        transactionScope: scope,
        quotationId: 'q-1',
        pricingDay: '2026-11-21',
        resolveRoleId: async () => null,
      }),
    ).rejects.toThrow(/PRICE_PROVENANCE_INVALID/);
    expect(inserted).toHaveLength(0);
  });

  it('requires actor-visible catalog authority for a manual item at first issuance', async () => {
    const { scope, catalogRepository } = buildScope({
      lineRows: [{ ...lines[0], itemId: 'item-1', priceSourceKind: 'MANUAL' }],
    });
    catalogRepository.find.mockResolvedValueOnce([]);
    const resolveRoleId = jest.fn().mockResolvedValue('role-1');
    const validate = () =>
      new QuotationRevisionService().assertPriceAuthorityBeforeFirstSeal({
        transactionScope: scope,
        quotationId: 'q-1',
        pricingDay: '2026-11-21',
        resolveRoleId,
      });
    await expect(validate()).rejects.toThrow(/PRICE_PROVENANCE_INVALID/);
    expect(scope.getRepository).toHaveBeenCalledWith('catalogItem', {
      unionOf: ['role-1'],
    });
    catalogRepository.find.mockResolvedValueOnce([
      { id: 'item-1', isActive: true, sku: 'SKU1', accountingCode: '100' },
    ]);
    await expect(validate()).resolves.toBeUndefined();
  });

  it('preserves legacy no-list issuance without guessing a price source', async () => {
    const { scope } = buildScope();
    await expect(
      new QuotationRevisionService().assertPriceAuthorityBeforeFirstSeal({
        transactionScope: scope,
        quotationId: 'q-1',
        pricingDay: '2026-11-21',
        resolveRoleId: async () => null,
      }),
    ).resolves.toBeUndefined();
  });

  it('seals the approved content with its hash and the post-update version', async () => {
    const { scope, inserted } = buildScope();

    const sealed = await seal({ scope });

    expect(sealed).toEqual({
      revisionId: 'rev-1',
      version: 1,
      snapshotHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      name: 'QT-1405-000031 v1',
      version: 1,
      status: 'ISSUED',
      totalExact: '1090.000000',
      issuedBy: 'member-1',
      quotationId: 'q-1',
    });
    expect(inserted[0].snapshotJson.totals.totalMicros).toBe('1090000000');
    expect(inserted[0].snapshotJson).toMatchObject({
      schemaVersion: 2,
      revisionNumber: 1,
      version: 3,
      customerSnapshot: { id: 'c-1', kind: 'COMPANY', name: 'شرکت نمونه' },
      issuerSnapshot: {
        legalName: 'Synthetic issuer',
        nationalId: 'TEST-NATIONAL',
        economicCode: 'TEST-ECONOMIC',
        address: 'Synthetic address',
        phone: 'TEST-PHONE',
      },
      lines: [{ grossMicros: '1000000000', documentDiscountMicros: '0' }],
    });
  });

  it('refuses a new seal without an issuer legal name', async () => {
    const { scope, inserted } = buildScope({
      headerRow: { ...header, issuerLegalName: '   ' },
    });

    await expect(seal({ scope })).rejects.toThrow(/ISSUER_REQUIRED/);
    expect(inserted).toHaveLength(0);
  });

  it('never creates a second identity for the same approved content', async () => {
    const { scope, revisionRepository } = buildScope({
      existingRevisions: [{ id: 'rev-old', version: 1, status: 'ISSUED' }],
    });

    await expect(seal({ scope })).resolves.toBeNull();
    expect(revisionRepository.insert).not.toHaveBeenCalled();
    expect(revisionRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { quotationId: 'q-1' } }),
    );
  });

  it('numbers the next revision above the highest stored one', async () => {
    const { scope, inserted } = buildScope({
      existingRevisions: [{ id: 'rev-old', version: 2, status: 'SUPERSEDED' }],
    });

    const sealed = await seal({ scope });

    expect(sealed?.version).toBe(3);
    expect(inserted[0].name).toBe('QT-1405-000031 v3');
  });

  it('reads every line column the snapshot fingerprints', async () => {
    // A mock repository ignores `select`, so a column omitted here would only fail
    // against a real database — as AMOUNT_NOT_A_DECIMAL on the first approval.
    const { scope, lineRepository } = buildScope();

    await seal({ scope });

    expect(lineRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          id: true,
          description: true,
          name: true,
          kind: true,
          itemId: true,
          taxPolicyRecordId: true,
          taxAccountingCode: true,
          unit: true,
          unitRecordId: true,
          unitCode: true,
          unitAccountingCode: true,
          quantityExact: true,
          unitPriceExact: true,
          selectedPriceListId: true,
          selectedPriceId: true,
          selectedPriceValidFrom: true,
          priceSourceKind: true,
          grossExact: true,
          discountExact: true,
          documentDiscountExact: true,
          taxExact: true,
          totalExact: true,
          // WS3 seals these three columns as well; dropping them loses the tax split.
          taxPolicy: true,
          taxRateBasisPoints: true,
          dutyRateBasisPoints: true,
        },
      }),
    );
  });

  it('refuses to seal numbers that do not add up', async () => {
    const { scope, inserted } = buildScope({
      headerRow: { ...header, totalExact: '1091.000000' },
    });

    await expect(seal({ scope })).rejects.toBeInstanceOf(
      QuotationQueryValidationException,
    );
    expect(inserted).toHaveLength(0);
  });

  it('refuses a quotation with no lines instead of sealing an empty document', async () => {
    const { scope, inserted } = buildScope({ lineRows: [] });

    await expect(seal({ scope })).rejects.toBeInstanceOf(
      QuotationQueryValidationException,
    );
    expect(inserted).toHaveLength(0);
  });

  it('refuses to seal lines without resolved unitRecordId', async () => {
    const { scope, inserted } = buildScope({
      lineRows: [
        {
          ...lines[0],
          unitRecordId: null,
          unitCode: null,
          unitAccountingCode: null,
        } as LineFixture,
      ],
    });

    await expect(seal({ scope })).rejects.toThrow(/UNIT_MAPPING_REQUIRED/);
    expect(inserted).toHaveLength(0);
  });

  it('refuses when the quotation row disappeared mid-transaction', async () => {
    const { scope, inserted } = buildScope({ headerRow: null });

    await expect(seal({ scope })).rejects.toBeInstanceOf(
      QuotationQueryValidationException,
    );
    expect(inserted).toHaveLength(0);
  });

  it('seals without an actor when the caller is not a workspace member', async () => {
    const { scope, inserted } = buildScope();

    await seal({ scope, issuedBy: null });

    expect(inserted[0].issuedBy).toBeNull();
  });

  it('seals sellerSnapshot with active workspaceMemberId + frozen name, keeps a draft-specific issuer and refuses an inactive seller', async () => {
    const sellerId = '11111111-1111-4111-8111-111111111111';
    const { scope: draftIssuerScope, inserted: draftIssuerInserted } =
      buildScope({
        headerRow: { ...header, issuerLegalName: 'Draft Issuer' },
      });
    (draftIssuerScope as unknown as { workspaceId: string }).workspaceId =
      'ws-1';

    const issuerService = {
      readProfileForWorkspace: jest.fn(async () => ({
        legalName: 'Current Workspace Legal Name',
        nationalId: '10101234567',
        economicCode: '411123456789',
        address: 'Tehran',
        phone: '02188001122',
      })),
    };
    const sellerService = {
      resolveActiveSellerInScope: jest.fn(
        async ({ workspaceMemberId }: { workspaceMemberId: string }) =>
          workspaceMemberId === sellerId
            ? { id: sellerId, label: 'رضا رضایی', detail: null }
            : null,
      ),
    };

    const service = new QuotationRevisionService(
      issuerService as never,
      sellerService as never,
    );

    await service.sealIfMissing({
      transactionScope: draftIssuerScope,
      quotationId: 'q-1',
      issuedBy: 'member-1',
      issuedAt: new Date('2026-11-21T08:00:00.000Z'),
    });

    expect(draftIssuerInserted[0].snapshotJson).toMatchObject({
      issuerSnapshot: { legalName: 'Draft Issuer' },
    });

    const { scope: inactiveSellerScope } = buildScope({
      headerRow: {
        ...header,
        issuerLegalName: 'Current Workspace Legal Name',
        issuerNationalId: '10101234567',
        issuerEconomicCode: '411123456789',
        issuerAddress: 'Tehran',
        issuerPhone: '02188001122',
        sellerWorkspaceMemberId: '99999999-9999-4999-8999-999999999999',
      } as typeof header,
    });
    (inactiveSellerScope as unknown as { workspaceId: string }).workspaceId =
      'ws-1';

    await expect(
      service.sealIfMissing({
        transactionScope: inactiveSellerScope,
        quotationId: 'q-1',
        issuedBy: 'member-1',
        issuedAt: new Date('2026-11-21T08:00:00.000Z'),
      }),
    ).rejects.toThrow(/SELLER_MEMBER_NOT_AVAILABLE/);

    const { scope: validScope, inserted } = buildScope({
      headerRow: {
        ...header,
        issuerLegalName: 'Current Workspace Legal Name',
        issuerNationalId: '10101234567',
        issuerEconomicCode: '411123456789',
        issuerAddress: 'Tehran',
        issuerPhone: '02188001122',
        sellerWorkspaceMemberId: sellerId,
        visitorName: 'رضا رضایی',
      } as typeof header,
    });
    (validScope as unknown as { workspaceId: string }).workspaceId = 'ws-1';

    await service.sealIfMissing({
      transactionScope: validScope,
      quotationId: 'q-1',
      issuedBy: 'member-1',
      issuedAt: new Date('2026-11-21T08:00:00.000Z'),
    });

    expect(inserted).toHaveLength(1);
    expect(inserted[0].snapshotJson).toMatchObject({
      visitorName: 'رضا رضایی',
      sellerSnapshot: {
        workspaceMemberId: sellerId,
        name: 'رضا رضایی',
      },
      issuerSnapshot: {
        legalName: 'Current Workspace Legal Name',
        nationalId: '10101234567',
      },
    });
  });
});
