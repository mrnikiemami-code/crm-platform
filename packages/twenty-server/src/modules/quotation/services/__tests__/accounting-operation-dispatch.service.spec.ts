import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { AccountingOperationDispatchService, ACCOUNTING_OPERATION_ACTIONS } from 'src/modules/quotation/services/accounting-operation-dispatch.service';

const auth = {
  type: 'user', workspace: { id: 'ws-1' }, user: { id: 'u-1' }, userWorkspaceId: 'uw-1',
  workspaceMemberId: 'wm-1', workspaceMember: { name: { firstName: 'Pilot', lastName: 'A' } },
} as unknown as WorkspaceAuthContext;

type LedgerRow = { id: string; connectionId: string; state: string };

const setup = (authority: string | null, legacy = false, visible = true, ledgerRows: LedgerRow[] = []) => {
  const execute = jest.fn(async (): Promise<{ status: string; data: Record<string, unknown> }> => ({ status: 'SUCCESS', data: { success: true } }));
  const cache = { getOrRecompute: jest.fn(async () => ({
    flatLogicFunctionMaps: { byUniversalIdentifier: {
      'b257fa8c-38a4-5cec-ba65-0cf27634abf9': { id: 'import-fn', applicationId: 'app', httpRouteTriggerSettings: legacy ? {} : null },
      'f55e7a5a-81af-562c-b96b-1f95fb102ec7': { id: 'outbound-fn', applicationId: 'app', httpRouteTriggerSettings: null },
    } },
    flatApplicationMaps: { byId: { app: { universalIdentifier: 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb' } } },
  })) };
  const lock = jest.fn(async () => undefined);
  const ledgerFind = jest.fn(async () => ledgerRows);
  const repository = () => ({ findOne: jest.fn(async () => visible ? { id: 'q-1' } : null), find: ledgerFind });
  const manager = {
    runInWorkspaceTransaction: jest.fn(async (work: (scope: unknown) => Promise<unknown>) =>
      work({ workspaceId: 'ws-1', executeRawQuery: lock, getRepository: jest.fn(repository) })),
    executeInWorkspaceContext: jest.fn(async (work: () => Promise<unknown>) => work()),
    getRepository: jest.fn(repository),
  };
  const apply = jest.fn(async () => ({ success: true, outcome: { createdParties: 1 } }));
  const applyItems = jest.fn(async () => ({ success: true, outcome: { createdItems: 1 } }));
  const partyOutbound = { run: jest.fn(async () => ({ success: true, preview: {} })) };
  const customerFinance = {
    read: jest.fn(async () => ({ success: true, observation: {} })),
    reconcile: jest.fn(async () => ({ success: true, observation: {} })),
    appendAccessEvent: jest.fn(async () => undefined),
  };
  const service = new AccountingOperationDispatchService(
    cache as never, { execute } as never,
    { resolveSettingsAuthority: jest.fn(async () => authority), resolveRoleId: jest.fn(async () => 'role-1') } as never,
    manager as never, { apply } as never, { apply: applyItems } as never, partyOutbound as never, customerFinance as never,
  );
  return { service, execute, manager, apply, applyItems, lock, partyOutbound, customerFinance, ledgerFind };
};

describe('accounting operation boundary', () => {
  it('keeps health dispatch private and applies settings authority before invoking it', async () => {
    expect(ACCOUNTING_OPERATION_ACTIONS).not.toContain('accounting-internal-probe-connection');
    const denied = setup(null);
    expect(await denied.service.dispatch('accounting-internal-probe-connection', { connectionId: 'c' }, auth))
      .toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(denied.execute).not.toHaveBeenCalled();
    const granted = setup('SETTINGS_ROLE');
    expect(await granted.service.dispatch('accounting-internal-probe-connection', { connectionId: 'c' }, auth))
      .toEqual({ success: true });
    expect(granted.execute).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'ws-1',
      logicFunctionId: 'import-fn', payload: expect.objectContaining({ body: { connectionId: 'c', action: 'probe-connection' } }) }));
  });

  it('refuses unattended customer writes before dispatch', async () => {
    const { service, execute } = setup('SETTINGS_ROLE');
    const app = { type: 'application', workspace: { id: 'ws-1' }, application: { universalIdentifier: 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb' } } as WorkspaceAuthContext;
    expect(await service.dispatch('accounting-import-apply-parties', { connectionId: 'c' }, app)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('uses the private read-only planner and original Nest caller for customer writes', async () => {
    const { service, execute, apply } = setup('SETTINGS_ROLE');
    const plan = { rows: [], refused: [] };
    execute.mockResolvedValueOnce({ status: 'SUCCESS', data: { success: true, plan } } as never);
    await expect(service.dispatch('accounting-import-apply-parties', {
      connectionId: 'c', selections: [{ externalPartyId: '001', createNew: true }], plan: { injected: true },
    }, auth)).resolves.toMatchObject({ success: true, outcome: { createdParties: 1 } });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ body: {
      connectionId: 'c', selections: [{ externalPartyId: '001', createNew: true }], allowRemoteVersionUpdate: false, action: 'prepare-parties',
    } }) }));
    expect(execute).not.toHaveBeenCalledWith(expect.objectContaining({ userId: expect.anything() }));
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ authContext: auth, plan }));
  });
  it('uses the private prepared item plan and original user, never a caller-injected plan', async () => {
    const { service, execute, applyItems } = setup('SETTINGS_ROLE');
    const selections = [{ externalItemId: '001', expectedRemoteVersion: 'v1', unitRecordId: 'unit-1', kind: 'PRODUCT' }];
    const plan = { connectionId: 'c', rows: [], refused: [] };
    execute.mockResolvedValueOnce({ status: 'SUCCESS', data: { success: true, plan } } as never);
    await expect(service.dispatch('accounting-import-apply-items', { connectionId: 'c', selections, applyPrices: true, plan: { injected: true } }, auth))
      .resolves.toMatchObject({ success: true });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ body: {
      connectionId: 'c', selections, applyPrices: true, allowRemoteVersionUpdate: false, action: 'prepare-items',
    } }) }));
    expect(applyItems).toHaveBeenCalledWith(expect.objectContaining({ plan, authContext: auth }));
  });

  it('passes only a parsed customer selection to the original-user outbound authority', async () => {
    const { service, execute, partyOutbound } = setup('SETTINGS_ROLE');
    const input = { connectionId: '11111111-1111-4111-8111-111111111111', internalPartyId: '22222222-2222-4222-8222-222222222222', partyType: 'PERSON', profile: { fullName: 'injected' } };
    expect(await service.dispatch('accounting-outbound-preview-party-push', input, auth)).toMatchObject({ success: true });
    expect(partyOutbound.run).toHaveBeenCalledWith({ connectionId: input.connectionId, internalPartyId: input.internalPartyId, partyType: 'PERSON' }, false, auth, expect.any(Function));
    expect(execute).not.toHaveBeenCalled();
  });

  it('routes finance reads only through the original-user linked-customer authority', async () => {
    const input = { connectionId: '11111111-1111-4111-8111-111111111111', internalPartyId: '22222222-2222-4222-8222-222222222222', partyType: 'PERSON', report: 'SUMMARY', externalPartyId: '999' };
    const denied = setup(null);
    expect(await denied.service.dispatch('accounting-outbound-customer-finance', input, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(denied.customerFinance.read).not.toHaveBeenCalled();
    const granted = setup('SETTINGS_ROLE');
    expect(await granted.service.dispatch('accounting-outbound-customer-finance', input, auth)).toMatchObject({ success: true });
    expect(granted.customerFinance.read).toHaveBeenCalledWith({
      connectionId: input.connectionId, internalPartyId: input.internalPartyId, partyType: 'PERSON', report: 'SUMMARY',
    }, auth, expect.any(Function));
    expect(granted.execute).not.toHaveBeenCalled();
  });

  it('requires both settings authority and quotation visibility for reconciliation', async () => {
    const input = { connectionId: 'c', quotationId: 'q-1', operationId: 'op-1', replay: true };
    const denied = setup(null);
    expect(await denied.service.dispatch('accounting-outbound-reconcile-quotation', input, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(denied.customerFinance.reconcile).not.toHaveBeenCalled();
    const hidden = setup('SETTINGS_ROLE', false, false);
    expect(await hidden.service.dispatch('accounting-outbound-reconcile-quotation', input, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(hidden.customerFinance.reconcile).not.toHaveBeenCalled();
    const granted = setup('SETTINGS_ROLE');
    expect(await granted.service.dispatch('accounting-outbound-reconcile-quotation', input, auth)).toMatchObject({ success: true });
    expect(granted.customerFinance.reconcile).toHaveBeenCalledWith({ connectionId: 'c', quotationId: 'q-1', operationId: 'op-1' }, auth, expect.any(Function));
    expect(granted.execute).not.toHaveBeenCalled();
  });

  it('holds the workspace work lock before executing a mutating private operation', async () => {
    const { service, execute, lock } = setup('SETTINGS_ROLE');
    execute.mockImplementationOnce(async () => {
      expect(lock).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock_shared(hashtext($1))',
        ['quotation-accounting-connection:ws-1']);
      return { status: 'SUCCESS', data: { success: true } };
    });
    expect(await service.dispatch('accounting-outbound-execute-quotation-export',
      { connectionId: 'c', quotationId: 'q-1', expectedFingerprint: 'f'.repeat(64) }, auth)).toEqual({ success: true });
    expect(lock).toHaveBeenCalledTimes(3);
    expect(lock).toHaveBeenNthCalledWith(2, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['accounting-quotation-work', 'ws-1', 'q-1'])]);
    // The mock vendor's single-document state is serialised last, after every narrower lock.
    expect(lock).toHaveBeenNthCalledWith(3, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['accounting-mock-vendor-state', 'ws-1', 'c'])]);
  });

  it('serialises mock vendor writes for item push and not for read-only previews', async () => {
    const { service, execute, lock } = setup('SETTINGS_ROLE');
    execute.mockResolvedValue({ status: 'SUCCESS', data: { success: true } });
    await service.dispatch('accounting-outbound-execute-item-push', { connectionId: 'c', itemId: 'i' }, auth);
    expect(lock).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['accounting-mock-vendor-state', 'ws-1', 'c'])]);
    lock.mockClear();
    await service.dispatch('accounting-outbound-preview-item-push', { connectionId: 'c', itemId: 'i' }, auth);
    expect(lock).not.toHaveBeenCalled();
  });

  it('shows a record link to readers but keeps actions and history behind settings authority', async () => {
    const input = { partyType: 'PERSON', internalPartyId: '22222222-2222-4222-8222-222222222222' };
    const link = { id: 'l1', connectionId: 'c1', externalPartyId: '701', externalCode: '701', syncStatus: 'LINKED', remoteVersion: 'v', lastSyncedAt: null };
    const withRepositories = (authority: string | null, customer: unknown) => {
      const context = setup(authority);
      const operations = jest.fn(async () => [{ id: 'op', kind: 'PARTY_CREATE', state: 'SUCCEEDED' }, { id: 'item-op', kind: 'CATALOG_ITEM_CREATE', state: 'SUCCEEDED' }]);
      context.manager.getRepository.mockImplementation(((name: string) => ({
        findOne: jest.fn(async () => customer),
        find: name === 'accountingPartyLink' ? jest.fn(async () => [link]) : name === 'accountingSyncOperation' ? operations
          : jest.fn(async () => [{ id: 'c1', name: 'Mock', adapterId: 'mock', isActive: true, isDefault: true }]),
      })) as never);
      return { ...context, operations };
    };
    const limited = withRepositories(null, { id: input.internalPartyId, updatedAt: '2026-12-01T00:00:00.000Z' });
    expect(await limited.service.dispatch('accounting-import-party-record-status', input, auth)).toMatchObject({
      success: true, canManage: false, links: [{ externalPartyId: '701' }], connections: [], operations: [] });
    expect(limited.operations).not.toHaveBeenCalled();
    const manager = withRepositories('SETTINGS_ROLE', { id: input.internalPartyId, updatedAt: '2026-12-01T00:00:00.000Z' });
    expect(await manager.service.dispatch('accounting-import-party-record-status', input, auth)).toMatchObject({
      success: true, canManage: true, links: [{ connectionName: 'Mock' }], operations: [{ id: 'op' }] });
    const hidden = withRepositories('SETTINGS_ROLE', null);
    expect(await hidden.service.dispatch('accounting-import-party-record-status', input, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    const app = { type: 'application', workspace: { id: 'ws-1' }, application: { universalIdentifier: 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb' } } as WorkspaceAuthContext;
    expect(await manager.service.dispatch('accounting-import-party-record-status', input, app)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(manager.execute).not.toHaveBeenCalled();
  });

  it('projects customer preview rows to identity and review fields only', async () => {
    const { service, execute } = setup('SETTINGS_ROLE');
    execute.mockResolvedValue({ status: 'SUCCESS', data: { success: true, page: { rows: [{
      externalPartyId: '701', fullName: 'نام', decision: 'IN_SYNC', conflictCode: null, profileChanges: [], crmUpdatedAt: '2026-12-01T00:00:00.000Z',
      creditLimitExact: '9000', settlementDays: 30, sourceObservation: { priceListId: '1' }, paymentTermsCode: 'x', detailLedgerCode: '1',
    }] } } });
    const result = await service.dispatch('accounting-import-preview-parties-page', { connectionId: 'c' }, auth) as { page: { rows: Record<string, unknown>[] } };
    expect(result.page.rows[0]).toEqual({ externalPartyId: '701', fullName: 'نام', decision: 'IN_SYNC', conflictCode: null, profileChanges: [], crmUpdatedAt: '2026-12-01T00:00:00.000Z' });
  });

  it('denies linked inventory without settings authority and rejects unattended callers', async () => {
    const input = { connectionId: 'c', itemId: 'i', externalItemId: 'injected' };
    const denied = setup(null);
    expect(await denied.service.dispatch('accounting-import-read-linked-inventory', input, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(denied.execute).not.toHaveBeenCalled();
    const granted = setup('SETTINGS_ROLE');
    const app = { type: 'application', workspace: { id: 'ws-1' }, application: { universalIdentifier: 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb' } } as WorkspaceAuthContext;
    expect(await granted.service.dispatch('accounting-import-read-linked-inventory', input, app)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(granted.execute).not.toHaveBeenCalled();
  });

  it('rejects unlisted actions and unprivileged global operations before execution', async () => {
    const { service, execute } = setup(null);
    expect(await service.dispatch('invented', {}, auth)).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(await service.dispatch('accounting-import-apply-items', { connectionId: 'c', selections: [{ externalItemId: '001', expectedRemoteVersion: 'v1' }] }, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('uses the authenticated workspace and fixed installed function, not caller identifiers', async () => {
    const { service, execute } = setup('SETTINGS_ROLE');
    expect(await service.dispatch('accounting-import-preview-items-page', {
      connectionId: 'c', workspaceId: 'other', logicFunctionId: 'other', action: 'execute-item-push',
    }, auth)).toEqual({ success: true });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: 'ws-1', logicFunctionId: 'import-fn', userId: 'u-1',
      payload: expect.objectContaining({ body: expect.objectContaining({ action: 'preview-items-page' }) }),
    }));
  });

  it.each([
    ['accounting-import-preview-items-page', 'page'],
    ['accounting-import-preview-items', 'preview'],
  ] as const)('does not disclose raw vendor observations through %s', async (action, key) => {
    const { service, execute } = setup('SETTINGS_ROLE');
    const observation = { version: '1', unitId: '7', unitName: 'عدد', unitCount: 12,
      stock: 0, stockByPosition: [0, 5], serial: 'secret-1', serials: ['secret-2'], purchasePrice: 100 };
    const row = { externalItemId: '123', observation };
    execute.mockResolvedValueOnce({ status: 'SUCCESS', data: { success: true, [key]: { rows: [row], summary: {} } } } as never);
    const response = await service.dispatch(action, { connectionId: 'c' }, auth);
    expect(response).toEqual({ success: true, [key]: { rows: [{ externalItemId: '123',
      observation: { version: '1', unitId: '7', unitName: 'عدد', unitCount: 12, stock: 0 } }], summary: {} } });
    expect(row.observation.serial).toBe('secret-1');
  });

  it('refuses old public route installations and hidden quotations', async () => {
    const old = setup('SETTINGS_ROLE', true);
    expect(await old.service.dispatch('accounting-import-preview-items-page', { connectionId: 'c' }, auth)).toMatchObject({ success: false, code: 'ACCOUNTING_RUNTIME_UNAVAILABLE' });
    expect(old.execute).not.toHaveBeenCalled();
    const hidden = setup(null, false, false);
    expect(await hidden.service.dispatch('accounting-outbound-preview-quotation-export', { connectionId: 'c', quotationId: 'q-1' }, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(hidden.execute).not.toHaveBeenCalled();
  });

  it('allows record-scoped preview after a non-bypassed read but not document export without settings authority', async () => {
    const { service, execute, manager } = setup(null);
    expect(await service.dispatch('accounting-outbound-preview-quotation-export', { connectionId: 'c', quotationId: 'q-1' }, auth)).toEqual({ success: true });
    expect(manager.getRepository).toHaveBeenCalledWith('quotation', { unionOf: ['role-1'] });
    expect(await service.dispatch('accounting-outbound-execute-quotation-export', { connectionId: 'c', quotationId: 'q-1', expectedFingerprint: 'f'.repeat(64) }, auth)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, '', 'not-a-digest'])('refuses document export without a reviewed preview fingerprint (%s)', async (expectedFingerprint) => {
    const { service, execute, lock } = setup('SETTINGS_ROLE');
    expect(await service.dispatch('accounting-outbound-execute-quotation-export',
      { connectionId: 'c', quotationId: 'q-1', expectedFingerprint }, auth)).toMatchObject({ success: false, code: 'QUOTATION_EXPORT_PREVIEW_STALE' });
    expect(execute).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
  });

  const sendInput = { connectionId: 'c', quotationId: 'q-1', expectedFingerprint: 'f'.repeat(64) };

  it.each([
    ['SUCCEEDED', 'QUOTATION_EXPORTED_ELSEWHERE'],
    ['MANUAL_EXPORT_REQUIRED', 'QUOTATION_EXPORT_UNCERTAIN_ELSEWHERE'],
    ['IN_FLIGHT', 'QUOTATION_EXPORT_UNCERTAIN_ELSEWHERE'],
  ])('never sends a quotation through another destination after a %s attempt', async (state, code) => {
    const { service, execute, lock, customerFinance, ledgerFind } = setup('SETTINGS_ROLE', false, true, [{ id: 'old', connectionId: 'retired', state }]);
    expect(await service.dispatch('accounting-outbound-preview-quotation-export', sendInput, auth)).toMatchObject({ success: false, code });
    expect(await service.dispatch('accounting-outbound-execute-quotation-export', sendInput, auth)).toMatchObject({ success: false, code });
    expect(execute).not.toHaveBeenCalled();
    expect(customerFinance.appendAccessEvent).not.toHaveBeenCalled();
    // Retired destinations and soft-deleted claims are part of the evidence.
    expect(ledgerFind).toHaveBeenCalledWith(expect.objectContaining({ where: { internalEntityId: 'q-1', kind: 'QUOTATION_REVISION_PUSH' }, withDeleted: true }));
    // The ledger is read only after the quotation-wide lock, never before it.
    expect(lock).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['accounting-quotation-work', 'ws-1', 'q-1'])]);
  });

  it('allows the same destination to decide its own claim and a pre-dispatch cancellation elsewhere', async () => {
    const { service, execute } = setup('SETTINGS_ROLE', false, true, [
      { id: 'same', connectionId: 'c', state: 'MANUAL_EXPORT_REQUIRED' },
      { id: 'cancelled', connectionId: 'other', state: 'CANCELLED' },
    ]);
    expect(await service.dispatch('accounting-outbound-execute-quotation-export', sendInput, auth)).toEqual({ success: true });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('records the approving user before dispatch and the outcome after it', async () => {
    const { service, execute, customerFinance } = setup('SETTINGS_ROLE');
    execute.mockImplementationOnce(async () => {
      expect(customerFinance.appendAccessEvent).toHaveBeenCalledTimes(1);
      return { status: 'SUCCESS', data: { success: true, outcome: { operationId: 'op-1', externalDocumentId: '500', documentNumber: '500' } } };
    });
    await service.dispatch('accounting-outbound-execute-quotation-export', sendInput, auth);
    const subject = { connectionId: 'c', subjectType: 'QUOTATION', subjectId: 'q-1', report: 'DOCUMENT_EXPORT' };
    const actor = expect.objectContaining({ workspaceMemberId: 'wm-1', name: 'Pilot A' });
    expect(customerFinance.appendAccessEvent).toHaveBeenNthCalledWith(1, expect.any(String), 'uw-1', actor, subject, 'REQUESTED', 'AUTHORIZED');
    expect(customerFinance.appendAccessEvent).toHaveBeenNthCalledWith(2, expect.any(String), 'uw-1', actor, { ...subject, operationId: 'op-1' },
      'COMPLETED', 'DOCUMENT_REGISTERED', JSON.stringify({ operationId: 'op-1', externalDocumentId: '500' }));
    const calls = customerFinance.appendAccessEvent.mock.calls as unknown as string[][];
    expect(calls[0][0]).toBe(calls[1][0]);
  });

  it('records a refused send with its code and sends nothing when intent cannot be recorded', async () => {
    const refused = setup('SETTINGS_ROLE');
    refused.execute.mockResolvedValueOnce({ status: 'SUCCESS', data: { success: false, code: 'OPERATION_IN_PROGRESS' } });
    await refused.service.dispatch('accounting-outbound-execute-quotation-export', sendInput, auth);
    expect(refused.customerFinance.appendAccessEvent).toHaveBeenLastCalledWith(expect.any(String), 'uw-1', expect.anything(),
      expect.objectContaining({ report: 'DOCUMENT_EXPORT' }), 'COMPLETED', 'OPERATION_IN_PROGRESS', undefined);
    const unaudited = setup('SETTINGS_ROLE');
    unaudited.customerFinance.appendAccessEvent.mockRejectedValueOnce(new Error('audit store unavailable'));
    expect(await unaudited.service.dispatch('accounting-outbound-execute-quotation-export', sendInput, auth))
      .toMatchObject({ success: false, code: 'ACCOUNTING_RUNTIME_UNAVAILABLE' });
    expect(unaudited.execute).not.toHaveBeenCalled();
  });

  it('refuses an unattributed document send', async () => {
    const { service, execute } = setup('SETTINGS_ROLE');
    const apiKey = { type: 'apiKey', workspace: { id: 'ws-1' }, apiKey: { id: 'k' } } as unknown as WorkspaceAuthContext;
    expect(await service.dispatch('accounting-outbound-execute-quotation-export', sendInput, apiKey)).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(execute).not.toHaveBeenCalled();
  });
});
