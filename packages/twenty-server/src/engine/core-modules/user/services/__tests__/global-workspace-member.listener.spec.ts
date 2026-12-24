import { Reflector } from '@nestjs/core';

import { GlobalWorkspaceMemberListener } from 'src/engine/core-modules/user/services/global-workspace-member.listener';
import { WorkspaceFlatWorkspaceMemberMapCacheService } from 'src/engine/core-modules/user/services/workspace-flat-workspace-member-map-cache.service';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const WORKSPACE_ID = '20202020-a001-4001-8001-000000000001';
const MEMBER_HASH_KEY = `flatWorkspaceMemberMaps:${WORKSPACE_ID}:hash`;

it('recomputes the affected member map when the membership listener handles removal', async () => {
  const removed = { id: 'removed-member', userId: 'removed-user' };
  const control = { id: 'control-member', userId: 'control-user' };
  const find = jest.fn().mockResolvedValue([removed, control]);
  const provider = new WorkspaceFlatWorkspaceMemberMapCacheService({
    executeInWorkspaceContext: (callback: () => Promise<unknown>) => callback(),
    getRepository: () => ({ find }),
  } as never);
  const storage = new Map<string, unknown>([
    [MEMBER_HASH_KEY, 'before-removal'],
  ]);
  const cache = new WorkspaceCacheService(
    {
      mget: async (keys: string[]) => keys.map((key) => storage.get(key)),
      mdel: async (keys: string[]) =>
        keys.forEach((key) => storage.delete(key)),
      mset: async (entries: { key: string; value: unknown }[]) =>
        entries.forEach(({ key, value }) => storage.set(key, value)),
    } as never,
    {} as never,
    { getProviders: () => [{ instance: provider }] } as never,
    new Reflector(),
    {
      start: jest.fn(),
      stop: jest.fn(),
      recordRecompute: jest.fn(),
      recordRedisWrite: jest.fn(),
    } as never,
    {} as never,
  );

  try {
    await cache.onModuleInit();
    expect(
      await cache.getOrRecompute(WORKSPACE_ID, ['flatWorkspaceMemberMaps']),
    ).toMatchObject({
      flatWorkspaceMemberMaps: {
        byId: { [removed.id]: removed, [control.id]: control },
      },
    });

    find.mockResolvedValue([control]);
    const listener = new GlobalWorkspaceMemberListener(cache);
    await listener.handleWorkspaceMemberEvent({
      workspaceId: WORKSPACE_ID,
    } as never);

    expect(find).toHaveBeenCalledTimes(2);
    expect(storage.get(MEMBER_HASH_KEY)).not.toBe('before-removal');
    expect(
      await cache.getOrRecompute(WORKSPACE_ID, ['flatWorkspaceMemberMaps']),
    ).toEqual({
      flatWorkspaceMemberMaps: {
        byId: { [control.id]: control },
        idByUserId: { [control.userId]: control.id },
      },
    });
  } finally {
    cache.onModuleDestroy();
  }
});
