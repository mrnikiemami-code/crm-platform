import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { QuotationIssuerAuthorityService } from 'src/modules/quotation/services/quotation-issuer-authority.service';
import { QuotationSellerAuthorityService } from 'src/modules/quotation/services/quotation-seller-authority.service';
import { QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER } from 'src/modules/quotation/utils/quotation-issuer-profile.util';
import {
  isVisitorMappingBindingStale,
  isVisitorMappingCrossDestination,
  parseVisitorMappingDocument,
  visitorMappingRevision,
} from 'src/modules/quotation/utils/visitor-mapping.util';

describe('T11 workspace legal profile authority (QuotationIssuerAuthorityService)', () => {
  const buildIssuerHarness = () => {
    const storeByWorkspace = new Map<string, Record<string, string>>();
    const appByWorkspace: Record<string, string> = {
      'ws-alpha': 'app-alpha-1',
      'ws-beta': 'app-beta-1',
    };

    const workspaceCacheService = {
      getOrRecompute: jest.fn(async (workspaceId: string) => ({
        flatApplicationMaps: {
          byId: appByWorkspace[workspaceId]
            ? {
                [appByWorkspace[workspaceId]]: {
                  id: appByWorkspace[workspaceId],
                  universalIdentifier:
                    QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER,
                  deletedAt: null,
                },
              }
            : {},
        },
      })),
      invalidateAndRecompute: jest.fn(async () => undefined),
    };

    const applicationVariableEntityService = {
      getPublicEnvVariables: jest.fn(
        async ({
          workspaceId,
          applicationId,
        }: {
          workspaceId: string;
          applicationId: string;
        }) => ({
          ...(storeByWorkspace.get(`${workspaceId}:${applicationId}`) ?? {}),
          DEFAULT_TAX_POLICY: 'IR_VAT_9',
          SECRET_INTERNAL_TOKEN: 'MUST_NEVER_LEAK',
        }),
      ),
      update: jest.fn(
        async ({
          workspaceId,
          applicationId,
          key,
          plainTextValue,
        }: {
          workspaceId: string;
          applicationId: string;
          key: string;
          plainTextValue: string;
        }) => {
          const composite = `${workspaceId}:${applicationId}`;
          const current = storeByWorkspace.get(composite) ?? {};
          storeByWorkspace.set(composite, {
            ...current,
            [key]: plainTextValue,
          });
        },
      ),
    };

    const workspaceOrmManager = {
      executeInWorkspaceContext: jest.fn(async <T>(fn: () => Promise<T>) =>
        fn(),
      ),
      runInWorkspaceTransaction: jest.fn(
        async <T>(fn: (scope: { executeRawQuery: jest.Mock }) => Promise<T>) =>
          fn({ executeRawQuery: jest.fn(async () => []) }),
      ),
    };

    const quotationPermissionService = {
      resolveRoleId: jest.fn(async (ctx: WorkspaceAuthContext) =>
        ctx.type === 'user' ? 'role-member' : null,
      ),
      resolveSettingsAuthority: jest.fn(async (ctx: WorkspaceAuthContext) => {
        const userId =
          ctx.type === 'user' ? (ctx.user as { id?: string })?.id : '';

        return userId === 'admin-user' ? 'SETTINGS_ROLE' : null;
      }),
    };

    const service = new QuotationIssuerAuthorityService(
      workspaceCacheService as never,
      applicationVariableEntityService as never,
      workspaceOrmManager as never,
      quotationPermissionService as never,
    );

    return { service, applicationVariableEntityService };
  };

  const userCtx = (workspaceId: string, userId: string): WorkspaceAuthContext =>
    ({
      type: 'user',
      workspace: { id: workspaceId },
      user: { id: userId },
      userWorkspaceId: `uw-${userId}`,
    }) as unknown as WorkspaceAuthContext;

  it('returns only allowlisted 5 issuer fields and supports empty state', async () => {
    const { service } = buildIssuerHarness();
    const res = await service.getProfile(userCtx('ws-alpha', 'normal-user'));

    expect(res).toEqual({
      kind: 'OK',
      canManage: false,
      profile: {
        legalName: null,
        nationalId: null,
        economicCode: null,
        address: null,
        phone: null,
      },
    });
    expect(
      Object.keys((res as { profile: Record<string, unknown> }).profile),
    ).toEqual(['legalName', 'nationalId', 'economicCode', 'address', 'phone']);
  });

  it('enforces settings role on save and isolates legal profiles across two workspaces', async () => {
    const { service } = buildIssuerHarness();

    const forbidden = await service.saveProfile(
      {
        legalName: 'شرکت غیرمجاز',
        nationalId: '10101234567',
        economicCode: '411123456789',
        address: 'تهران',
        phone: '021-88001122',
      },
      userCtx('ws-alpha', 'normal-user'),
    );
    expect(forbidden).toMatchObject({
      kind: 'REFUSED',
      code: 'ISSUER_SETTINGS_FORBIDDEN',
    });

    const savedAlpha = await service.saveProfile(
      {
        legalName: 'شرکت آلفا',
        nationalId: '۱۰۱۰۱۲۳۴۵۶۷',
        economicCode: '۴۱۱۱۲۳۴۵۶۷۸۹',
        address: 'تهران، ولیعصر',
        phone: '۰۲۱-۸۸۰۰۱۱۲۲',
      },
      userCtx('ws-alpha', 'admin-user'),
    );
    expect(savedAlpha).toMatchObject({
      kind: 'OK',
      canManage: true,
      profile: {
        legalName: 'شرکت آلفا',
        nationalId: '10101234567',
        economicCode: '411123456789',
        address: 'تهران، ولیعصر',
        phone: '021-88001122',
      },
    });

    const betaRead = await service.getProfile(userCtx('ws-beta', 'admin-user'));
    expect(betaRead).toEqual({
      kind: 'OK',
      canManage: true,
      profile: {
        legalName: null,
        nationalId: null,
        economicCode: null,
        address: null,
        phone: null,
      },
    });
  });

  it('rejects partial profile missing legalName or malformed identifiers', async () => {
    const { service } = buildIssuerHarness();

    const noLegalName = await service.saveProfile(
      { legalName: '', nationalId: '10101234567' },
      userCtx('ws-alpha', 'admin-user'),
    );
    expect(noLegalName).toMatchObject({
      kind: 'REFUSED',
      code: 'ISSUER_LEGAL_NAME_REQUIRED',
    });

    const badNationalId = await service.saveProfile(
      { legalName: 'شرکت تست', nationalId: '123' },
      userCtx('ws-alpha', 'admin-user'),
    );
    expect(badNationalId).toMatchObject({
      kind: 'REFUSED',
      code: 'ISSUER_NATIONAL_ID_INVALID',
    });
  });
});

