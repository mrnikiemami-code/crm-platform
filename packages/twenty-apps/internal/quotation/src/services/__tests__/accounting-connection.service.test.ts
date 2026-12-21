import { describe, expect, it, vi } from 'vitest';

import { callAccountingSettingsAction } from 'src/data/accounting-settings-api';
import {
  buildAdapter,
  describeSecretStatus,
  loadConnectionByIdForHistory,
  loadConnections,
  loadConnectionsThroughServer,
  parseConnectionRecord,
  readAdapterSecrets,
  requireActiveAccountingConnection,
  resolveConnection,
  type AccountingConnectionRecord,
} from 'src/services/accounting-connection.service';
import { DEFAULT_FINANCIAL_SETTINGS } from 'src/domain/accounting/financial-contract';

vi.mock('src/data/accounting-settings-api', () => ({
  callAccountingSettingsAction: vi.fn(),
}));

const node = (overrides: Record<string, unknown> = {}) => ({
  id: 'conn-1',
  name: 'آسان کارخانه',
  adapterId: 'asan',
  adapterVersion: '2026-11-1',
  isActive: true,
  baseUrl: 'https://accounting.example',
  remoteUserId: '7',
  defaultStorageId: '2',
  moneyUnit: 'RIAL',
  transportApproved: true,
  specialCodes: { discount: true, duty: false, tax: true },
  healthState: 'OK',
  lastHealthCheckAt: '2026-11-21T08:00:00.000Z',
  lastHealthMessage: 'پاسخ داد',
  verificationState: 'LIVE_UNVERIFIED',
  ...overrides,
});

const edges = (...rows: Record<string, unknown>[]) => ({
  accountingConnections: { edges: rows.map((row) => ({ node: row })), pageInfo: { hasNextPage: false, endCursor: null } },
});

describe('connection record parsing', () => {
  it('reads a full record, keeping unconfirmed defaults for absent fields', () => {
    expect(parseConnectionRecord(node())).toEqual({
      id: 'conn-1',
      name: 'آسان کارخانه',
      adapterId: 'asan',
      adapterVersion: '2026-11-1',
      isActive: true,
      isDefault: false,
      settings: {
        baseUrl: 'https://accounting.example',
        remoteUserId: '7',
        defaultStorageId: '2',
        moneyUnit: 'RIAL',
        transportApproved: true,
        specialCodes: { discount: true, duty: false, tax: true },
        taxPolicyMappings: {},
        financial: DEFAULT_FINANCIAL_SETTINGS,
      },
      capabilities: null,
      healthState: 'OK',
      lastHealthCheckAt: '2026-11-21T08:00:00.000Z',
      lastHealthMessage: 'پاسخ داد',
      verificationState: 'LIVE_UNVERIFIED',
    });
  });

  it('drops a node without an id rather than inventing an empty connection', () => {
    expect(parseConnectionRecord(node({ id: '' }))).toBeNull();
  });

  it('reports an unknown health state as UNKNOWN', () => {
    expect(parseConnectionRecord(node({ healthState: '' }))?.healthState).toBe('UNKNOWN');
  });
});

