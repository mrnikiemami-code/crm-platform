import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  AccountingSyncOperationDeleteOnePreQueryHook,
  AccountingSyncOperationDestroyManyPreQueryHook,
  AccountingSyncOperationRestoreOnePreQueryHook,
  AccountingSyncOperationUpdateManyPreQueryHook,
  AccountingSyncOperationCreateOnePreQueryHook,
} from 'src/modules/quotation/query-hooks/accounting-sync-operation-write.pre-query.hook';

const application = (universalIdentifier: string) =>
  ({ type: 'application', workspace: { id: 'ws-1' }, application: { universalIdentifier } }) as unknown as WorkspaceAuthContext;
const quotationApp = application('e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb');
const admin = { type: 'user', workspace: { id: 'ws-1' }, userWorkspaceId: 'uw-1' } as unknown as WorkspaceAuthContext;
const apiKey = { type: 'apiKey', workspace: { id: 'ws-1' } } as unknown as WorkspaceAuthContext;

describe('accounting sync ledger write guard', () => {
  it('lets only the Quotation worker create and settle claims', async () => {
    const payload = { data: { state: 'IN_FLIGHT' } } as never;
    await expect(new AccountingSyncOperationCreateOnePreQueryHook().execute(quotationApp, 'accountingSyncOperation', payload)).resolves.toBe(payload);
    await expect(new AccountingSyncOperationUpdateManyPreQueryHook().execute(quotationApp, 'accountingSyncOperation', payload)).resolves.toBe(payload);
    for (const caller of [admin, apiKey, application('another-app')]) {
      await expect(new AccountingSyncOperationCreateOnePreQueryHook().execute(caller, 'accountingSyncOperation', payload))
        .rejects.toThrow('ACCOUNTING_SYNC_OPERATION_WRITE_FORBIDDEN');
      // Resetting an uncertain claim would re-enable a document send.
      await expect(new AccountingSyncOperationUpdateManyPreQueryHook().execute(caller, 'accountingSyncOperation', payload))
        .rejects.toThrow('ACCOUNTING_SYNC_OPERATION_WRITE_FORBIDDEN');
    }
  });

  it('never removes or restores ledger evidence, even for the Quotation worker', async () => {
    for (const caller of [quotationApp, admin]) {
      await expect(new AccountingSyncOperationDeleteOnePreQueryHook().execute(caller, 'accountingSyncOperation', {} as never))
        .rejects.toThrow('ACCOUNTING_SYNC_OPERATION_REMOVAL_FORBIDDEN');
      await expect(new AccountingSyncOperationDestroyManyPreQueryHook().execute(caller, 'accountingSyncOperation', {} as never))
        .rejects.toThrow('ACCOUNTING_SYNC_OPERATION_REMOVAL_FORBIDDEN');
      await expect(new AccountingSyncOperationRestoreOnePreQueryHook().execute(caller, 'accountingSyncOperation', {} as never))
        .rejects.toThrow('ACCOUNTING_SYNC_OPERATION_REMOVAL_FORBIDDEN');
    }
  });
});
