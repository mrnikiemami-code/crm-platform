import * as fs from 'node:fs';
import * as path from 'node:path';

const isInside = (root: string, candidate: string): boolean => {
  const relative = path.relative(root, candidate);

  return (
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

// Windows Dev checkouts may share node_modules through a junction. Never
// resolve our renderer or Vite cache through that junction: they are products
// of the current source tree. External dependency assets get only a narrow
// exception, not access to the other repository or its node_modules tree.
export const resolveLocalDevArtifacts = (frontRoot: string) => {
  const workspaceRoot = fs.realpathSync(path.resolve(frontRoot, '../..'));
  const rendererEntry = path.join(
    workspaceRoot,
    'packages',
    'twenty-front-component-renderer',
    'dist',
    'index.mjs',
  );

  if (!fs.existsSync(rendererEntry)) {
    throw new Error(
      'Local front-component renderer is missing. Build twenty-front-component-renderer in this checkout before starting Vite; no Docker build is required.',
    );
  }

  const resolvedRenderer = fs.realpathSync(rendererEntry);
  if (!isInside(workspaceRoot, resolvedRenderer)) {
    throw new Error(
      'Local renderer resolves outside the current checkout. Build the renderer in this checkout; refusing the foreign artifact.',
    );
  }

  const fontAssets = path.join(
    workspaceRoot, 'node_modules', '@fontsource', 'inter', 'files',
  );
  const fontDirectories = fs.existsSync(fontAssets)
    ? [fs.realpathSync(fontAssets)]
    : [];

  const cacheDir = path.join(workspaceRoot, '.cache', 'vite', 'twenty-front');
  // A pre-existing cache junction must not silently reintroduce the same issue.
  for (const directory of [
    path.join(workspaceRoot, '.cache'),
    path.join(workspaceRoot, '.cache', 'vite'),
    cacheDir,
  ]) {
    if (fs.existsSync(directory) &&
        !isInside(workspaceRoot, fs.realpathSync(directory))) {
      throw new Error('Vite cache resolves outside the current checkout.');
    }
  }

  return { rendererEntry: resolvedRenderer, fontDirectories, cacheDir };
};