describe('connection listing and resolution', () => {
  it('loads all connections through the record API', async () => {
    const execute = vi.fn(async () => edges(node(), node({ id: 'conn-2', isActive: false })));

    const connections = await loadConnections({ execute });

    expect(connections.map((connection) => connection.id)).toEqual(['conn-1', 'conn-2']);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('fails closed on an unreadable active flag and a duplicate scoped identity', async () => {
    expect(parseConnectionRecord(node({ isActive: undefined }))?.isActive).toBe(false);
    await expect(requireActiveAccountingConnection('conn-1', { execute: async () => edges(node(), node()) }))
      .resolves.toMatchObject({ ok: false, refusal: { code: 'INVALID_RESPONSE' } });
  });

  it('resolves the default on later pages, and refuses a repeating cursor', async () => {
    const first = { accountingConnections: { edges: [{ node: node() }], pageInfo: { hasNextPage: true, endCursor: 'next' } } };
    const execute = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(edges(node({ id: 'conn-2', isDefault: true })));
    expect(await resolveConnection({}, { execute })).toMatchObject({ ok: true, value: { id: 'conn-2' } });
    expect(await resolveConnection({}, { execute: async () => first })).toMatchObject({ ok: false, refusal: { code: 'INVALID_RESPONSE' } });
  });

  it('resolves the workspace default when no id is named', async () => {
    const execute = vi.fn(async () =>
      edges(
        node({ id: 'conn-1', isActive: true }),
        node({ id: 'conn-2', isActive: true, isDefault: true }),
      ),
    );

    const resolved = await resolveConnection({}, { execute });

    expect(resolved.ok && resolved.value.id).toBe('conn-2');
  });

  it('refuses when no workspace default exists instead of picking the first active row', async () => {
    const resolved = await resolveConnection(
      {},
      {
        execute: async () =>
          edges(
            node({ id: 'conn-1', isActive: true }),
            node({ id: 'conn-2', isActive: true }),
          ),
      },
    );

    expect(resolved).toMatchObject({
      ok: false,
      refusal: { code: 'ACCOUNTING_DESTINATION_REQUIRED' },
    });
  });

  it('refuses when nothing is configured instead of returning an empty object', async () => {
    const resolved = await resolveConnection({}, { execute: async () => edges() });

    expect(resolved).toMatchObject({
      ok: false,
      refusal: { code: 'ACCOUNTING_DESTINATION_REQUIRED' },
    });
  });

  it('refuses a named connection that does not exist', async () => {
    const resolved = await resolveConnection(
      { connectionId: 'missing' },
      { execute: async () => edges(node()) },
    );

    expect(resolved).toMatchObject({
      ok: false,
      refusal: { code: 'CONNECTION_NOT_FOUND' },
    });
  });

  it('loads a retired connection for history without reactivating it', async () => {
    const execute = vi.fn(async () =>
      edges(node({ id: 'conn-retired', isActive: false, isDefault: false })),
    );

    const loaded = await loadConnectionByIdForHistory('conn-retired', {
      execute,
    });

    expect(loaded).toMatchObject({
      ok: true,
      value: { id: 'conn-retired', isActive: false, isDefault: false },
    });
  });

  it('refuses retired connections for new work while history load still succeeds', async () => {
    const execute = vi.fn(async () =>
      edges(node({ id: 'conn-1', isActive: false })),
    );

    await expect(
      requireActiveAccountingConnection('conn-1', { execute }),
    ).resolves.toMatchObject({
      ok: false,
      refusal: { code: 'CONNECTION_INACTIVE' },
    });

    await expect(
      resolveConnection({ connectionId: 'conn-1' }, { execute }),
    ).resolves.toMatchObject({
      ok: false,
      refusal: { code: 'CONNECTION_INACTIVE' },
    });
  });

  // A regression guard, not a shape preference: the server hands the settings back in a
  // nested node, and reading the envelope instead made a saved unit, address and mock
  // profile come back as defaults, so the page looked like nothing had persisted.
  it('reads the saved settings from the nested node the server returns', async () => {
    vi.mocked(callAccountingSettingsAction).mockResolvedValueOnce({
      kind: 'OK',
      data: {
        connections: [
          {
            recordId: 'conn-server',
            name: 'UAT کدی',
            adapterId: 'mock',
            isActive: true,
            settings: {
              baseUrl: 'mock://local',
              remoteUserId: '',
              defaultStorageId: '',
              moneyUnit: 'TOMAN',
              transportApproved: false,
              specialCodes: {
                discount: false,
                duty: false,
                tax: false,
                taxPolicyMappings: { IR_VAT_9: 'TAX-01' },
              },
              financial: {
                baseCurrency: 'IRR',
                currencyMappings: { IRR: '1' },
                conversionRate: '',
                mockProfile: 'CODED',
              },
            },
            healthState: 'UNKNOWN',
            verificationState: 'MOCK',
          },
        ],
      },
    });

    const loaded = await loadConnectionsThroughServer({
      authorizationHeader: 'Bearer caller',
    });

    expect(loaded.ok).toBe(true);

    if (loaded.ok) {
      expect(loaded.value[0].settings).toMatchObject({
        baseUrl: 'mock://local',
        moneyUnit: 'TOMAN',
        taxPolicyMappings: { IR_VAT_9: 'TAX-01' },
        financial: {
          baseCurrency: 'IRR',
          currencyMappings: { IRR: '1' },
          mockProfile: 'CODED',
        },
      });
    }
  });
});

describe('credentials', () => {
  it('reads the tunnel token and transport approval from the environment only', () => {
    const secrets = readAdapterSecrets({
      ASAN_TUNNEL_TOKEN: 'secret',
      ASAN_TRANSPORT_APPROVED: 'true',
    });

    expect(secrets).toEqual({ tunnelToken: 'secret', allowInsecureTransport: true });
    expect(describeSecretStatus(secrets)).toEqual({
      tunnelTokenConfigured: true,
      insecureWritesApproved: false,
    });
  });

  it('treats an empty token as not configured', () => {
    const secrets = readAdapterSecrets({
      ASAN_TUNNEL_TOKEN: '',
      ASAN_TRANSPORT_APPROVED: 'false',
    });

    expect(secrets.tunnelToken).toBeUndefined();
    expect(describeSecretStatus(secrets)).toEqual({
      tunnelTokenConfigured: false,
      insecureWritesApproved: false,
    });
  });

  it('refuses to build an Asan adapter with no service address', () => {
    const record: AccountingConnectionRecord = {
      id: 'conn-1',
      name: 'آسان',
      adapterId: 'asan',
      adapterVersion: null,
      isActive: true,
      isDefault: false,
      settings: {
        baseUrl: '',
        remoteUserId: '',
        defaultStorageId: '',
        moneyUnit: 'UNCONFIRMED',
        transportApproved: false,
        specialCodes: { discount: false, duty: false, tax: false },
        taxPolicyMappings: {},
      },
      capabilities: null,
      healthState: 'UNKNOWN',
      lastHealthCheckAt: null,
      lastHealthMessage: null,
      verificationState: 'LIVE_UNVERIFIED',
    };

    expect(buildAdapter(record, { allowInsecureTransport: false })).toMatchObject({
      ok: false,
      refusal: { code: 'ADAPTER_NOT_CONFIGURED' },
    });
    const configured = { ...record, settings: { ...record.settings, baseUrl: 'https://accounting.example' } };
    expect(buildAdapter(configured, { allowInsecureTransport: false })).toMatchObject({
      ok: false, refusal: { code: 'ASAN_CONTRACT_RECHECK_REQUIRED' },
    });
    const current = { ...configured, settings: { ...configured.settings, remoteUserId: '7', transportApproved: true }, adapterVersion: '2026-11-2', datasetBindingId: 'fixture-dataset' };
    const binding = { connectionId: current.id, baseUrl: current.settings.baseUrl, ipv4: '93.184.216.34' };
    const noGeneration = buildAdapter(current, { allowInsecureTransport: false, approvedReadEnabled: true, approvedRead: binding });
    expect(noGeneration).toMatchObject({ ok: true, value: { writesEnabled: false } });
    if (noGeneration.ok) expect(noGeneration.value.readAccessScope).toBeUndefined();
    const first = buildAdapter(current, { allowInsecureTransport: false, approvedReadEnabled: true, approvedRead: binding, approvedReadRemoteUserId: current.settings.remoteUserId, approvedReadDatasetId: 'fixture-dataset',
      approvedReadGeneration: 'a1b2c3d4-1111-4111-8111-111111111111' });
    const second = buildAdapter(current, { allowInsecureTransport: false, approvedReadEnabled: true, approvedRead: binding, approvedReadRemoteUserId: current.settings.remoteUserId, approvedReadDatasetId: 'fixture-dataset',
      approvedReadGeneration: 'a1b2c3d4-2222-4222-8222-222222222222' });
    expect(first.ok && first.value.readAccessScope).toMatch(/^[a-f0-9]{64}$/);
    expect(second.ok && second.value.readAccessScope).toMatch(/^[a-f0-9]{64}$/);
    expect(first.ok && first.value.readAccessScope).not.toBe(second.ok && second.value.readAccessScope);
    const authorization = { allowInsecureTransport: false, approvedReadEnabled: true, approvedRead: binding,
      approvedReadGeneration: 'a1b2c3d4-1111-4111-8111-111111111111',
      approvedReadRemoteUserId: current.settings.remoteUserId, approvedReadDatasetId: 'fixture-dataset' };
    const revoked = buildAdapter(current, { ...authorization, approvedReadEnabled: false });
    expect(revoked.ok && revoked.value.readAccessScope).toBeUndefined();
    const unchecked = buildAdapter({ ...current, settings: { ...current.settings, transportApproved: false } }, authorization);
    expect(unchecked.ok && unchecked.value.readAccessScope).toBeUndefined();
    const inactive = buildAdapter({ ...current, isActive: false }, authorization);
    expect(inactive.ok && inactive.value.readAccessScope).toBeUndefined();
    const blankUser = buildAdapter({ ...current, settings: { ...current.settings, remoteUserId: '' } }, { ...authorization, approvedReadRemoteUserId: '' });
    expect(blankUser.ok && blankUser.value.readAccessScope).toBeUndefined();
    const changedUser = buildAdapter({ ...current, settings: { ...current.settings, remoteUserId: '999' } }, authorization);
    expect(changedUser.ok && changedUser.value.readAccessScope).toBeUndefined();
    const noDataset = buildAdapter(current, { ...authorization, approvedReadDatasetId: undefined });
    expect(noDataset.ok && noDataset.value.readAccessScope).toBeUndefined();
    const changedDataset = buildAdapter(current, { ...authorization, approvedReadDatasetId: 'another-dataset' });
    expect(changedDataset.ok && changedDataset.value.readAccessScope).toBeUndefined();
    const unbound = buildAdapter({ ...current, datasetBindingId: undefined }, authorization);
    expect(unbound.ok && unbound.value.readAccessScope).toBeUndefined();
  });
});

describe('read authorization boundary', () => {
  const record: AccountingConnectionRecord = {
    id: 'conn-1', name: 'آسان', adapterId: 'asan', adapterVersion: '2026-11-2', isActive: true, isDefault: false,
    datasetBindingId: 'fixture-dataset',
    settings: {
      baseUrl: 'https://accounting.example', remoteUserId: '7', defaultStorageId: '', moneyUnit: 'RIAL', transportApproved: true,
      specialCodes: { discount: false, duty: false, tax: false }, taxPolicyMappings: {},
    },
    capabilities: null, healthState: 'UNKNOWN', lastHealthCheckAt: null, lastHealthMessage: null, verificationState: 'LIVE_UNVERIFIED',
  };
  const env = {
    ASAN_APPROVED_READ_ENABLED: 'true', ASAN_APPROVED_READ_CONNECTION_ID: 'conn-1',
    ASAN_APPROVED_READ_BASE_URL: 'https://accounting.example', ASAN_APPROVED_READ_IPV4: '93.184.216.34',
    ASAN_APPROVED_READ_GENERATION: 'a1b2c3d4-1111-4111-8111-111111111111',
    ASAN_APPROVED_READ_REMOTE_USER_ID: '7', ASAN_APPROVED_READ_DATASET_ID: 'fixture-dataset',
  };
  const scopeFor = (variables: Record<string, string | undefined>, connection = record) => {
    const adapter = buildAdapter(connection, readAdapterSecrets(variables));
    return adapter.ok ? adapter.value.readAccessScope : 'REFUSED';
  };

  it('authorizes only the exact workspace binding with the switch set to exactly true', () => {
    expect(scopeFor(env)).toMatch(/^[a-f0-9]{64}$/);
    for (const value of [undefined, '', 'TRUE', '1', 'yes', ' true']) {
      expect(scopeFor({ ...env, ASAN_APPROVED_READ_ENABLED: value })).toBeUndefined();
    }
    for (const changed of [
      { ASAN_APPROVED_READ_CONNECTION_ID: 'conn-2' },
      { ASAN_APPROVED_READ_BASE_URL: 'https://other.example' },
      { ASAN_APPROVED_READ_IPV4: '10.0.0.5' },
      { ASAN_APPROVED_READ_IPV4: '127.0.0.1' },
      { ASAN_APPROVED_READ_GENERATION: 'not-a-uuid' },
      { ASAN_APPROVED_READ_REMOTE_USER_ID: '0' },
    ]) expect(scopeFor({ ...env, ...changed })).toBeUndefined();
    expect(scopeFor(env, { ...record, id: 'conn-2' })).toBeUndefined();
    expect(scopeFor(env, { ...record, settings: { ...record.settings, baseUrl: 'https://other.example' } })).toBeUndefined();
  });

  it('gives a rotated generation, pin or dataset a different cache scope', () => {
    const original = scopeFor(env);
    expect(scopeFor({ ...env, ASAN_APPROVED_READ_GENERATION: 'a1b2c3d4-2222-4222-8222-222222222222' })).not.toBe(original);
    expect(scopeFor({ ...env, ASAN_APPROVED_READ_IPV4: '93.184.216.35' })).not.toBe(original);
    expect(scopeFor({ ...env, ASAN_APPROVED_READ_DATASET_ID: 'dataset-2' }, { ...record, datasetBindingId: 'dataset-2' })).not.toBe(original);
  });

  it('makes no network call of any kind without approval', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const adapter = buildAdapter(record, readAdapterSecrets({ ...env, ASAN_APPROVED_READ_ENABLED: undefined, ASAN_TUNNEL_TOKEN: 'fixture-token' }));
    expect(adapter.ok).toBe(true);
    if (!adapter.ok) return;
    expect(adapter.value.readAccessScope).toBeUndefined();
    expect(adapter.value.writesEnabled).toBe(false);
    expect(await adapter.value.testConnection()).toMatchObject({ ok: true, value: { kind: 'UNREACHABLE', latencyMs: 0,
      code: 'TRANSPORT_ERROR', detail: expect.stringContaining('has not been wired') } });
    expect(await adapter.value.listItems()).toMatchObject({ ok: false, refusal: { code: 'ASAN_TRANSPORT_UNAVAILABLE' } });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});