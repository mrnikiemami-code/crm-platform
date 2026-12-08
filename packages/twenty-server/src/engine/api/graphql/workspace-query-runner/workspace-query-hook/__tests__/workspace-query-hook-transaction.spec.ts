import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { WorkspaceQueryHookService } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/workspace-query-hook.service';

describe('transactional native pre-query hooks', () => {
  const auth = { type: 'user', workspace: { id: 'workspace-one' } } as WorkspaceAuthContext;
  const scope = { workspaceId: 'workspace-one' } as WorkspaceTransactionScope;
  const setup = (transactional = true) => {
    const instance = { transactionLockKeys: transactional ? ['price', 'currency', 'price'] : [] };
    const hook = { instance, host: {}, isRequestScoped: false };
    const storage = { getWorkspaceQueryPreHookInstances: jest.fn(() => [hook]) };
    const explorer = { handlePreHook: jest.fn(async (args: unknown[]) => args[2]) };
    return { service: new WorkspaceQueryHookService(storage as never, explorer as never), storage, explorer, hook };
  };

  it('returns unique ordered transaction lock keys', () => {
    const { service, storage } = setup();
    expect(service.getPreQueryTransactionLockKeys('price', 'createOne')).toEqual(['currency', 'price']);
    expect(storage.getWorkspaceQueryPreHookInstances).toHaveBeenCalledWith('price.createOne');
  });

  it('refuses a transactional hook outside the transaction', async () => {
    const { service, explorer } = setup();
    await expect(service.executePreQueryHooks(auth, 'price', 'createOne', { data: {} })).rejects.toThrow('without a workspace transaction');
    expect(explorer.handlePreHook).not.toHaveBeenCalled();
  });

  it('passes the same scope to transactional validation', async () => {
    const { service, explorer, hook } = setup();
    const payload = { data: { name: 'price' } };
    await service.executePreQueryHooks(auth, 'price', 'createOne', payload, scope);
    expect(explorer.handlePreHook).toHaveBeenCalledWith([auth, 'price', payload, scope], hook.instance, hook.host, false);
  });

  it('preserves the existing three-argument hook contract for ordinary hooks', async () => {
    const { service, explorer, hook } = setup(false);
    const payload = { data: {} };
    expect(service.getPreQueryTransactionLockKeys('catalogItem', 'createOne')).toEqual([]);
    await service.executePreQueryHooks(auth, 'catalogItem', 'createOne', payload, scope);
    expect(explorer.handlePreHook).toHaveBeenCalledWith([auth, 'catalogItem', payload], hook.instance, hook.host, false);
  });
});
