import { type Sandbox } from '@e2b/code-interpreter';

import {
  LEGACY_SESSION_SANDBOX_METADATA_KEY,
  SESSION_SANDBOX_METADATA_KEY,
} from 'src/engine/core-modules/code-interpreter/constants/session-sandbox-metadata-key.constant';

type SandboxApi = typeof Sandbox;

// E2B retains paused sandboxes indefinitely, so abandoned sessions need an age bound.
export const sweepExpiredSessionSandboxes = async (
  sandboxApi: SandboxApi,
  apiKey: string,
  maxAgeMs: number,
): Promise<number> => {
  const paginator = sandboxApi.list({
    apiKey,
    query: { state: ['running', 'paused'] },
  });

  const sandboxes: Awaited<ReturnType<typeof paginator.nextItems>> = [];

  while (paginator.hasNext) {
    sandboxes.push(...(await paginator.nextItems()));
  }

  const expiredBefore = Date.now() - maxAgeMs;

  const expiredSandboxes = sandboxes.filter((sandbox) => {
    const current = sandbox.metadata?.[SESSION_SANDBOX_METADATA_KEY];
    const legacy = sandbox.metadata?.[LEGACY_SESSION_SANDBOX_METADATA_KEY];
    const sessionId = current ?? legacy;

    return (
      typeof sessionId === 'string' &&
      sessionId.length > 0 &&
      (current === undefined || legacy === undefined || current === legacy) &&
      // startedAt is typed as Date but comes back as an ISO string at runtime.
      new Date(sandbox.startedAt).getTime() < expiredBefore
    );
  });

  await Promise.all(
    expiredSandboxes.map((sandbox) =>
      sandboxApi.kill(sandbox.sandboxId, { apiKey }).catch(() => undefined),
    ),
  );

  return expiredSandboxes.length;
};
