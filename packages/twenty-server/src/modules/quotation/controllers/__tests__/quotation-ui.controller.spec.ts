import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { QuotationUiController } from 'src/modules/quotation/controllers/quotation-ui.controller';

jest.mock(
  'src/engine/core-modules/auth/storage/workspace-auth-context.storage',
  () => ({ getWorkspaceAuthContext: jest.fn() }),
);

// The PDF stack is ESM-only and unrelated to the authorization decision under test.
jest.mock('src/modules/quotation/services/quotation-pdf.service', () => ({
  QuotationPdfService: class QuotationPdfService {},
}));

const mockedGetAuthContext = getWorkspaceAuthContext as unknown as jest.Mock;

const userAuthContext = {
  type: 'user',
  workspace: { id: 'workspace-1' },
  userWorkspaceId: 'uw-1',
  user: { id: 'user-1' },
  workspaceMemberId: 'wm-1',
  workspaceMember: { id: 'wm-1' },
} as unknown as WorkspaceAuthContext;

const buildController = ({
  authority,
  savePolicy,
  listPolicies,
  bootstrap,
  setDefaultPolicy,
  saveDraft,
  catalogPage = jest.fn(),
  catalogLists = jest.fn(),
  assertDocumentActionAccess = jest.fn().mockResolvedValue(undefined),
  generateQuotationPdf = jest.fn(),
  listCustomerDocuments = jest.fn(),
  syncHistoryPage = jest.fn(),
  syncHistoryConnections = jest.fn(),
}: {
  authority: string | null;
  savePolicy?: jest.Mock;
  listPolicies?: jest.Mock;
  bootstrap?: jest.Mock;
  setDefaultPolicy?: jest.Mock;
  saveDraft?: jest.Mock;
  catalogPage?: jest.Mock;
  catalogLists?: jest.Mock;
  assertDocumentActionAccess?: jest.Mock;
  generateQuotationPdf?: jest.Mock;
  listCustomerDocuments?: jest.Mock;
  syncHistoryPage?: jest.Mock;
  syncHistoryConnections?: jest.Mock;
}) => {
  const taxPolicyAuthorityService = {
    resolveAuthority: jest.fn(async () => authority),
    savePolicy:
      savePolicy ??
      jest.fn(async () => ({ kind: 'OK', policies: [], message: '' })),
    listPolicies:
      listPolicies ??
      jest.fn(async () => ({ kind: 'OK', policies: [], message: '' })),
    bootstrap:
      bootstrap ??
      jest.fn(async () => ({ kind: 'OK', policies: [], message: '' })),
    setDefaultPolicy:
      setDefaultPolicy ??
      jest.fn(async () => ({ kind: 'OK', policies: [], message: '' })),
    deactivatePolicy: jest.fn(async () => ({
      kind: 'OK',
      policies: [],
      message: '',
    })),
  };

  const quotationCurrencyAuthorityService = {
    resolveAuthority: jest.fn(async () => authority),
    listCurrencies: jest.fn(async () => ({
      kind: 'OK',
      currencies: [],
      message: '',
    })),
    bootstrap: jest.fn(async () => ({
      kind: 'OK',
      currencies: [],
      message: '',
    })),
    saveCurrency: jest.fn(async () => ({
      kind: 'OK',
      currencies: [],
      message: '',
    })),
    setDefaultCurrency: jest.fn(async () => ({
      kind: 'OK',
      currencies: [],
      message: '',
    })),
  };

  const roundingRuleAuthorityService = {
    resolveAuthority: jest.fn(async () => authority),
    listRules: jest.fn(async () => ({ kind: 'OK', rules: [], message: '' })),
    bootstrap: jest.fn(async () => ({ kind: 'OK', rules: [], message: '' })),
    saveRule: jest.fn(async () => ({ kind: 'OK', rules: [], message: '' })),
    setDefaultRule: jest.fn(async () => ({
      kind: 'OK',
      rules: [],
      message: '',
    })),
    deactivateRule: jest.fn(async () => ({
      kind: 'OK',
      rules: [],
      message: '',
    })),
    deleteRule: jest.fn(async () => ({ kind: 'OK', rules: [], message: '' })),
  };

  const quotationUnitAuthorityService = {
    resolveAuthority: jest.fn(async () => authority),
    listUnits: jest.fn(async () => ({ kind: 'OK', units: [], message: '' })),
  };

  const controller = new QuotationUiController(
    {
      toPersianFailure: jest.fn(() => ({
        success: false,
        code: 'PERSISTENCE_FAILED',
      })),
      assertDocumentActionAccess,
      listCustomerDocuments,
    } as never,
    { generateQuotationPdf } as never,
    {} as never,
    {} as never,
    { saveDraft: saveDraft ?? jest.fn() } as never,
    taxPolicyAuthorityService as never,
    roundingRuleAuthorityService as never,
    quotationCurrencyAuthorityService as never,
    quotationUnitAuthorityService as never,
    { resolveSettingsAuthority: jest.fn(async () => authority) } as never,
    {} as never,
    {} as never,
    {} as never,
    { dispatch: jest.fn(async () => ({ success: true })) } as never,
    { page: catalogPage, listOptions: catalogLists } as never,
    { getProfile: jest.fn(), saveProfile: jest.fn() } as never,
    { listActiveSellersPage: jest.fn() } as never,
    {
      page: syncHistoryPage,
      connectionOptions: syncHistoryConnections,
    } as never,
  );

  return {
    controller,
    taxPolicyAuthorityService,
    quotationCurrencyAuthorityService,
  };
};

