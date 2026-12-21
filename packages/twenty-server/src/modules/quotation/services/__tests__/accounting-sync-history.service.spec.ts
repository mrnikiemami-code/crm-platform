import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  AccountingSyncHistoryService,
  parseAccountingSyncHistoryQuery,
} from 'src/modules/quotation/services/accounting-sync-history.service';

const userAuth = {
  type: 'user',
  workspace: { id: 'ws-1' },
  workspaceMemberId: 'wm-1',
} as unknown as WorkspaceAuthContext;
const connectionId = '11111111-1111-4111-8111-111111111111';
const liveItemId = '22222222-2222-4222-8222-222222222222';
const deletedItemId = '33333333-3333-4333-8333-333333333333';
const goneItemId = '44444444-4444-4444-8444-444444444444';
const personId = '55555555-5555-4555-8555-555555555555';
const quotationId = '66666666-6666-4666-8666-666666666666';

const operation = (overrides: Record<string, unknown>) => ({
  id: `op-${String(overrides.internalEntityId)}`,
  kind: 'CATALOG_ITEM_CREATE',
  state: 'SUCCEEDED',
  attempts: 1,
  externalDocumentId: '912999921',
  errorCode: null,
  correlationId: 'corr-1',
  internalEntityId: liveItemId,
  internalRevision: null,
  payloadFingerprint: 'fp',
  connectionId,
  createdAt: new Date('2026-12-20T10:00:00.000Z'),
  updatedAt: new Date('2026-12-20T10:00:01.000Z'),
  ...overrides,
});

const permissionError = () =>
  new Error('Role does not have permission to read this object');

const setup = (options: {
  ledger?: Record<string, unknown>[];
  total?: number;
  ledgerError?: Error;
  catalogItems?: Record<string, unknown>[] | Error;
  people?: Record<string, unknown>[];
  companies?: Record<string, unknown>[];
  quotations?: Record<string, unknown>[];
} = {}) => {
  const findResult = (value: Record<string, unknown>[] | Error | undefined) =>
    jest.fn(async () => {
      if (value instanceof Error) {
        throw value;
      }

      return value ?? [];
    });
  const repositories: Record<string, { find: jest.Mock; count?: jest.Mock }> = {
    accountingSyncOperation: {
      find: jest.fn(async () => {
        if (options.ledgerError !== undefined) {
          throw options.ledgerError;
        }

        return options.ledger ?? [];
      }),
      count: jest.fn(async () => options.total ?? options.ledger?.length ?? 0),
    },
    catalogItem: { find: findResult(options.catalogItems) },
    person: { find: findResult(options.people) },
    company: { find: findResult(options.companies) },
    quotation: { find: findResult(options.quotations) },
    accountingConnection: {
      find: jest.fn(async () => [
        { id: connectionId, name: 'اتصال آزمایشی', adapterId: 'mock' },
      ]),
    },
  };
  const getRepository = jest.fn((name: string) => repositories[name]);
  const workspaceOrmManager = {
    executeInWorkspaceContext: jest.fn((work: () => unknown) => work()),
    runInWorkspaceTransaction: jest.fn(
      (work: (scope: unknown) => unknown) => work({ getRepository }),
    ),
  };
  const service = new AccountingSyncHistoryService(
    workspaceOrmManager as never,
    { resolveRoleId: jest.fn(async () => 'role-1') } as never,
  );

  return { service, repositories, getRepository };
};

describe('parseAccountingSyncHistoryQuery', () => {
  it('accepts the documented filters and defaults', () => {
    expect(parseAccountingSyncHistoryQuery({})).toEqual({
      search: '',
      kinds: [],
      states: [],
      connectionId: null,
      createdFrom: null,
      createdTo: null,
      page: 1,
      pageSize: 25,
    });
  });

  it.each([
    [{ kinds: ['ITEM_DELETE'] }],
    [{ states: 'FAILED_FINAL' }],
    [{ pageSize: 30 }],
    [{ page: 0 }],
    [{ search: 'x'.repeat(101) }],
    [{ connectionId: 'not-a-uuid' }],
    [{ createdFrom: 'yesterday' }],
    [
      {
        createdFrom: '2026-12-21T00:00:00.000Z',
        createdTo: '2026-12-01T00:00:00.000Z',
      },
    ],
  ])('refuses an unbounded or unknown filter %#', (input) => {
    expect(parseAccountingSyncHistoryQuery(input)).toBeNull();
  });
});

