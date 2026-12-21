import { describe, expect, it, vi } from 'vitest';

import { ASAN_ADAPTER_CONTRACT_VERSION } from 'src/domain/accounting/adapter-contract';
import { ASAN_ENDPOINTS, buildAsanUrl } from 'src/domain/accounting/adapters/asan/asan-endpoints';
import { createAsanFixtureWriteTransport, asanFixtureBodyHash, type AsanFixtureWriteClaim, type AsanFixtureWriteScope } from 'src/domain/accounting/adapters/asan/asan-fixture-write-transport';

const scope: AsanFixtureWriteScope = {
  workspaceId: 'fixture-workspace', connectionId: 'fixture-connection',
  baseUrl: 'https://fixture.example/api', ipv4: '93.184.216.34',
  remoteUserId: '7', datasetId: 'fixture-dataset',
  generation: 'a1b2c3d4-1111-4111-8111-111111111111',
  contractVersion: ASAN_ADAPTER_CONTRACT_VERSION,
};
const body = JSON.stringify({
  UserID: 7, CustomerID: 42, FactorDate: 14050930, Description: 'fixture',
  VisitorID: 0, FactorNumber: 0,
  FactorDetails: [{ ProductID: 1, Count: 1, Price: 200, StorageID: 0 }],
});
const approval: AsanFixtureWriteClaim = {
  ...scope, operationId: 'fixture-operation', actorId: 'fixture-user',
  method: 'POST', route: ASAN_ENDPOINTS.registerProforma, bodySha256: asanFixtureBodyHash(body),
};
const url = buildAsanUrl({ baseUrl: scope.baseUrl, path: approval.route });
const init = { method: 'POST', headers: {}, body };
const dependencies = () => ({
  consumeClaim: vi.fn(async (_claim: Readonly<AsanFixtureWriteClaim>) => true),
  fixture: vi.fn(async (_request: { route: string; body: string; operationId: string }) =>
    ({ ok: true, status: 200, text: async () => '501' })),
});

describe('fixture-only Asan write transport', () => {
  it('is OFF by default and refuses changed destination/user/dataset/generation/contract and unreviewed body', async () => {
    const deps = dependencies();
    const off = createAsanFixtureWriteTransport({ approval, scope, ...deps });
    await expect(off(url, init)).rejects.toThrow('not authorized');
    for (const changed of [
      { workspaceId: 'other' }, { remoteUserId: '9' }, { connectionId: 'other' },
      { datasetId: 'other' }, { generation: 'a1b2c3d4-2222-4222-8222-222222222222' },
      { ipv4: '10.0.0.1' }, { baseUrl: 'https://other.example/api' }, { contractVersion: 'old' },
    ]) {
      const transport = createAsanFixtureWriteTransport({ enabled: true, approval, scope: { ...scope, ...changed }, ...deps });
      await expect(transport(url, init)).rejects.toThrow('not authorized');
    }
    const transport = createAsanFixtureWriteTransport({ enabled: true, approval, scope, ...deps });
    await expect(transport(url + '?UserID=8', init)).rejects.toThrow('not authorized');
    await expect(transport(url, { ...init, method: 'GET' })).rejects.toThrow('not authorized');
    await expect(transport(url, { ...init, body: body.replace('"Price":200', '"Price":201') })).rejects.toThrow('not authorized');
    await expect(transport(buildAsanUrl({ baseUrl: scope.baseUrl, path: ASAN_ENDPOINTS.registerSale }), init)).rejects.toThrow('not authorized');
    expect(deps.consumeClaim).not.toHaveBeenCalled();
    expect(deps.fixture).not.toHaveBeenCalled();
  });
  it('claims once before fixture execution, and an ambiguous response does not allow replay', async () => {
    const deps = dependencies();
    deps.fixture.mockRejectedValueOnce(new Error('timeout after fixture commit'));
    const transport = createAsanFixtureWriteTransport({ enabled: true, approval, scope, ...deps });
    await expect(transport(url, init)).rejects.toThrow('timeout');
    await expect(transport(url, init)).rejects.toThrow('not authorized');
    expect(deps.consumeClaim).toHaveBeenCalledTimes(1);
    expect(deps.fixture).toHaveBeenCalledTimes(1);
    expect(deps.consumeClaim.mock.invocationCallOrder[0]).toBeLessThan(deps.fixture.mock.invocationCallOrder[0]);

    deps.consumeClaim.mockResolvedValueOnce(false);
    const recreated = createAsanFixtureWriteTransport({ enabled: true, approval, scope, ...deps });
    await expect(recreated(url, init)).rejects.toThrow('claim not acquired');
    expect(deps.fixture).toHaveBeenCalledTimes(1);
  });
});