const policy = {
  recordId: 'tp-1',
  code: 'IR_VAT_9',
  name: 'مالیات ۹٪',
  rateBasisPoints: '900',
  ratePercent: '9',
  isActive: true,
  isDefault: true,
  isExempt: false,
  quotationCount: 0,
};

describe('QuotationUiController accounting sync history', () => {
  beforeEach(() => {
    mockedGetAuthContext.mockReturnValue(userAuthContext);
  });

  it('forwards only the bounded read filters to the read-only register', async () => {
    const syncHistoryPage = jest.fn(async () => ({ success: true }));
    const { controller } = buildController({
      authority: null,
      syncHistoryPage,
    });

    await controller.actions({
      action: 'accounting-sync-history-page',
      search: 'کالا',
      kinds: ['CATALOG_ITEM_CREATE'],
      states: ['FAILED_FINAL'],
      connectionId: 'c-1',
      createdFrom: '2026-12-01T00:00:00.000Z',
      createdTo: '2026-12-21T00:00:00.000Z',
      page: 2,
      pageSize: 50,
      settings: { injected: true },
    } as never);

    expect(syncHistoryPage).toHaveBeenCalledWith(
      {
        search: 'کالا',
        kinds: ['CATALOG_ITEM_CREATE'],
        states: ['FAILED_FINAL'],
        connectionId: 'c-1',
        createdFrom: '2026-12-01T00:00:00.000Z',
        createdTo: '2026-12-21T00:00:00.000Z',
        page: 2,
        pageSize: 50,
      },
      userAuthContext,
    );
  });

  it('forwards only the search text to the connection filter options', async () => {
    const syncHistoryConnections = jest.fn(async () => ({ success: true }));
    const { controller } = buildController({
      authority: null,
      syncHistoryConnections,
    });

    await controller.actions({
      action: 'accounting-sync-history-connections',
      search: 'آسان',
      settings: { injected: true },
    } as never);

    expect(syncHistoryConnections).toHaveBeenCalledWith(
      { search: 'آسان' },
      userAuthContext,
    );
  });
});

