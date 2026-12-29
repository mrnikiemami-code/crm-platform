// Exercise the real packaging function and handler without AWS or network access.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';

const root = resolve(process.argv[2] || '.');
const source = join(root, 'packages/twenty-server/src');
const temp = await mkdtemp(join(tmpdir(), 'crm-lambda-'));
const bundle = join(temp, 'package');
const packed = join(temp, 'copy.cjs');
const probe = `// ${randomUUID()}
export async function check(){
  const hits=[];
  const dispatcher = {dispatch(options){hits.push(String(options.origin));throw Error('synthetic')}};
  const attempt=async host=>{
    try{await fetch('https://'+host,{dispatcher})}catch(err){return err.code ?? err.cause?.message}
  };
  return [await attempt('api.twenty.com'), await attempt('crm.example.com'),hits];
}`;
const cache =
  '/tmp/' + createHash('sha256').update(probe).digest('hex') + '.mjs';
try {
  await build({
    entryPoints: [
      join(
        root,
        'packages/twenty-server/src/engine/core-modules/logic-function/logic-function-drivers/utils/copy-executor.ts',
      ),
    ],
    outfile: packed,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    plugins: [
      {
        name: 'checkout',
        setup(b) {
          b.onResolve({ filter: /^twenty-shared\/utils$/ }, () => ({
            path: join(
              root,
              'packages/twenty-shared/src/utils/isBlockedOutboundHost.ts',
            ),
          }));
          b.onResolve({ filter: /^src\// }, ({ path }) => ({
            path,
            namespace: 'assets',
          }));
          b.onLoad({ filter: /.*/, namespace: 'assets' }, ({ path }) => {
            if (path === 'src/constants/assets-path')
              return {
                contents: 'export const ASSET_PATH=' + JSON.stringify(source),
              };
            assert(path.endsWith('/yarn-engine-dirname'));
            return {
              contents:
                'export const YARN_ENGINE_DIRNAME=' +
                JSON.stringify(
                  join(
                    source,
                    'engine/core-modules/application/application-package/constants/yarn-engine',
                  ),
                ),
            };
          });
        },
      },
    ],
  });
  await createRequire(import.meta.url)(packed).copyExecutor(bundle);
  await writeFile(join(bundle, 'prebuilt-logic-function.mjs'), probe);
  const before = process.env.CRM_YARN_BLOCKED_DOMAINS;
  const { handler } = await import(pathToFileURL(join(bundle, 'index.mjs')));
  assert.equal(process.env.CRM_YARN_BLOCKED_DOMAINS, before);
  for (const code of [undefined, probe, probe, undefined]) {
    const response = await handler({
      code,
      handlerName: 'check',
      env: { CRM_YARN_BLOCKED_DOMAINS: '[]' },
    });
    assert.deepEqual(response, [
      'EACCES',
      'synthetic',
      ['https://crm.example.com'],
    ]);
    assert.equal(process.env.CRM_YARN_BLOCKED_DOMAINS, before);
  }
  console.log(
    'Lambda live/prebuilt handler cold and warm policy checks passed',
  );
} finally {
  await rm(temp, { recursive: true, force: true });
  await rm(cache, { force: true });
}
