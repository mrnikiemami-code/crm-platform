import { createHash } from 'node:crypto';
import { AccountingPartyWriteGuardService } from 'src/modules/quotation/services/accounting-party-write-guard.service';
import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { CommonQueryRunnerException, CommonQueryRunnerExceptionCode } from 'src/engine/api/common/common-query-runners/errors/common-query-runner.exception';
import { AccountingPartyApplyService, parseAccountingPartyPlan, parseAccountingPartySelections } from 'src/modules/quotation/services/accounting-party-apply.service';

const connectionId = '30000000-0000-4000-8000-000000000001';
const existingCustomer = '30000000-0000-4000-8000-000000000002';
const externalPartyId = 'UAT-001';
const stableId = (prefix: string) => {
  const hex = createHash('sha256').update(prefix + JSON.stringify([connectionId, externalPartyId])).digest('hex');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16) + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
};
const app = { id: 'app-id', universalIdentifier: 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb', defaultRoleId: 'app-role' };
const authContext = { type: 'user', workspace: { id: 'workspace' }, user: { id: 'user' }, userWorkspaceId: 'membership', workspaceMemberId: 'member', workspaceMember: { id: 'member', name: { firstName: 'Fixture', lastName: 'User' } } } as WorkspaceAuthContext;
const selections = parseAccountingPartySelections([{ externalPartyId, createNew: true }])!;
const row = {
  externalPartyId, partyType: 'PERSON', internalPartyId: stableId('quotation/accounting-customer:'),
  createCustomer: true, customerFields: { name: { firstName: 'Fixture', lastName: 'Only' } },
  expectedCustomerUpdatedAt: null, existingLinkId: null, linkId: stableId('quotation/accounting-party-link:'),
  expectedRemoteVersion: null, externalCode: '001', remoteVersion: 'v1', sourceProfile: null, name: 'Fixture Only', alreadySynchronized: false,
};
const notFound = () => new CommonQueryRunnerException('Record not found', CommonQueryRunnerExceptionCode.RECORD_NOT_FOUND, { userFriendlyMessage: { id: 'not-found', message: 'Not found' } });
const setup = (authority = 'SETTINGS_ROLE') => {
  const metadata = ['person', 'company', 'accountingPartyLink'].map((nameSingular) => ({ id: nameSingular, nameSingular, namePlural: nameSingular + 's' }));
  const cache = { getOrRecompute: jest.fn(async () => ({ flatObjectMetadataMaps: { byUniversalIdentifier: Object.fromEntries(metadata.map((entry) => [entry.id, entry])) }, flatFieldMetadataMapsOrm: {}, flatIndexMaps: {} })) };
  const operations: Record<string, unknown>[] = [];
  const matches = (rowValue: Record<string, unknown>, where: Record<string, unknown>) => Object.entries(where).every(([key, value]) => rowValue[key] === value);
  const ledger = {
    find: jest.fn(async ({ where }: { where: Record<string, unknown> }) => operations.filter((entry) => matches(entry, where))),
    update: jest.fn(async (where: Record<string, unknown>, data: Record<string, unknown>) => {
      const target = operations.find((entry) => matches(entry, where)); if (!target) return { affected: 0 }; Object.assign(target, data); return { affected: 1 };
    }),
  };
  const tx = { executeRawQuery: jest.fn(async () => []), getRepository: jest.fn(() => ledger) };
  const commits: string[] = [];
  const orm = { executeInWorkspaceContext: jest.fn(async (work: () => Promise<unknown>) => work()),
    runInWorkspaceTransaction: jest.fn(async (work: (scope: typeof tx) => Promise<unknown>) => {
      try { const result = await work(tx); commits.push('COMMIT'); return result; }
      catch (error) { commits.push('ROLLBACK'); throw error; }
    }) };
  const find = { execute: jest.fn(async (args: { filter?: Record<string, unknown> }, context: { flatObjectMetadata: { nameSingular: string } }) => {
    if (context.flatObjectMetadata.nameSingular === 'accountingPartyLink' || !args.filter?.id) throw notFound();
    return { results: { id: existingCustomer, updatedAt: new Date('2026-11-27T00:00:00.123Z') } };
  }) };
  const guard = new AccountingPartyWriteGuardService({ resolveSettingsAuthority: jest.fn(async () => authority || null) } as never);
  type RunnerContext = { authContext: WorkspaceAuthContext; flatObjectMetadata: { nameSingular: string } };
  const check = async (args: { id?: string; data: Record<string, unknown> }, context: RunnerContext, action: 'createOne' | 'updateOne') => {
    const object = context.flatObjectMetadata.nameSingular;
    if (object !== 'person' && object !== 'company') return;
    const auth = context.authContext;
    if (auth.type !== 'user') throw new Error('Expected user');
    const actor = buildCreatedByFromFullNameMetadata({ fullNameMetadata: auth.workspaceMember.name, workspaceMemberId: auth.workspaceMemberId });
    await guard.assertAllowed(auth, object, action, { ...args, data: { ...args.data, ...(action === 'createOne' ? { createdBy: actor } : {}), updatedBy: actor } });
  };
  const create = { execute: jest.fn(async (args: { data: { id: string } }, context: RunnerContext) => {
    await check(args, context, 'createOne');
    return { results: { id: args.data.id } };
  }) };
  const update = { execute: jest.fn(async (args: { id: string; data: Record<string, unknown> }, context: RunnerContext) => {
    await check(args, context, 'updateOne');
    return { results: { id: args.id } };
  }) };
  const service = new AccountingPartyApplyService(cache as never, orm as never, { resolveSettingsAuthority: jest.fn(async () => authority || null), resolveRoleId: jest.fn(async () => 'user-role') } as never, find as never, create as never, update as never);
  const input = { connectionId, selections, allowUpdate: true, plan: { rows: [row], refused: [] }, authContext, app: app as never };
  return { service, input, create, update, find, commits, operations };
};
const existingSelections = (review: Record<string, unknown> = {}) => parseAccountingPartySelections([{ externalPartyId, internalPartyId: existingCustomer, partyType: 'PERSON', ...review }])!;
const existingRow = (overrides: Record<string, unknown> = {}) => ({ ...row, createCustomer: false, internalPartyId: existingCustomer, expectedCustomerUpdatedAt: '2026-11-27T00:00:00.123Z', customerFields: {}, ...overrides });
describe('native accounting customer apply', () => {
  it('rejects injected fields, mismatched ids and duplicate selections before writing', () => {
    expect(parseAccountingPartySelections([{ externalPartyId, createNew: true }, { externalPartyId, createNew: true }])).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [{ ...row, customerFields: { accountOwnerId: existingCustomer } }], refused: [] }, connectionId, selections, true)).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [{ ...row, internalPartyId: existingCustomer }], refused: [] }, connectionId, selections, true)).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [{ ...row, customerFields: { ...row.customerFields, createdBy: { name: 'forged' } } }], refused: [] }, connectionId, selections, true)).toBeNull();
  });
  it('requires a user and settings authority', async () => {
    const { service, input, create } = setup('');
    await expect(service.apply(input)).resolves.toMatchObject({ success: false, code: 'FORBIDDEN' });
    await expect(service.apply({ ...input, authContext: { type: 'application', workspace: authContext.workspace, application: app as never } })).resolves.toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(create.execute).not.toHaveBeenCalled();
  });
  it('creates the customer and mapping in one scoped transaction using the original user and app-role intersection', async () => {
    const { service, input, create, commits } = setup();
    await expect(service.apply(input)).resolves.toMatchObject({ success: true, outcome: { createdParties: 1, createdLinks: 1, updatedLinks: 0, refused: [] } });
    expect(create.execute).toHaveBeenCalledTimes(2);
    expect(create.execute).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ id: row.internalPartyId }) }), expect.objectContaining({
      authContext: expect.objectContaining({ type: 'user', userWorkspaceId: 'membership', application: app }),
      rolePermissionConfig: { intersectionOf: ['user-role', 'app-role'] },
    }));
    expect(commits).toEqual(['COMMIT']);
  });
  it('does not count a customer if mapping write fails and transaction rolls back', async () => {
    const { service, input, create, commits } = setup();
    create.execute.mockResolvedValueOnce({ results: { id: row.internalPartyId } }).mockRejectedValueOnce(new Error('mapping failed'));
    await expect(service.apply(input)).resolves.toMatchObject({ success: true, outcome: { createdParties: 0, createdLinks: 0, refused: [{ detail: expect.stringContaining('MAPPING_WRITE') }] } });
    expect(commits).toEqual(['ROLLBACK']);
  });
  it('refuses a deleted identity discovered after planning without writing customer or mapping', async () => {
    const { service, input, create, update, find, commits } = setup();
    find.execute.mockRejectedValueOnce(notFound()).mockRejectedValueOnce(notFound())
      .mockRejectedValueOnce(notFound())
      .mockResolvedValueOnce({ results: { id: existingCustomer, updatedAt: new Date() } });
    await expect(service.apply(input)).resolves.toMatchObject({ success: true, outcome: {
      createdParties: 0, createdLinks: 0, refused: [{ code: 'CRM_CUSTOMER_DELETED' }],
    } });
    expect(create.execute).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
    expect(commits).toEqual(['ROLLBACK']);
  });
  it('refuses a stale existing customer revision before changing fields or mapping', async () => {
    const { service, input, create, update, commits } = setup();
    const existing = existingRow({ expectedCustomerUpdatedAt: '2026-11-27T00:00:00.122Z', customerFields: row.customerFields });
    await expect(service.apply({ ...input, selections: existingSelections({ updateProfile: true }), plan: { rows: [existing], refused: [] } })).resolves.toMatchObject({ success: true, outcome: {
      createdParties: 0, createdLinks: 0, refused: [{ code: 'ACCOUNTING_PARTY_CRM_STALE' }], counts: { refused: 1 },
    } });
    expect(create.execute).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
    expect(commits).toEqual(['ROLLBACK']);
  });
  it('updates an authorized existing customer profile without discarding timestamp milliseconds', async () => {
    const { service, input, update, commits } = setup();
    const existing = existingRow({ customerFields: row.customerFields });
    await expect(service.apply({ ...input, selections: existingSelections({ updateProfile: true }), plan: { rows: [existing], refused: [] } })).resolves.toMatchObject({ success: true, outcome: {
      createdParties: 0, createdLinks: 1, refused: [], counts: { profileUpdates: 1 }, results: [{ status: 'PROFILE_UPDATED' }] } });
    expect(update.execute).toHaveBeenCalledTimes(1);
    expect(commits).toEqual(['COMMIT']);
  });
  it('links an existing customer without touching any CRM field', async () => {
    const { service, input, update, create } = setup();
    await expect(service.apply({ ...input, selections: existingSelections(), plan: { rows: [existingRow()], refused: [] } })).resolves.toMatchObject({ success: true, outcome: {
      createdLinks: 1, counts: { createdCustomers: 0, createdLinks: 1, profileUpdates: 0, refused: 0, unchanged: 0, notProcessed: 0 },
      results: [{ externalPartyId, status: 'LINKED', internalPartyId: existingCustomer, partyType: 'PERSON' }] } });
    expect(update.execute).not.toHaveBeenCalled();
    expect(create.execute).toHaveBeenCalledTimes(1);
  });
  it('refuses a plan that edits CRM fields without explicit, field-scoped authorization', () => {
    const fields = existingRow({ customerFields: { name: { firstName: 'a', lastName: 'b' }, nationalCode: '0012345678' } });
    expect(parseAccountingPartyPlan({ rows: [fields], refused: [] }, connectionId, existingSelections(), false)).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [fields], refused: [] }, connectionId, existingSelections({ updateProfile: true, profileFields: ['name'] }), false)).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [fields], refused: [] }, connectionId, existingSelections({ updateProfile: true, profileFields: ['name', 'nationalCode'] }), false)).not.toBeNull();
    expect(parseAccountingPartySelections([{ externalPartyId, internalPartyId: existingCustomer, partyType: 'PERSON', profileFields: ['name'] }])).toBeNull();
    expect(parseAccountingPartySelections([{ externalPartyId, internalPartyId: existingCustomer, partyType: 'PERSON', updateProfile: true, profileFields: ['accountOwnerId'] }])).toBeNull();
  });
  it('binds the plan to the versions the user reviewed', () => {
    expect(parseAccountingPartyPlan({ rows: [existingRow()], refused: [] }, connectionId, existingSelections({ reviewedRemoteVersion: 'v0' }), false)).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [existingRow()], refused: [] }, connectionId, existingSelections({ expectedCustomerUpdatedAt: '2026-11-27T00:00:00.000Z' }), false)).toBeNull();
    expect(parseAccountingPartyPlan({ rows: [existingRow()], refused: [] }, connectionId, existingSelections({ reviewedRemoteVersion: 'v1', expectedCustomerUpdatedAt: '2026-11-27T00:00:00.123Z' }), false)).not.toBeNull();
  });
  it('passes stable planner reasons through and collapses anything else', () => {
    const plan = parseAccountingPartyPlan({ rows: [], refused: [{ externalPartyId, code: 'REVERSE_LINK_CONFLICT', detail: 'x' }] }, connectionId, selections, true);
    expect(plan?.refused[0].code).toBe('REVERSE_LINK_CONFLICT');
    const unknown = parseAccountingPartyPlan({ rows: [], refused: [{ externalPartyId, code: 'SELECT * FROM secrets', detail: 'x' }] }, connectionId, selections, true);
    expect(unknown?.refused[0].code).toBe('QUERY_ERROR');
  });
  it('reports already-synchronized rows as unchanged, not refused', async () => {
    const { service, input } = setup();
    const result = await service.apply({ ...input, plan: { rows: [], refused: [{ externalPartyId, code: 'ALREADY_SUCCEEDED', detail: '' }] } });
    expect(result).toMatchObject({ success: true, outcome: { counts: { unchanged: 1, refused: 0 }, results: [{ status: 'UNCHANGED' }] } });
  });
  it('closes an uncertain push for the same customer when the operator links it explicitly', async () => {
    const { service, input, operations } = setup();
    operations.push(
      { id: 'open', connectionId, internalEntityId: existingCustomer, kind: 'PARTY_CREATE', state: 'MANUAL_EXPORT_REQUIRED', externalDocumentId: null },
      // The workspace ORM reads an unset text column back as an empty string.
      { id: 'open-empty', connectionId, internalEntityId: existingCustomer, kind: 'PARTY_CREATE', state: 'FAILED_RETRYABLE', externalDocumentId: '' },
      { id: 'other-vendor', connectionId, internalEntityId: existingCustomer, kind: 'PARTY_CREATE', state: 'MANUAL_EXPORT_REQUIRED', externalDocumentId: '999' },
      { id: 'done', connectionId, internalEntityId: existingCustomer, kind: 'PARTY_UPDATE', state: 'SUCCEEDED', externalDocumentId: externalPartyId },
    );
    await expect(service.apply({ ...input, selections: existingSelections(), plan: { rows: [existingRow()], refused: [] } }))
      .resolves.toMatchObject({ success: true, outcome: { counts: { reconciledOperations: 2 } } });
    expect(operations.map((entry) => entry.id + ':' + entry.state + ':' + (entry.errorCode ?? ''))).toEqual([
      'open:CANCELLED:RECONCILED_BY_LINK', 'open-empty:CANCELLED:RECONCILED_BY_LINK', 'other-vendor:MANUAL_EXPORT_REQUIRED:', 'done:SUCCEEDED:',
    ]);
  });
});