describe('AccountingSyncHistoryService', () => {
  it('refuses a caller that is not a signed-in member', async () => {
    const { service, getRepository } = setup();

    expect(
      await service.page({}, { type: 'apiKey' } as WorkspaceAuthContext),
    ).toEqual({ success: false, code: 'FORBIDDEN' });
    expect(getRepository).not.toHaveBeenCalled();
  });

  it('filters, sorts and pages on the server and reports the full total', async () => {
    const { service, repositories } = setup({
      ledger: [operation({})],
      total: 64,
    });

    const result = await service.page(
      {
        kinds: ['CATALOG_ITEM_CREATE'],
        states: ['SUCCEEDED'],
        connectionId,
        page: 3,
        pageSize: 25,
      },
      userAuth,
    );
    const findOptions = repositories.accountingSyncOperation.find.mock
      .calls[0][0] as Record<string, unknown>;

    expect(result).toMatchObject({ success: true, total: 64, page: 3 });
    expect(findOptions).toMatchObject({
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: 50,
      take: 25,
      where: { connectionId },
    });
    expect(findOptions.select).not.toHaveProperty('payloadSnapshot');
    expect(repositories.accountingSyncOperation.count).toHaveBeenCalledWith({
      where: findOptions.where,
    });
  });

  it('resolves names with one batched read per object type and states deleted or missing records honestly', async () => {
    const { service, repositories } = setup({
      ledger: [
        operation({ internalEntityId: liveItemId }),
        operation({ internalEntityId: deletedItemId, state: 'FAILED_FINAL', errorCode: 'MONEY_UNIT_UNCONFIRMED' }),
        operation({ internalEntityId: goneItemId }),
        operation({ internalEntityId: personId, kind: 'PARTY_CREATE' }),
        operation({ internalEntityId: quotationId, kind: 'QUOTATION_REVISION_PUSH' }),
      ],
      catalogItems: [
        { id: liveItemId, name: 'پیچ ۱۰', deletedAt: null },
        { id: deletedItemId, name: 'مهره ۸', deletedAt: '2026-12-01T00:00:00.000Z' },
      ],
      people: [{ id: personId, name: { firstName: 'علی', lastName: 'رضایی' } }],
      quotations: [{ id: quotationId, quotationNumber: 'Q-1405-0085' }],
    });

    const result = (await service.page({}, userAuth)) as {
      operations: { subject: unknown; connectionName: string; errorCode: string | null }[];
    };

    expect(result.operations.map((row) => row.subject)).toEqual([
      { family: 'ITEM', status: 'FOUND', name: 'پیچ ۱۰' },
      { family: 'ITEM', status: 'DELETED', name: 'مهره ۸' },
      { family: 'ITEM', status: 'MISSING', name: null },
      { family: 'CUSTOMER', status: 'FOUND', name: 'علی رضایی' },
      { family: 'DOCUMENT', status: 'FOUND', name: 'Q-1405-0085' },
    ]);
    expect(result.operations[0].connectionName).toBe('اتصال آزمایشی');
    expect(result.operations[1].errorCode).toBe('MONEY_UNIT_UNCONFIRMED');
    expect(repositories.catalogItem.find).toHaveBeenCalledTimes(1);
    expect(repositories.person.find).toHaveBeenCalledTimes(1);
    expect(repositories.company.find).toHaveBeenCalledTimes(1);
    expect(repositories.quotation.find).toHaveBeenCalledTimes(1);
  });

  it('marks names the role may not read as unavailable instead of borrowing them', async () => {
    const { service } = setup({
      ledger: [operation({})],
      catalogItems: permissionError(),
    });

    const result = (await service.page({}, userAuth)) as {
      operations: { subject: unknown }[];
    };

    expect(result.operations[0].subject).toEqual({
      family: 'ITEM',
      status: 'UNAVAILABLE',
      name: null,
    });
  });

  it('refuses the register when the role may not read the ledger', async () => {
    const { service } = setup({ ledgerError: permissionError() });

    expect(await service.page({}, userAuth)).toEqual({
      success: false,
      code: 'PERMISSION_DENIED',
    });
  });

  it('searches the resolved record name and the accounting reference code together', async () => {
    const { service, repositories } = setup({
      ledger: [],
      catalogItems: [{ id: liveItemId }],
    });

    await service.page({ search: 'پیچ', states: ['SUCCEEDED'] }, userAuth);

    const where = (
      repositories.accountingSyncOperation.find.mock.calls[0][0] as {
        where: Record<string, { _value?: unknown }>[];
      }
    ).where;

    expect(Array.isArray(where)).toBe(true);
    expect(where.map((clause) => Object.keys(clause).sort())).toEqual([
      ['externalDocumentId', 'state'],
      ['name', 'state'],
      ['internalEntityId', 'state'],
    ]);
    expect(where[2].internalEntityId._value).toEqual([liveItemId]);
  });
});
