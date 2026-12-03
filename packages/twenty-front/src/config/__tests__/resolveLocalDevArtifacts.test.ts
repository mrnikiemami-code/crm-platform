/** @jest-environment node */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { resolveLocalDevArtifacts } from '../resolveLocalDevArtifacts';

describe('resolveLocalDevArtifacts', () => {
  let fixture: string;
  let workspace: string;
  let front: string;
  let dist: string;

  beforeEach(() => {
    fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-dev-artifacts-'));
    workspace = path.join(fixture, 'checkout');
    front = path.join(workspace, 'packages', 'twenty-front');
    dist = path.join(workspace, 'packages', 'twenty-front-component-renderer', 'dist');
    fs.mkdirSync(front, { recursive: true });
    fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'index.mjs'), 'export {};');
  });

  afterEach(() => {
    fs.rmSync(fixture, { recursive: true, force: true });
  });

  it('selects the current renderer and cache, allowing only Inter assets through a dependency junction', () => {
    const foreignDependencies = path.join(fixture, 'other-checkout', 'node_modules');
    const interFiles = path.join(foreignDependencies, '@fontsource', 'inter', 'files');
    fs.mkdirSync(interFiles, { recursive: true });
    fs.symlinkSync(foreignDependencies, path.join(workspace, 'node_modules'), 'junction');

    const result = resolveLocalDevArtifacts(front);
    expect(result.rendererEntry).toBe(fs.realpathSync(path.join(dist, 'index.mjs')));
    expect(result.fontDirectories).toEqual([fs.realpathSync(interFiles)]);
    expect(result.cacheDir).toBe(path.join(fs.realpathSync(workspace), '.cache', 'vite', 'twenty-front'));
    expect(result.fontDirectories).not.toContain(fs.realpathSync(foreignDependencies));
  });

  it('fails explicitly instead of falling back to a foreign renderer', () => {
    fs.rmSync(dist, { recursive: true });
    const foreignDist = path.join(fixture, 'other-dist');
    fs.mkdirSync(foreignDist);
    fs.writeFileSync(path.join(foreignDist, 'index.mjs'), 'export {};');
    fs.symlinkSync(foreignDist, dist, 'junction');

    expect(() => resolveLocalDevArtifacts(front)).toThrow('outside the current checkout');
  });

  it('requires only the local renderer build when the entry is missing', () => {
    fs.unlinkSync(path.join(dist, 'index.mjs'));

    expect(() => resolveLocalDevArtifacts(front)).toThrow('Local front-component renderer is missing');
  });

  it('rejects a shared Vite cache', () => {
    const sharedCache = path.join(fixture, 'shared-cache');
    fs.mkdirSync(sharedCache);
    fs.symlinkSync(sharedCache, path.join(workspace, '.cache'), 'junction');

    expect(() => resolveLocalDevArtifacts(front)).toThrow('Vite cache resolves outside');
  });
});
