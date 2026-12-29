import { promises as fs } from 'fs';
import { resolve, join } from 'path';

import { BLOCKED_OUTBOUND_DOMAINS } from 'twenty-shared/utils';

import { ASSET_PATH } from 'src/constants/assets-path';
import { YARN_ENGINE_DIRNAME } from 'src/engine/core-modules/application/application-package/constants/yarn-engine-dirname';

const EXECUTOR_FILE_PATH = resolve(
  __dirname,
  join(
    ASSET_PATH,
    `engine/core-modules/logic-function/logic-function-drivers/constants/executor`,
  ),
);

export const copyExecutor = async (buildDirectory: string) => {
  await fs.mkdir(buildDirectory, {
    recursive: true,
  });
  await fs.cp(EXECUTOR_FILE_PATH, buildDirectory, {
    recursive: true,
  });
  // Both live and prebuilt bundles enter through this module. Capture the
  // trusted policy before applying per-invocation environment variables.
  await fs.copyFile(
    join(YARN_ENGINE_DIRNAME, '.yarn', 'check-destination.cjs'),
    join(buildDirectory, 'check-destination.cjs'),
  );
  await fs.rename(
    join(buildDirectory, 'index.mjs'),
    join(buildDirectory, 'crm-executor.mjs'),
  );
  const policy = JSON.stringify(JSON.stringify(BLOCKED_OUTBOUND_DOMAINS));

  await fs.writeFile(
    join(buildDirectory, 'index.mjs'),
    [
      'const previous = process.env;',
      'try {',
      '  process.env = { ...previous, CRM_OUTBOUND_POLICY_CONTEXT: "logic-function",',
      `    CRM_YARN_BLOCKED_DOMAINS: ${policy} };`,
      '  await import("./check-destination.cjs");',
      '} finally { process.env = previous; }',
      'export const { handler } = await import("./crm-executor.mjs");',
    ].join('\n'),
    'utf8',
  );
};