describe('T11 active workspaceMember seller authority (QuotationSellerAuthorityService)', () => {
  const activeMember1 = {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'aaaa1111-1111-4111-8111-111111111111',
    deletedAt: null,
    nameFirstName: 'رضا',
    nameLastName: 'رضایی',
    userEmail: 'reza@local.test',
    jobTitle: 'کارشناس فروش',
  };
  const activeMember2 = {
    id: '22222222-2222-4222-8222-222222222222',
    userId: 'bbbb2222-2222-4222-8222-222222222222',
    deletedAt: null,
    nameFirstName: 'سارا',
    nameLastName: 'احمدی',
    userEmail: 'sara@local.test',
    jobTitle: 'مدیر فروش',
  };
  const deactivatedUserMember = {
    id: '33333333-3333-4333-8333-333333333333',
    userId: 'cccc3333-3333-4333-8333-333333333333',
    deletedAt: null,
    nameFirstName: 'کاربر',
    nameLastName: 'غیرفعال',
    userEmail: 'inactive@local.test',
    jobTitle: null,
  };

  const buildSellerService = () => {
    const activeUserIds = new Set([activeMember1.userId, activeMember2.userId]);
    const allMembers = [activeMember1, activeMember2, deactivatedUserMember];

    const userWorkspaceRepository = {
      find: jest.fn(async ({ where }: { where: { workspaceId: string } }) => {
        if (where.workspaceId !== 'ws-1') {
          return [];
        }
        return [...activeUserIds].map((userId) => ({ userId }));
      }),
    };

    const memberRepo = {
      findOne: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          allMembers.find((m) => m.id === where.id) ?? null,
      ),
      find: jest.fn(
        async ({ skip = 0, take = 100 }: { skip?: number; take?: number }) =>
          allMembers.slice(skip, skip + take),
      ),
    };

    const scope = {
      getRepository: jest.fn(() => memberRepo),
    };

    const workspaceOrmManager = {
      executeInWorkspaceContext: jest.fn(async <T>(fn: () => Promise<T>) =>
        fn(),
      ),
      runInWorkspaceTransaction: jest.fn(
        async <T>(fn: (s: unknown) => Promise<T>) => fn(scope),
      ),
    };

    const quotationPermissionService = {
      resolveRoleId: jest.fn(async () => 'role-sales'),
    };

    const service = new QuotationSellerAuthorityService(
      userWorkspaceRepository as never,
      workspaceOrmManager as never,
      quotationPermissionService as never,
    );

    return { service, scope };
  };

  it('excludes members whose core.userWorkspace is inactive or in a foreign workspace', async () => {
    const { service, scope } = buildSellerService();

    const active = await service.resolveActiveSellerInScope({
      transactionScope: scope as never,
      workspaceId: 'ws-1',
      roleId: 'role-sales',
      workspaceMemberId: activeMember1.id,
    });
    expect(active).toMatchObject({
      id: activeMember1.id,
      label: 'رضا رضایی',
    });

    const inactive = await service.resolveActiveSellerInScope({
      transactionScope: scope as never,
      workspaceId: 'ws-1',
      roleId: 'role-sales',
      workspaceMemberId: deactivatedUserMember.id,
    });
    expect(inactive).toBeNull();

    const foreignWs = await service.resolveActiveSellerInScope({
      transactionScope: scope as never,
      workspaceId: 'ws-foreign',
      roleId: 'role-sales',
      workspaceMemberId: activeMember1.id,
    });
    expect(foreignWs).toBeNull();
  });

  it('supports bounded server-side search and offset paging with selectedOption retention', async () => {
    const { service } = buildSellerService();
    const authCtx = {
      type: 'user',
      workspace: { id: 'ws-1' },
    } as unknown as WorkspaceAuthContext;

    const page1 = await service.listActiveSellersPage(
      { search: '', offset: 0, limit: 1, selectedId: activeMember2.id },
      authCtx,
    );
    expect(page1).toEqual({
      success: true,
      options: [
        expect.objectContaining({ id: activeMember1.id, label: 'رضا رضایی' }),
      ],
      nextOffset: 1,
      selectedOption: expect.objectContaining({
        id: activeMember2.id,
        label: 'سارا احمدی',
      }),
    });

    const page2 = await service.listActiveSellersPage(
      { search: '', offset: 1, limit: 1 },
      authCtx,
    );
    expect(page2).toEqual({
      success: true,
      options: [
        expect.objectContaining({ id: activeMember2.id, label: 'سارا احمدی' }),
      ],
      nextOffset: null,
      selectedOption: null,
    });

    const filtered = await service.listActiveSellersPage(
      { search: 'سارا', offset: 0, limit: 10 },
      authCtx,
    );
    expect(filtered).toMatchObject({
      success: true,
      options: [expect.objectContaining({ id: activeMember2.id })],
      nextOffset: null,
    });
  });
});

