import { type Sandbox } from '@e2b/code-interpreter';

import { isDefined } from 'twenty-shared/utils';

import {
  LEGACY_SESSION_SANDBOX_METADATA_KEY,
  SESSION_SANDBOX_METADATA_KEY,
} from 'src/engine/core-modules/code-interpreter/constants/session-sandbox-metadata-key.constant';

type SandboxApi = typeof Sandbox;

type GetOrCreateSessionSandboxArgs = {
  sandboxApi: SandboxApi;
  apiKey: string;
  sessionId: string;
  timeoutMs: number;
  idleTimeoutMs: number;
};

export const listSandboxesForSession = async (
  sandboxApi: SandboxApi,
  apiKey: string,
  sessionId: string,
  metadataKey = SESSION_SANDBOX_METADATA_KEY,
) => {
  const paginator = sandboxApi.list({
    apiKey,
    query: {
      state: ['running', 'paused'],
      metadata: { [metadataKey]: sessionId },
    },
  });

  const sandboxes: Awaited<ReturnType<typeof paginator.nextItems>> = [];

  while (paginator.hasNext) {
    sandboxes.push(...(await paginator.nextItems()));
  }

  // Re-check the tag client-side so a loose server-side match can never reuse
  // another tenant's sandbox.
  return sandboxes.filter(
    (sandbox) =>
      sandbox.metadata?.[metadataKey] === sessionId &&
      (sandbox.metadata?.[LEGACY_SESSION_SANDBOX_METADATA_KEY] ?? sessionId) ===
        sessionId &&
      (sandbox.metadata?.[SESSION_SANDBOX_METADATA_KEY] ?? sessionId) ===
        sessionId,
  );
};

const connectAndKeepAlive = async (
  sandboxApi: SandboxApi,
  apiKey: string,
  sandboxId: string,
  timeoutMs: number,
): Promise<Sandbox | undefined> => {
  const sandbox = await sandboxApi
    .connect(sandboxId, { apiKey })
    .catch(() => undefined);

  if (!isDefined(sandbox)) {
    return undefined;
  }

  try {
    await sandbox.setTimeout(timeoutMs);

    return sandbox;
  } catch {
    // Couldn't refresh the timeout — kill it instead of leaking a running sandbox.
    await sandbox.kill().catch(() => undefined);

    return undefined;
  }
};

const killSandboxById = (
  sandboxApi: SandboxApi,
  apiKey: string,
  sandboxId: string,
) => sandboxApi.kill(sandboxId, { apiKey }).catch(() => undefined);

const createSessionSandbox = (
  sandboxApi: SandboxApi,
  apiKey: string,
  sessionId: string,
  timeoutMs: number,
) =>
  sandboxApi.create({
    apiKey,
    timeoutMs,
    lifecycle: { onTimeout: 'pause', autoResume: true },
    metadata: { [SESSION_SANDBOX_METADATA_KEY]: sessionId },
  });

export const getOrCreateSessionSandbox = async ({
  sandboxApi,
  apiKey,
  sessionId,
  timeoutMs,
  idleTimeoutMs,
}: GetOrCreateSessionSandboxArgs): Promise<{
  sandbox: Sandbox;
  isReused: boolean;
}> => {
  // The sandbox must outlive a single execution and the idle window before it
  // auto-pauses, so take the larger of the two.
  const aliveTimeoutMs = Math.max(timeoutMs, idleTimeoutMs);

  // Prefer the new tag, but a stale/unconnectable new candidate must not
  // hide a still-live legacy session. Never connect to the same ID twice.
  const attemptedIds = new Set<string>();

  for (const metadataKey of [
    SESSION_SANDBOX_METADATA_KEY,
    LEGACY_SESSION_SANDBOX_METADATA_KEY,
  ]) {
    const sessionSandboxes = await listSandboxesForSession(
      sandboxApi,
      apiKey,
      sessionId,
      metadataKey,
    );

    for (const { sandboxId } of sessionSandboxes) {
      if (attemptedIds.has(sandboxId)) {
        continue;
      }

      attemptedIds.add(sandboxId);

      const sandbox = await connectAndKeepAlive(
        sandboxApi,
        apiKey,
        sandboxId,
        aliveTimeoutMs,
      );

      if (!isDefined(sandbox)) {
        continue;
      }

      await Promise.all(
        sessionSandboxes
          .filter((candidate) => candidate.sandboxId !== sandboxId)
          .map((candidate) =>
            killSandboxById(sandboxApi, apiKey, candidate.sandboxId),
          ),
      );

      return { sandbox, isReused: true };
    }
  }

  const sandbox = await createSessionSandbox(
    sandboxApi,
    apiKey,
    sessionId,
    aliveTimeoutMs,
  );

  return { sandbox, isReused: false };
};
