import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

// The SDK's own dependency tree ships a second React. A component rendered with the
// workspace's react-dom against that copy gets a null hook dispatcher, so both React and
// React DOM are pinned to one instance per test run: the app's installed copy when it has
// one (a lock file pins its version), otherwise the workspace copy the monorepo installs.
const oneReactModule = (name: string) => {
  const appCopy = fileURLToPath(
    new URL(`./node_modules/${name}`, import.meta.url),
  );
  const workspaceCopy = fileURLToPath(
    new URL(`../../../../node_modules/${name}`, import.meta.url),
  );

  return existsSync(appCopy) ? appCopy : workspaceCopy;
};

// Dependency-free: resolves the app's own `src/*` and `~/*` aliases without
// requiring a path-mapping plugin.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: {
    alias: [
      { find: /^react$/, replacement: oneReactModule('react') },
      { find: /^react-dom$/, replacement: oneReactModule('react-dom') },
      { find: /^react\//, replacement: `${oneReactModule('react')}/` },
      { find: /^react-dom\//, replacement: `${oneReactModule('react-dom')}/` },
      { find: /^src\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) },
      { find: /^~\//, replacement: fileURLToPath(new URL('./', import.meta.url)) },
    ],
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