describe('T11 destination-specific visitor mapping utility', () => {
  const connA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const connB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const member1 = '11111111-1111-4111-8111-111111111111';
  const member2 = '22222222-2222-4222-8222-222222222222';
  const row1 = 'e1111111-1111-4111-8111-111111111111';
  const row2 = 'e2222222-2222-4222-8222-222222222222';

  it('validates positive VisitorIDs, rejects duplicates/zero, and detects cross-destination & stale bindings', () => {
    const valid = parseVisitorMappingDocument({
      connectionId: connA,
      adapterVersion: '2026-11-1',
      datasetBindingId: null,
      entries: [
        {
          id: row1,
          workspaceMemberId: member1,
          visitorId: '۱۰۵',
          label: 'رضا',
        },
      ],
    });
    expect(valid).toEqual({
      ok: true,
      value: expect.objectContaining({
        connectionId: connA,
        entries: [
          expect.objectContaining({
            workspaceMemberId: member1,
            visitorId: '105',
          }),
        ],
      }),
    });

    if (valid.ok) {
      expect(isVisitorMappingCrossDestination(valid.value, connA)).toBe(false);
      expect(isVisitorMappingCrossDestination(valid.value, connB)).toBe(true);
      expect(
        isVisitorMappingBindingStale(valid.value, {
          connectionId: connA,
          adapterVersion: '2026-11-1',
          datasetBindingId: null,
        }),
      ).toBe(false);
      expect(
        isVisitorMappingBindingStale(valid.value, {
          connectionId: connA,
          adapterVersion: '2026-11-2',
          datasetBindingId: null,
        }),
      ).toBe(true);
    }

    expect(
      parseVisitorMappingDocument({
        entries: [{ id: row1, workspaceMemberId: member1, visitorId: '0' }],
      }),
    ).toMatchObject({ ok: false, code: 'SELLER_VISITOR_ID_INVALID' });

    expect(
      parseVisitorMappingDocument({
        entries: [
          { id: row1, workspaceMemberId: member1, visitorId: '10' },
          { id: row2, workspaceMemberId: member2, visitorId: '10' },
        ],
      }),
    ).toMatchObject({ ok: false, code: 'SELLER_MAPPING_AMBIGUOUS' });

    expect(visitorMappingRevision({})).toHaveLength(64);
  });
});