describe('QuotationUiController tax settings boundary', () => {
  beforeEach(() => {
    mockedGetAuthContext.mockReturnValue(userAuthContext);
  });

  it('refuses a tax mutation from a caller without settings authority, without writing', async () => {
    const savePolicy = jest.fn();
    const { controller, taxPolicyAuthorityService } = buildController({
      authority: null,
      savePolicy,
    });

    const response = await controller.actions({
      action: 'tax-policy-save',
      name: 'مالیات ۱۰٪',
      ratePercentText: '10',
    });

    expect(response).toMatchObject({
      success: false,
      code: 'TAX_SETTINGS_FORBIDDEN',
    });
    expect(taxPolicyAuthorityService.resolveAuthority).toHaveBeenCalledWith(
      userAuthContext,
    );
    expect(savePolicy).not.toHaveBeenCalled();
  });

  it('refuses the bootstrap action without settings authority', async () => {
    const bootstrap = jest.fn();
    const { controller } = buildController({ authority: null, bootstrap });

    const response = await controller.actions({
      action: 'tax-policy-bootstrap',
    });

    expect(response).toMatchObject({
      success: false,
      code: 'TAX_SETTINGS_FORBIDDEN',
    });
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it('lets an authorized caller save and returns the catalog with its default code', async () => {
    const savePolicy = jest.fn(async () => ({
      kind: 'OK',
      policies: [policy],
      message: 'سیاست مالیات ذخیره شد',
    }));
    const { controller } = buildController({
      authority: 'SETTINGS_ROLE',
      savePolicy,
    });

    const response = await controller.actions({
      action: 'tax-policy-save',
      name: 'مالیات ۹٪',
      ratePercentText: '۹',
      isActive: true,
      isDefault: true,
    });

    expect(savePolicy).toHaveBeenCalledWith(
      {
        recordId: null,
        name: 'مالیات ۹٪',
        ratePercentText: '۹',
        dutyRatePercentText: '',
        accountingCodeText: '',
        isActive: true,
        isDefault: true,
      },
      userAuthContext,
    );
    expect(response).toMatchObject({
      success: true,
      defaultCode: 'IR_VAT_9',
    });
  });

  it('keeps the list readable for any authenticated member', async () => {
    const listPolicies = jest.fn(async () => ({
      kind: 'OK',
      policies: [policy],
      message: '',
    }));
    const { controller, taxPolicyAuthorityService } = buildController({
      authority: null,
      listPolicies,
    });

    const response = await controller.actions({ action: 'tax-policy-list' });

    expect(listPolicies).toHaveBeenCalledTimes(1);
    expect(taxPolicyAuthorityService.resolveAuthority).not.toHaveBeenCalled();
    expect(response).toMatchObject({ success: true, defaultCode: 'IR_VAT_9' });
  });

  it('refuses set-default without a record id instead of guessing one', async () => {
    const setDefaultPolicy = jest.fn();
    const { controller } = buildController({
      authority: 'SETTINGS_ROLE',
      setDefaultPolicy,
    });

    const response = await controller.actions({
      action: 'tax-policy-set-default',
    });

    expect(response).toMatchObject({
      success: false,
      code: 'TAX_POLICY_REQUIRED',
    });
    expect(setDefaultPolicy).not.toHaveBeenCalled();
  });

  it('does not treat an unknown tax action as authorized', async () => {
    const { controller, taxPolicyAuthorityService } = buildController({
      authority: null,
    });

    const response = await controller.actions({
      action: 'tax-policy-anything',
    });

    expect(response).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(taxPolicyAuthorityService.resolveAuthority).not.toHaveBeenCalled();
  });
});

describe('QuotationUiController document register authority', () => {
  beforeEach(() => {
    mockedGetAuthContext.mockReturnValue(userAuthContext);
  });

  it('does not call PDF generation when the original caller cannot read the record', async () => {
    const assertDocumentActionAccess = jest
      .fn()
      .mockRejectedValue(new Error('denied'));
    const generateQuotationPdf = jest.fn();
    const { controller } = buildController({
      authority: null,
      assertDocumentActionAccess,
      generateQuotationPdf,
    });
    expect(
      await controller.actions({
        action: 'generate-pdf',
        quotationId: 'hidden',
      }),
    ).toMatchObject({ success: false });
    expect(assertDocumentActionAccess).toHaveBeenCalledWith(
      userAuthContext,
      'hidden',
      false,
    );
    expect(generateQuotationPdf).not.toHaveBeenCalled();
  });

  it('does not save an existing draft when the record update policy denies it', async () => {
    const assertDocumentActionAccess = jest
      .fn()
      .mockRejectedValue(new Error('denied'));
    const saveDraft = jest.fn();
    const { controller } = buildController({
      authority: null,
      assertDocumentActionAccess,
      saveDraft,
    });
    expect(
      await controller.actions({ action: 'save-draft', quotationId: 'hidden' }),
    ).toMatchObject({ success: false });
    expect(assertDocumentActionAccess).toHaveBeenCalledWith(
      userAuthContext,
      'hidden',
      true,
    );
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('forwards query and original authentication and returns the server page', async () => {
    const listCustomerDocuments = jest.fn().mockResolvedValue({
      documents: [],
      total: 0,
      page: 1,
      pageCount: 1,
      pageSize: 20,
    });
    const { controller } = buildController({
      authority: null,
      listCustomerDocuments,
    });
    expect(
      await controller.actions({
        action: 'accounting-documents-list',
        personId: 'person-1',
        search: 'QT',
        status: 'SENT',
        type: 'QUOTATION',
        sort: 'DATE_ASC',
        page: 2,
        pageSize: 20,
      }),
    ).toMatchObject({ success: true, total: 0, page: 1, pageSize: 20 });
    expect(listCustomerDocuments).toHaveBeenCalledWith({
      authContext: userAuthContext,
      personId: 'person-1',
      companyId: null,
      query: {
        search: 'QT',
        status: 'SENT',
        type: 'QUOTATION',
        sort: 'DATE_ASC',
        page: 2,
        pageSize: 20,
      },
    });
  });
});

describe('QuotationUiController native catalog picker', () => {
  it('dispatches the explicit pricing context with the authenticated actor', async () => {
    mockedGetAuthContext.mockReturnValue(userAuthContext);
    const result = { success: true, items: [], hasNextPage: false };
    const catalogPage = jest.fn().mockResolvedValue(result);
    const { controller } = buildController({ authority: null, catalogPage });
    const body = {
      action: 'catalog-picker-page',
      priceListId: null,
      pageSize: 100,
      search: '',
      currencyCode: 'IRR',
    };
    expect(await controller.actions(body)).toEqual(result);
    expect(catalogPage).toHaveBeenCalledWith(body, userAuthContext);
  });
});

describe('QuotationUiController native price list options', () => {
  it('passes the authenticated actor to the read-only options service', async () => {
    mockedGetAuthContext.mockReturnValue(userAuthContext);
    const result = { success: true, options: [] };
    const catalogLists = jest.fn().mockResolvedValue(result);
    const { controller } = buildController({ authority: null, catalogLists });
    const body = { action: 'catalog-picker-lists', currencyCode: 'IRR' };
    expect(await controller.actions(body)).toEqual(result);
    expect(catalogLists).toHaveBeenCalledWith(body, userAuthContext);
  });
});
