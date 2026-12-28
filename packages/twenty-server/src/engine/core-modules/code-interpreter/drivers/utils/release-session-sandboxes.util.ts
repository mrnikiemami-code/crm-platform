import { type Sandbox } from '@e2b/code-interpreter';

import { LEGACY_SESSION_SANDBOX_METADATA_KEY } from 'src/engine/core-modules/code-interpreter/constants/session-sandbox-metadata-key.constant';

import { listSandboxesForSession } from './get-or-create-session-sandbox.util';

type SandboxApi = typeof Sandbox;

// Kills every sandbox tagged for a session — used when a conversation is deleted.
export const releaseSessionSandboxes = async (
  sandboxApi: SandboxApi,
  apiKey: string,
  sessionId: string,
): Promise<void> => {
  const [active, legacy] = await Promise.all([
    listSandboxesForSession(sandboxApi, apiKey, sessionId),
    listSandboxesForSession(sandboxApi, apiKey, sessionId, LEGACY_SESSION_SANDBOX_METADATA_KEY),
  ]);
  const ids = new Set([...active, ...legacy].map(({ sandboxId }) => sandboxId));

  await Promise.all(
    [...ids].map((id) => sandboxApi.kill(id, { apiKey }).catch(() => undefined)),
  );
};
