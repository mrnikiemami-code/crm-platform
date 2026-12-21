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
const deletedConnectionId = '77777777-7777-4777-8777-777777777777';
const goneConnectionId = '88888888-8888-4888-8888-888888888888';
const liveItemId = '22222222-2222-4222-8222-222222222222';
const deletedItemId = '33333333-3333-4333-8333-333333333333';
const goneItemId = '44444444-4444-4444-8444-444444444444';
const personId = '55555555-5555-4555-8555-555555555555';
const companyId = '99999999-9999-4999-8999-999999999999';
const quotationId = '66666666-6666-4666-8666-666666666666';

const operation = (overrides: Record<string, unknown>) => ({
  id: `op-${String(overrides.internalEntityId ?? liveItemId)}`,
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

type RepositoryConfig = {
  // Mirrors the role-scoped repository hooks: a denied object or column throws the
  // permission error, a gated object gains a record-level predicate.
  objectDenied?: boolean;
  deniedColumns?: string[];
  gated?: boolean;
  rows?: Record<string, unknown>[];
  total?: number;
};

type BuilderLog = {
  objectName: string;
  alias: string;
  selected: string[];
  conditions: string[];
  parameters: Record<string, unknown>;
  order: string[];
  skip?: number;
  take?: number;
};

const permissionError = () =>
  new Error('Entity performing the request does not have permission');

class FakeQueryBuilder {
  constructor(
    private readonly config: RepositoryConfig,
    readonly log: BuilderLog,
    private rowLevelApplied = false,
  ) {}

  select(columns: string[]) {
    this.log.selected = [...columns];

    return this;
  }

  addSelect() {
    return this;
  }

  withDeleted() {
    return this;
  }

  where(condition: unknown, parameters?: Record<string, unknown>) {
    this.log.conditions = [
      typeof condition === 'string' ? condition : JSON.stringify(condition),
    ];
    Object.assign(this.log.parameters, parameters ?? {});

    return this;
  }

  andWhere(condition: string, parameters?: Record<string, unknown>) {
    this.log.conditions.push(condition);
    Object.assign(this.log.parameters, parameters ?? {});

    return this;
  }

  orderBy(expression: string, direction: string) {
    this.log.order = [`${expression} ${direction}`];

    return this;
  }

  addOrderBy(expression: string, direction: string) {
    this.log.order.push(`${expression} ${direction}`);

    return this;
  }

  skip(count: number) {
    this.log.skip = count;

    return this;
  }

  take(count: number) {
    this.log.take = count;

    return this;
  }

  clone() {
    return new FakeQueryBuilder(
      this.config,
      { ...this.log, conditions: [...this.log.conditions] },
      this.rowLevelApplied,
    );
  }

  applyRowLevelPermissions() {
    if (
      this.config.objectDenied === true ||
      this.log.selected.some((column) =>
        (this.config.deniedColumns ?? []).includes(column),
      )
    ) {
      throw permissionError();
    }

    this.rowLevelApplied = true;

    return this;
  }

  getQuery() {
    return `SELECT FROM ${this.log.objectName} AS ${this.log.alias} WHERE ${this.log.conditions.join(' AND ')}${
      this.rowLevelApplied && this.config.gated === true ? ' AND rls' : ''
    }`;
  }

  getParameters() {
    return { ...this.log.parameters };
  }

  async getMany() {
    this.applyRowLevelPermissions();

    return this.config.rows ?? [];
  }

  async getCount() {
    this.applyRowLevelPermissions();

    return this.config.total ?? this.config.rows?.length ?? 0;
  }
}

const setup = (
  configs: Record<string, RepositoryConfig> = {},
  options: { technical?: boolean } = {},
) => {
  const builders: BuilderLog[] = [];
  const finds: { objectName: string; options: Record<string, unknown> }[] = [];
  const repositoryFor = (objectName: string) => {
    const config = configs[objectName] ?? {};

    return {
      createQueryBuilder: (alias: string) => {
        const log: BuilderLog = {
          objectName,
          alias,
          selected: [],
          conditions: [],
          parameters: {},
          order: [],
        };

        builders.push(log);

        return new FakeQueryBuilder(config, log);
      },
      find: jest.fn(async (findOptions: Record<string, unknown>) => {
        finds.push({ objectName, options: findOptions });

        if (config.objectDenied === true) {
          throw permissionError();
        }

        const ids = (findOptions.where as { id?: { _value?: string[] } })?.id
          ?._value;

        return (config.rows ?? []).filter(
          (row) => ids === undefined || ids.includes(String(row.id)),
        );
      }),
    };
  };
  const getRepository = jest.fn((name: string) => repositoryFor(name));
  const workspaceOrmManager = {
    executeInWorkspaceContext: jest.fn((work: () => unknown) => work()),
    runInWorkspaceTransaction: jest.fn(
      (work: (scope: unknown) => unknown) => work({ getRepository }),
    ),
  };
  const service = new AccountingSyncHistoryService(
    workspaceOrmManager as never,
    {
      resolveRoleId: jest.fn(async () => 'role-1'),
      resolveSettingsAuthority: jest.fn(async () =>
        options.technical === true ? 'SETTINGS_ROLE' : null,
      ),
    } as never,
  );
  const ledgerQuery = () =>
    builders.find(
      (log) =>
        log.objectName === 'accountingSyncOperation' &&
        log.alias === 'history' &&
        log.take !== undefined,
    );

  return { service, builders, finds, getRepository, ledgerQuery };
};

type PageResult = {
  success: boolean;
  total: number;
  canViewTechnical: boolean;
  operations: {
    subject: unknown;
    connection: unknown;
    errorCode: string | null;
    technical: unknown;
  }[];
};

describe('parseAccountingSyncHistoryQuery', () => {
  it('accepts the documented filters and defaults', () => {
    expect(parseAccountingSyncHistoryQuery({})).toEqual({
      valid: true,
      query: {
        search: '',
        kinds: [],
        states: [],
        connectionId: null,
        createdFrom: null,
        createdTo: null,
        page: 1,
        pageSize: 25,
      },
    });
    expect(
      parseAccountingSyncHistoryQuery({
        createdFrom: '2026-12-01T00:00:00.000Z',
        createdTo: '2026-12-21T23:59:59Z',
        connectionId: connectionId.toUpperCase(),
      }),
    ).toMatchObject({ valid: true, query: { connectionId } });
  });

  it.each([
    [{ kinds: ['ITEM_DELETE'] }, 'kinds'],
    [{ kinds: 'PARTY_CREATE' }, 'kinds'],
    [{ states: 'FAILED_FINAL' }, 'states'],
    [{ pageSize: 30 }, 'pageSize'],
    [{ pageSize: '25' }, 'pageSize'],
    [{ page: 0 }, 'page'],
    [{ page: 1.5 }, 'page'],
    [{ page: '2' }, 'page'],
    [{ search: 'x'.repeat(101) }, 'search'],
    [{ search: 'a\u0000b' }, 'search'],
    [{ search: 7 }, 'search'],
    [{ connectionId: 'not-a-uuid' }, 'connectionId'],
    [{ connectionId: 42 }, 'connectionId'],
    [{ createdFrom: 'yesterday' }, 'createdFrom'],
    [{ createdFrom: '2026-12-01' }, 'createdFrom'],
    [{ createdFrom: '2026-02-31T00:00:00.000Z' }, 'createdFrom'],
    [{ createdTo: '1890-01-01T00:00:00.000Z' }, 'createdTo'],
    [{ createdTo: 20261221 }, 'createdTo'],
    [
      {
        createdFrom: '2026-12-21T00:00:00.000Z',
        createdTo: '2026-12-01T00:00:00.000Z',
      },
      'dateRange',
    ],
  ])('refuses a malformed filter %# and names the field', (input, field) => {
    expect(parseAccountingSyncHistoryQuery(input)).toEqual({
      valid: false,
      field,
    });
  });
});

describe('AccountingSyncHistoryService.page', () => {
  it('refuses a caller that is not a signed-in member', async () => {
    const { service, getRepository } = setup();

    expect(
      await service.page({}, { type: 'apiKey' } as WorkspaceAuthContext),
    ).toEqual({ success: false, code: 'FORBIDDEN' });
    expect(getRepository).not.toHaveBeenCalled();
  });

  it('names the malformed field instead of ignoring it', async () => {
    const { service } = setup();

    expect(
      await service.page({ createdFrom: 'yesterday' }, userAuth),
    ).toEqual({ success: false, code: 'INVALID_INPUT', field: 'createdFrom' });
  });

  it('filters, orders deterministically and pages on the server with an exact total', async () => {
    const { service, ledgerQuery } = setup({
      accountingSyncOperation: { rows: [operation({})], total: 64 },
    });

    const result = (await service.page(
      {
        kinds: ['CATALOG_ITEM_CREATE'],
        states: ['SUCCEEDED'],
        connectionId,
        page: 3,
        pageSize: 25,
      },
      userAuth,
    )) as PageResult;
    const query = ledgerQuery();

    expect(result).toMatchObject({ success: true, total: 64 });
    expect(query).toMatchObject({
      order: ['history.createdAt DESC', 'history.id DESC'],
      skip: 50,
      take: 25,
    });
    expect(query?.conditions[0]).toContain(connectionId);
    expect(query?.selected).not.toContain('payloadSnapshot');
  });

  it('keeps technical diagnostics from readers without accounting settings authority', async () => {
    const reader = setup({
      accountingSyncOperation: { rows: [operation({})] },
    });
    const readerResult = (await reader.service.page({}, userAuth)) as PageResult;

    expect(readerResult.canViewTechnical).toBe(false);
    expect(readerResult.operations[0].technical).toBeNull();
    expect(reader.ledgerQuery()?.selected).not.toEqual(
      expect.arrayContaining(['correlationId']),
    );

    const administrator = setup(
      { accountingSyncOperation: { rows: [operation({})] } },
      { technical: true },
    );
    const administratorResult = (await administrator.service.page(
      {},
      userAuth,
    )) as PageResult;

    expect(administratorResult.canViewTechnical).toBe(true);
    expect(administratorResult.operations[0].technical).toEqual({
      internalEntityId: liveItemId,
      internalRevision: null,
      correlationId: 'corr-1',
      payloadFingerprint: 'fp',
    });
  });

  it('resolves names with one batched read per object type and only calls a record deleted when that is certain', async () => {
    const { service, finds } = setup({
      accountingSyncOperation: {
        rows: [
          operation({ internalEntityId: liveItemId }),
          operation({
            internalEntityId: deletedItemId,
            state: 'FAILED_FINAL',
            errorCode: 'MONEY_UNIT_UNCONFIRMED',
          }),
          operation({ internalEntityId: goneItemId }),
          operation({ internalEntityId: personId, kind: 'PARTY_CREATE' }),
          operation({
            internalEntityId: quotationId,
            kind: 'QUOTATION_REVISION_PUSH',
          }),
        ],
      },
      catalogItem: {
        rows: [
          { id: liveItemId, name: 'پیچ ۱۰', deletedAt: null },
          {
            id: deletedItemId,
            name: 'مهره ۸',
            deletedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      },
      person: {
        rows: [{ id: personId, name: { firstName: 'علی', lastName: 'رضایی' } }],
      },
      quotation: { rows: [{ id: quotationId, quotationNumber: 'Q-1405-0085' }] },
    });

    const result = (await service.page({}, userAuth)) as PageResult;

    expect(result.operations.map((row) => row.subject)).toEqual([
      { family: 'ITEM', status: 'FOUND', name: 'پیچ ۱۰' },
      { family: 'ITEM', status: 'DELETED', name: 'مهره ۸' },
      { family: 'ITEM', status: 'MISSING', name: null },
      { family: 'CUSTOMER', status: 'FOUND', name: 'علی رضایی' },
      { family: 'DOCUMENT', status: 'FOUND', name: 'Q-1405-0085' },
    ]);
    expect(result.operations[1].errorCode).toBe('MONEY_UNIT_UNCONFIRMED');
    expect(
      ['catalogItem', 'person', 'company', 'quotation'].map(
        (objectName) =>
          finds.filter((find) => find.objectName === objectName).length,
      ),
    ).toEqual([1, 1, 1, 1]);
  });

  it('reports a record hidden by a record-level rule as unavailable, not deleted', async () => {
    const { service } = setup({
      accountingSyncOperation: { rows: [operation({ internalEntityId: goneItemId })] },
      catalogItem: { gated: true, rows: [] },
    });

    const result = (await service.page({}, userAuth)) as PageResult;

    expect(result.operations[0].subject).toEqual({
      family: 'ITEM',
      status: 'UNAVAILABLE',
      name: null,
    });
  });

  it('marks names behind a denied object or field as unavailable instead of borrowing them', async () => {
    const deniedObject = setup({
      accountingSyncOperation: { rows: [operation({})] },
      catalogItem: { objectDenied: true },
    });
    const deniedField = setup({
      accountingSyncOperation: { rows: [operation({})] },
      catalogItem: {
        deniedColumns: ['name'],
        rows: [{ id: liveItemId, name: 'پیچ ۱۰' }],
      },
    });

    for (const { service, finds } of [deniedObject, deniedField]) {
      const result = (await service.page({}, userAuth)) as PageResult;

      expect(result.operations[0].subject).toEqual({
        family: 'ITEM',
        status: 'UNAVAILABLE',
        name: null,
      });
      expect(finds.some((find) => find.objectName === 'catalogItem')).toBe(
        false,
      );
    }
  });

  it('keeps a readable company name when people are hidden, and vice versa', async () => {
    const rows = [
      operation({ internalEntityId: personId, kind: 'PARTY_CREATE' }),
      operation({ internalEntityId: companyId, kind: 'PARTY_UPDATE' }),
    ];
    const peopleHidden = setup({
      accountingSyncOperation: { rows },
      person: { objectDenied: true },
      company: { rows: [{ id: companyId, name: 'شرکت نمونه' }] },
    });
    const companiesHidden = setup({
      accountingSyncOperation: { rows },
      person: { rows: [{ id: personId, nameFirstName: 'علی', nameLastName: 'رضایی' }] },
      company: { objectDenied: true },
    });

    const withoutPeople = (await peopleHidden.service.page(
      {},
      userAuth,
    )) as PageResult;
    const withoutCompanies = (await companiesHidden.service.page(
      {},
      userAuth,
    )) as PageResult;

    expect(withoutPeople.operations.map((row) => row.subject)).toEqual([
      { family: 'CUSTOMER', status: 'UNAVAILABLE', name: null },
      { family: 'CUSTOMER', status: 'FOUND', name: 'شرکت نمونه' },
    ]);
    expect(withoutCompanies.operations.map((row) => row.subject)).toEqual([
      { family: 'CUSTOMER', status: 'FOUND', name: 'علی رضایی' },
      { family: 'CUSTOMER', status: 'UNAVAILABLE', name: null },
    ]);
  });

  it('refuses the register when the role may not read the ledger', async () => {
    const { service } = setup({
      accountingSyncOperation: { objectDenied: true },
    });

    expect(await service.page({}, userAuth)).toEqual({
      success: false,
      code: 'PERMISSION_DENIED',
    });
  });

  it('drops an unreadable ledger column and refuses a filter on it', async () => {
    const { service, ledgerQuery } = setup({
      accountingSyncOperation: {
        deniedColumns: ['connectionId'],
        rows: [operation({})],
      },
    });

    const result = (await service.page({}, userAuth)) as PageResult;

    expect(ledgerQuery()?.selected).not.toContain('connectionId');
    expect(result.operations[0].connection).toEqual({
      status: 'UNAVAILABLE',
      name: null,
    });
    expect(await service.page({ connectionId }, userAuth)).toEqual({
      success: false,
      code: 'PERMISSION_DENIED',
    });
  });

  it('labels each row with its own connection, including deactivated and removed ones', async () => {
    const { service, finds } = setup({
      accountingSyncOperation: {
        rows: [
          operation({ connectionId }),
          operation({ connectionId: deletedConnectionId }),
          operation({ connectionId: goneConnectionId }),
          operation({ connectionId: null }),
        ],
      },
      accountingConnection: {
        rows: [
          { id: connectionId, name: 'اتصال آزمایشی', deletedAt: null },
          {
            id: deletedConnectionId,
            name: 'اتصال قدیمی',
            deletedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      },
    });

    const result = (await service.page({}, userAuth)) as PageResult;
    const connectionRead = finds.find(
      (find) => find.objectName === 'accountingConnection',
    );

    expect(result.operations.map((row) => row.connection)).toEqual([
      { status: 'FOUND', name: 'اتصال آزمایشی' },
      { status: 'DELETED', name: 'اتصال قدیمی' },
      { status: 'MISSING', name: null },
      { status: 'NONE', name: null },
    ]);
    expect(connectionRead?.options).toMatchObject({
      select: { id: true, name: true, deletedAt: true },
      withDeleted: true,
    });
    expect(connectionRead?.options).not.toHaveProperty('take');
  });

  it('searches every entity family inside the database, scoped to its own operation kinds', async () => {
    const { service, ledgerQuery, finds } = setup({
      accountingSyncOperation: { rows: [] },
    });

    await service.page({ search: 'علی رضایی', states: ['SUCCEEDED'] }, userAuth);

    const query = ledgerQuery();
    const search = query?.conditions[1] ?? '';

    expect(search).toContain('"history"."externalDocumentId" ILIKE');
    expect(search).toMatch(
      /"history"\."kind" IN \(:\.\.\.historyKindsITEM\) AND \("history"\."internalEntityId" IN \(SELECT FROM catalogItem/,
    );
    expect(search).toMatch(
      /"history"\."kind" IN \(:\.\.\.historyKindsCUSTOMER\) AND \("history"\."internalEntityId" IN \(SELECT FROM person.* OR "history"\."internalEntityId" IN \(SELECT FROM company/,
    );
    expect(search).toContain('CONCAT_WS(\' \', "history_match_person"."nameFirstName", "history_match_person"."nameLastName")');
    expect(search).toContain('CONCAT_WS(\' \', "history_match_person"."nameLastName", "history_match_person"."nameFirstName")');
    expect(query?.parameters).toMatchObject({
      historyKindsITEM: [
        'CATALOG_ITEM_CREATE',
        'CATALOG_ITEM_UPDATE',
        'CATALOG_ITEM_DEACTIVATE',
      ],
      historyKindsCUSTOMER: ['PARTY_CREATE', 'PARTY_UPDATE'],
      historyKindsDOCUMENT: ['QUOTATION_REVISION_PUSH'],
      historyMatch_person: '%علی رضایی%',
    });
    expect(finds).toEqual([]);
  });

  it('never searches a field or object the role may not read', async () => {
    const { service, ledgerQuery } = setup({
      accountingSyncOperation: { rows: [] },
      catalogItem: { deniedColumns: ['sku'] },
      person: { objectDenied: true },
      quotation: { gated: true },
    });

    await service.page({ search: 'SKU-1' }, userAuth);

    const search = ledgerQuery()?.conditions[1] ?? '';

    expect(search).toContain('"history_match_item"."name" ILIKE');
    expect(search).not.toContain('"history_match_item"."sku"');
    expect(search).not.toContain('SELECT FROM person');
    expect(search).toContain('SELECT FROM company');
    expect(search).toMatch(/SELECT FROM quotation .* AND rls/);
  });

  it('matches nothing when no searchable column is readable', async () => {
    const { service, ledgerQuery } = setup({
      accountingSyncOperation: {
        deniedColumns: ['externalDocumentId', 'name', 'internalEntityId'],
        rows: [],
      },
    });

    await service.page({ search: 'x' }, userAuth);

    expect(ledgerQuery()?.conditions[1]).toBe('1 = 0');
  });
});

describe('AccountingSyncHistoryService.connectionOptions', () => {
  it('lists ids and names only, including deactivated connections, and says when the list is longer', async () => {
    const rows = Array.from({ length: 501 }, (_, index) => ({
      id: `${String(index).padStart(8, '0')}-0000-4000-8000-000000000000`,
      name: `اتصال ${index}`,
      deletedAt: index === 0 ? '2026-11-01T00:00:00.000Z' : null,
    }));
    const { service, finds } = setup({ accountingConnection: { rows } });

    const result = (await service.connectionOptions({}, userAuth)) as {
      hasMore: boolean;
      connections: { deleted: boolean }[];
    };

    expect(result.hasMore).toBe(true);
    expect(result.connections).toHaveLength(500);
    expect(result.connections[0].deleted).toBe(true);
    expect(finds[0].options).toMatchObject({
      select: { id: true, name: true, deletedAt: true },
      withDeleted: true,
      take: 501,
    });
  });

  it('refuses a role that may not read connections', async () => {
    const { service } = setup({ accountingConnection: { objectDenied: true } });

    expect(await service.connectionOptions({}, userAuth)).toEqual({
      success: false,
      code: 'PERMISSION_DENIED',
    });
  });
});
