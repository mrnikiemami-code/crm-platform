import { Reflector } from '@nestjs/core';

import { WorkspaceRolesPermissionsCacheService } from 'src/engine/metadata-modules/role/services/workspace-roles-permissions-cache.service';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const WORKSPACE_ID = '20202020-a001-4001-8001-000000000001';
const KEY = `rolesPermissions:${WORKSPACE_ID}`;

it('revalidates expired local permissions and does not return a revoked grant', async () => {
  jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });

  const granted = { role: { object: { canReadObjectRecords: true } } };
  const revoked = { role: { object: { canReadObjectRecords: false } } };
  const storage = new Map<string, unknown>([
    [`${KEY}:data`, granted],
    [`${KEY}:hash`, 'granted'],
  ]);
  const mget = jest.fn(async (keys: string[]) =>
    keys.map((key) => storage.get(key)),
  );
  const metrics = { start: jest.fn(), stop: jest.fn() };
  const provider = new WorkspaceRolesPermissionsCacheService();
  const workspaceCache = new WorkspaceCacheService(
    { mget } as never,
    {} as never,
    { getProviders: () => [{ instance: provider }] } as never,
    new Reflector(),
    metrics as never,
    {} as never,
  );

  try {
    await workspaceCache.onModuleInit();
    const read = () =>
      workspaceCache.getOrRecompute(WORKSPACE_ID, ['rolesPermissions']);

    expect(await read()).toEqual({ rolesPermissions: granted });
    storage.set(`${KEY}:data`, revoked);
    storage.set(`${KEY}:hash`, 'revoked');
    mget.mockClear();

    jest.setSystemTime(Date.now() + 9_999);
    expect(await read()).toEqual({ rolesPermissions: granted });
    expect(mget).not.toHaveBeenCalled();

    jest.setSystemTime(Date.now() + 1);
    expect(await read()).toEqual({ rolesPermissions: revoked });
    expect(mget.mock.calls).toEqual([
      [[`${KEY}:hash`]],
      [[`${KEY}:data`, `${KEY}:hash`]],
    ]);
  } finally {
    workspaceCache.onModuleDestroy();
    jest.useRealTimers();
  }
});
