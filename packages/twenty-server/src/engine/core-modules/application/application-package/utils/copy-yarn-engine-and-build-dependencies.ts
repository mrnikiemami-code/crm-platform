import { execFile } from 'child_process';
import { promises as fs, statSync } from 'fs';
import { join } from 'path';
import { promisify } from 'util';

import { BLOCKED_OUTBOUND_DOMAINS } from 'twenty-shared/utils';

import { YARN_ENGINE_DIRNAME } from 'src/engine/core-modules/application/application-package/constants/yarn-engine-dirname';

const execFilePromise = promisify(execFile);

export const copyYarnEngineAndBuildDependencies = async (
  buildDirectory: string,
) => {
  await fs.mkdir(buildDirectory, {
    recursive: true,
  });

  await fs.cp(YARN_ENGINE_DIRNAME, buildDirectory, {
    recursive: true,
  });

  const localYarnPath = join(buildDirectory, '.yarn/releases/yarn-4.9.2.cjs');

  // Strip NODE_OPTIONS to prevent tsx loader from interfering with yarn
  const { NODE_OPTIONS: _nodeOptions, ...cleanEnv } = process.env;

  try {
    await execFilePromise(
      process.execPath,
      [
        '--require',
        join(YARN_ENGINE_DIRNAME, '.yarn/check-destination.cjs'),
        localYarnPath,
        'workspaces',
        'focus',
        '--all',
        '--production',
      ],
      {
        cwd: buildDirectory,
        env: {
          ...cleanEnv,
          YARN_IGNORE_PATH: '1',
          CRM_YARN_BLOCKED_DOMAINS: JSON.stringify(BLOCKED_OUTBOUND_DOMAINS),
        },
      },
    );
    // oxlint-disable-next-line typescript/no-explicit-any
  } catch (error: any) {
    const errorMessage =
      [error?.stdout, error?.stderr].filter(Boolean).join('\n') ||
      'Failed to install logic function executor dependencies';

    throw new Error(errorMessage);
  }
  const objects = await fs.readdir(buildDirectory);

  await Promise.all(
    objects
      .filter((object) => object !== 'node_modules')
      .map((object) => {
        const fullPath = join(buildDirectory, object);

        return statSync(fullPath).isDirectory()
          ? fs.rm(fullPath, { recursive: true, force: true })
          : fs.rm(fullPath);
      }),
  );
};
