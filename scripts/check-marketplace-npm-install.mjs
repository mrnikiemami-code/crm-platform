// Node 24. Run from an isolated dependency directory, passing the checkout path.
// Uses synthetic credentials, local HTTP listeners and a temporary npm cache.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { build } from 'esbuild';

const root = resolve(process.argv[2] || '.');
const serverRoot = join(root, 'packages/twenty-server');
const modules = join(serverRoot, 'src/engine/core-modules/application');
const shared = join(root, 'packages/twenty-shared/src/utils');

async function loadServices(fixtureRoot) {
  const result = await build({
    stdin: {
      resolveDir: modules,
      contents: `
    export * from './application-install/application-install.service';
    export * from './application-package/utils/copy-yarn-engine-and-build-dependencies';
    export {BLOCKED_OUTBOUND_DOMAINS} from 'twenty-shared/utils';
    export * from './application-package/application-package-fetcher.service';
    export * from './application-marketplace/marketplace.service';
    export * from '../secure-http-client/secure-http-client.service';
    export * from '../logic-function/logic-function-drivers/drivers/local/services/local-child-process-runner.service';
   `,
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    plugins: [
      {
        name: 'install-fixtures',
        setup(b) {
          b.onResolve(
            {
              filter:
                /^(axios|axios-retry|zod|@lifeomic\/axios-fetch|@sniptt\/guards|semver|tar)$/,
            },
            ({ path }) => ({ path: import.meta.resolve(path), external: true }),
          );
          b.onResolve(
            {
              filter:
                /^src\/engine\/core-modules\/(secure-http-client\/|application\/(application-marketplace\/utils\/|application-package\/(utils\/|application-package-fetcher.service)|application-install\/(utils\/|constants\/)|application-registration\/utils\/is-image-file-path)|logic-function\/logic-function-drivers\/drivers\/local\/utils\/get-local-(deps|sdk)-layer-path.util)/,
            },
            ({ path }) => ({ path: resolve(serverRoot, path + '.ts') }),
          );
          b.onResolve(
            { filter: /^src\/engine\/metadata-modules\/logic-function\/constants\/handler\.contant$/ },
            ({ path }) => ({ path: resolve(serverRoot, path + '.ts') }),
          );
          b.onResolve(
            { filter: /^(src\/|@nestjs\/|twenty-shared\/|typeorm$|uuid$)/ },
            ({ path }) => ({ path, namespace: 'fixture' }),
          );
          b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
            resolveDir: shared,
            contents: `
       export * from './isBlockedOutboundHost';
       export const YARN_ENGINE_DIRNAME = ${JSON.stringify(join(modules, 'application-package/constants/yarn-engine'))};
       export * from './getMarketplaceDisplayLinks';
       export {randomUUID as v4} from 'node:crypto';
       export const Injectable=()=>()=>{},InjectRepository=()=>()=>{},InjectMessageQueue=()=>()=>{};
       export class Logger { warn(){} debug(){} log(){} error(){} }
       export const FileEntity={},ApplicationEntity={},ApplicationRegistrationEntity={},ApplicationExceptionCode={};
       export class ApplicationException extends Error {}
       export const FileFolder={Dependencies:'deps',Source:'src',PublicAsset:'public',BuiltLogicFunction:'built'},ApplicationRegistrationSourceType={NPM:'npm'};
       export const LOGIC_FUNCTION_EXECUTOR_TMPDIR_FOLDER=${JSON.stringify(join(fixtureRoot, 'runtime'))};
       export const LOGIC_FUNCTION_QUEUE_RETRY_BACKOFF={},ApplicationLifecycleHookJob={},WARM_UP_APPLICATION_LOGIC_FUNCTIONS_JOB_NAME='warm',WARM_UP_APPLICATION_LOGIC_FUNCTIONS_JOB_OPTIONS={};
       export const MessageQueue={},MetricsKeys={},VERSION_PROGRESSION_REASON_TO_INSTALL_EXCEPTION_CODE={},VERSION_REASON_TO_APPLICATION_EXCEPTION_CODE={};
       export const findLogicFunctionUniversalIdentifiersToWarmUp=()=>[];
       const unused=()=>{throw Error('Unexpected dependency')};
       export {unused as IsNull,unused as Not,unused as removeFileFolderFromFileEntityPath,unused as streamToBuffer};
       export const isDefined=x=>x!=null;
     `,
          }));
        },
      },
    ],
  });
  return import(
    'data:text/javascript;base64,' +
      Buffer.from(result.outputFiles[0].text).toString('base64')
  );
}

test('npm pack, npm install and CRM installation over separate registry/CDN origins, then execute installed function', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'crm-npm-check-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const {
    ApplicationInstallService,
    copyYarnEngineAndBuildDependencies,
    BLOCKED_OUTBOUND_DOMAINS,
    ApplicationPackageFetcherService,
    MarketplaceService,
    SecureHttpClientService,
    LocalChildProcessRunnerService,
  } = await loadServices(temp);
  const name = 'crm-install-fixture',
    version = '1.0.0',
    uid = randomUUID();
  const builtHandlerPath = 'functions/main.mjs';
  const manifest = {
    application: {
      universalIdentifier: uid,
      displayName: 'CRM fixture',
      logo: 'logo.svg',
    },
    logicFunctions: [{
      universalIdentifier: randomUUID(),
      name: 'Fixture execution', handlerName: 'main',
      sourceHandlerPath: 'src/main.ts', builtHandlerPath,
    }],
  };
  const info = { name, version, type: 'module', exports: './dependency.mjs' };
  const handlerCode = `import { fixtureValue } from '${name}';
import http from 'node:http';
import { Resolver } from 'node:dns/promises';
export async function main(payload, context) {
  if (payload.mode === 'dns') {
    const resolver = new Resolver(); resolver.setServers(['127.0.0.1:1']);
    return resolver.resolve4('cdn.twenty.com');
  }
  if (payload.mode === 'raw') {
    return new Promise((resolve, reject) => {
      const req = http.get(payload.proxy, {path:'http://cdn.twenty.com/forbidden'}, res=>{res.resume();res.on('end',resolve);});
      req.on('error',reject);
    });
  }
  const response = await fetch(payload.url);
  return {fixtureValue, request:await response.json(), context:context.fixture};
}
`;
  const logo = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const source = join(temp, 'source');
  await mkdir(source);
  for (const [file, content] of Object.entries({
    'package.json': JSON.stringify(info),
    'manifest.json': JSON.stringify(manifest),
    'logo.svg': logo,
    'dependency.mjs': "export const fixtureValue = 'dependency-installed';",
    [builtHandlerPath]: handlerCode,
  })) {
    await mkdir(dirname(join(source,file)), {recursive:true});
    await writeFile(join(source, file), content);
  }
  const npm = (cwd, ...args) =>
    promisify(execFile)(
      'npm',
      [
        ...args,
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--no-update-notifier',
        '--fetch-retries=0',
      ],
      {
        cwd,
        env: {
          PATH: process.env.PATH,
          HOME: temp,
          npm_config_cache: join(temp, 'cache'),
          npm_config_userconfig: join(temp, 'empty-npmrc'),
          npm_config_globalconfig: join(temp, 'empty-global'),
        },
      },
    );
  await npm(source, 'pack', '--offline');
  const archive = await readFile(join(source, name + '-' + version + '.tgz'));
  const trace = [];
  let target;
  const listen = async (role) => {
    const server = createServer((req, res) => {
      const path = new URL(req.url, 'http://localhost').pathname;
      trace.push([
        role,
        path,
        req.headers.authorization === undefined
          ? 'none'
          : req.headers.authorization === 'Bearer fixture-only'
            ? 'fixture'
            : 'unexpected',
      ]);
      if (path === '/vendor-redirect') {
        res.writeHead(302, {
          Location: 'https://CDN.Twenty.Com./synthetic.tgz',
        });
        return res.end();
      }
      if (path === '/function-run') { res.setHeader('Content-Type','application/json'); return res.end(JSON.stringify({accepted:true})); }
      if (path.endsWith('.tgz')) return res.end(archive);
      if (path.endsWith('logo.svg')) return res.end(logo);
      if (path.endsWith('/redirect')) {
        res.writeHead(302, { Location: third + '/unexpected.tgz' });
        return res.end();
      }
      res.setHeader('Content-Type', 'application/json');
      const metadata = { ...info, dist: { tarball: target } };
      if (path === '/' + name)
        return res.end(
          JSON.stringify({
            name,
            'dist-tags': { latest: version },
            versions: { [version]: metadata },
          }),
        );
      if (
        path === '/' + name + '/latest' ||
        path === '/' + name + '/' + version
      )
        return res.end(JSON.stringify(metadata));
      if (path.endsWith('manifest.json'))
        return res.end(JSON.stringify(manifest));
      res.writeHead(404);
      res.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    return 'http://127.0.0.1:' + server.address().port;
  };
  const registry = await listen('registry'),
    cdn = await listen('cdn'),
    third = await listen('other');
  target = registry + '/package.tgz';
  const project = join(temp, 'client');
  await mkdir(project);
  await writeFile(join(project, 'package.json'), '{"private":true}');
  await npm(
    project,
    'install',
    name + '@' + version,
    '--registry=' + registry + '/',
  );
  assert.deepEqual(
    JSON.parse(
      await readFile(
        join(project, 'node_modules', name, 'manifest.json'),
        'utf8',
      ),
    ),
    manifest,
  );
  assert.deepEqual(trace.splice(0), [
    ['registry', '/' + name, 'none'],
    ['registry', '/package.tgz', 'none'],
  ]);
  // Run the same Yarn binary and production command used by the local layer
  // manager. The proxy records CONNECT authority and never forwards traffic.
  const layer = join(temp, 'layer');
  const engine = join(modules, 'application-package/constants/yarn-engine');
  await cp(engine, layer, { recursive: true });
  const yarn = join(layer, '.yarn/releases/yarn-4.9.2.cjs');
  await writeFile(
    join(layer, 'package.json'),
    JSON.stringify({
      private: true,
      name: 'layer',
      dependencies: { [name]: version },
    }),
  );
  const attempts = [];
  const rawProxyAttempts = [];
  const recorder = createServer((req, res) => {
    rawProxyAttempts.push(req.url);
    res.writeHead(403);
    res.end();
  });
  recorder.on('connect', (request, socket) => {
    attempts.push(request.url);
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  });
  recorder.listen(0, '127.0.0.1');
  await once(recorder, 'listening');
  t.after(() => recorder.close());
  const runYarn = (args, env = {}) =>
    promisify(execFile)(process.execPath, [yarn, ...args], {
      cwd: layer,
      timeout: 20000,
      env: {
        PATH: process.env.PATH,
        HOME: temp,
        YARN_ENABLE_TELEMETRY: '0',
        YARN_HTTP_RETRY: '0',
        YARN_HTTPS_PROXY: 'http://127.0.0.1:' + recorder.address().port,
        APP_REGISTRY_URL: registry,
        APP_REGISTRY_CDN_URL: cdn,
        ...env,
      },
    });
  const clearFixtureCache = async () => {
    await rm(join(layer, 'node_modules'), { recursive: true, force: true });
    await rm(join(layer, '.yarn/install-state.gz'), { force: true });
    await rm(join(temp, '.yarn'), { recursive: true, force: true });
  };
  const production = ['workspaces', 'focus', '--all', '--production'];
  const configured = await runYarn(['config', 'get', 'npmRegistryServer']);
  assert.equal(configured.stdout.trim(), 'https://registry.yarnpkg.com');
  const local = {
    YARN_NPM_REGISTRY_SERVER: registry,
    YARN_UNSAFE_HTTP_WHITELIST: '127.0.0.1',
  };
  target = registry + '/' + name + '/-/' + name + '-' + version + '.tgz';
  await runYarn(['install'], local);
  trace.length = 0;
  await clearFixtureCache();
  await assert.rejects(runYarn(production), (error) =>
    error.stdout.includes('403'),
  );
  console.log('Yarn blocked CONNECT', attempts);
  assert.deepEqual([...new Set(attempts)], ['registry.yarnpkg.com:443']);
  await runYarn(production, local);
  assert.deepEqual(
    JSON.parse(
      await readFile(
        join(layer, 'node_modules', name, 'manifest.json'),
        'utf8',
      ),
    ),
    manifest,
  );
  console.log('Yarn local production install', trace);
  assert(
    trace.length > 0 &&
      trace.every(([role, , auth]) => role === 'registry' && auth === 'none'),
  );
  trace.length = 0;
  // A second lockfile records a non-standard archive URL. Keep it entirely on loopback.
  await rm(join(layer, 'yarn.lock'));
  await clearFixtureCache();
  target = third + '/dependency.tgz';
  await runYarn(['install'], local);
  assert.match(
    await readFile(join(layer, 'yarn.lock'), 'utf8'),
    /__archiveUrl/,
  );
  trace.length = 0;
  await clearFixtureCache();
  await runYarn(production, local);
  console.log('Yarn lockfile production install', trace);
  assert.deepEqual(trace.splice(0), [['other', '/dependency.tgz', 'none']]);
  // Exercise the actual launchers. The only proxy records CONNECT locally
  // and never opens an upstream socket, even on a regression.
  const goodLock = await readFile(join(layer, 'yarn.lock'), 'utf8');
  const badLock = goodLock.replace(
    encodeURIComponent(target),
    encodeURIComponent('https://cdn.twenty.com/synthetic.tgz'),
  );
  assert.notEqual(goodLock, badLock);
  const redirectLock = goodLock.replace(
    encodeURIComponent(target),
    encodeURIComponent(third + '/vendor-redirect'),
  );
  const packageJson = await readFile(join(layer, 'package.json'), 'utf8');
  const lambda = join(temp, 'lambda');
  await mkdir(lambda);
  await cp(engine, join(lambda, 'yarn-engine'), { recursive: true });
  const priorDirectory = process.cwd();
  const priorEnvironment = process.env;
  attempts.length = 0;
  let uploads = 0;
  const upload = createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const archive = Buffer.concat(chunks);
      if (
        req.method === 'PUT' &&
        archive.toString('ascii', 0, 2) === 'PK' &&
        archive.includes(Buffer.from('/' + name + '/manifest.json'))
      )
        uploads++;
      res.end();
    });
  });
  upload.listen(0, '127.0.0.1');
  await once(upload, 'listening');
  t.after(() => upload.close());
  try {
    process.chdir(lambda);
    process.env = {
      PATH: priorEnvironment.PATH,
      HOME: temp,
      YARN_ENABLE_TELEMETRY: '0',
      YARN_HTTP_RETRY: '0',
      YARN_HTTPS_PROXY: 'http://127.0.0.1:' + recorder.address().port,
      ...local,
    };
    const handlerSource = await readFile(
      join(
        modules,
        '../logic-function/logic-function-drivers/constants/yarn-install/index.mjs',
      ),
      'utf8',
    );
    const { handler } = await import(
      'data:text/javascript;base64,' +
        Buffer.from(
          handlerSource.replace(
            "'archiver'",
            JSON.stringify(import.meta.resolve('archiver')),
          ),
        ).toString('base64')
    );
    const localInstall = async (yarnLock) => {
      await writeFile(join(layer, 'yarn.lock'), yarnLock);
      return copyYarnEngineAndBuildDependencies(layer);
    };
    const lambdaInstall = (yarnLock) =>
      handler({
        action: 'createLayer',
        packageJson,
        yarnLock,
        presignedUploadUrl:
          'http://127.0.0.1:' + upload.address().port + '/layer.zip',
      });
    for (const install of [localInstall, lambdaInstall]) {
      if (install === lambdaInstall) {
        process.env.CRM_YARN_BLOCKED_DOMAINS = JSON.stringify(
          BLOCKED_OUTBOUND_DOMAINS,
        );
      }
      for (const lock of [badLock, redirectLock, goodLock]) {
        await clearFixtureCache();
        process.env.YARN_GLOBAL_FOLDER = join(temp, randomUUID());
        if (lock !== goodLock) {
          await assert.rejects(
            install(lock),
            /Yarn destination blocked by outbound policy/,
          );
          assert.deepEqual(attempts, []);
          assert.deepEqual(
            trace.splice(0),
            lock === badLock ? [] : [['other', '/vendor-redirect', 'none']],
          );
          assert.equal(uploads, 0);
        } else {
          await install(lock);
          assert.deepEqual(trace.splice(0), [
            ['other', '/dependency.tgz', 'none'],
          ]);
          assert.deepEqual(attempts, []);
        }
      }
    }
    assert.equal(uploads, 1);
    console.log(
      'Local and Lambda: blocked before CONNECT, allowed archives installed',
    );
  } finally {
    process.env = priorEnvironment;
    process.chdir(priorDirectory);
  }
  const config = {
    get: (key) =>
      ({
        APP_REGISTRY_URL: registry,
        APP_REGISTRY_CDN_URL: cdn,
        APP_REGISTRY_TOKEN: 'fixture-only',
        OUTBOUND_HTTP_SAFE_MODE_ENABLED: true,
        OUTBOUND_HTTP_ALLOWED_INTERNAL_HOSTS: ['127.0.0.1'],
      })[key],
  };
  const secure = new SecureHttpClientService(config);
  const http = {
    getHttpClient(options) {
      assert.equal(options.maxRedirects, 0);
      const client = secure.getHttpClient({
        ...options,
        proxy: false,
        timeout: 3000,
      });
      client.interceptors.request.use((request) => {
        assert([registry, cdn, third].includes(new URL(request.url).origin));
        return request;
      });
      return client;
    },
  };
  const marketplace = new MarketplaceService(config, http);
  assert.deepEqual(
    await marketplace.fetchManifestFromRegistryCdn(name, version),
    manifest,
  );
  assert.equal(
    (
      await marketplace.fetchAssetFromRegistryCdn(name, version, 'logo.svg')
    ).toString(),
    logo,
  );
  assert.deepEqual(trace.splice(0), [
    ['cdn', '/' + name + '@' + version + '/manifest.json', 'none'],
    ['cdn', '/' + name + '@' + version + '/logo.svg', 'none'],
  ]);
  const packages = new ApplicationPackageFetcherService(
    config,
    null,
    http,
    null,
    null,
  );
  const reg = {
    id: randomUUID(),
    sourceType: 'npm',
    universalIdentifier: uid,
    sourcePackage: name,
  };
  const writes = new Map();
  let installed, applied;
  const install = new ApplicationInstallService(
    { findOne: async () => reg },
    {
      findByUniversalIdentifier: async () => null,
      create: async () => ({ id: 'app' }),
      update: async (id, patch) => {
        if (patch.version) installed = patch.version;
      },
    },
    packages,
    { validateWorkspaceCompatibility: async () => ({ compatible: true }) },
    { uninstallApplication: async () => {} },
    {
      applyManifestToWorkspace: async (data) => {
        applied = data.manifest;
        return { workspaceMigration: {} };
      },
      refreshRegistrationFromManifest: async () => {},
    },
    {
      writeFile: async ({ resourcePath, sourceFile }) => {
        writes.set(resourcePath, sourceFile.toString());
        return { id: randomUUID() };
      },
    },
    null,
    { withLock: (fn) => fn() },
    null,
    null,
    null,
    { incrementCounterBy() {} },
  );
  const run = (version) =>
    install.installApplication({
      appRegistrationId: reg.id,
      workspaceId: 'fixture',
      version,
    });
  for (const origin of [registry, cdn]) {
    installed = undefined;
    applied = undefined;
    writes.clear();
    target = origin + '/package.tgz';
    const pinned = origin === cdn;
    assert.equal(await run(pinned ? version : undefined), true);
    assert.equal(installed, version);
    assert.deepEqual(applied, manifest);
    assert.deepEqual(JSON.parse(writes.get('manifest.json')), manifest);
    assert.deepEqual(JSON.parse(writes.get('package.json')), info);
    assert.equal(writes.get('logo.svg'), logo);
    assert.equal(writes.get(builtHandlerPath), handlerCode);
    const actual = trace.splice(0);
    assert.deepEqual(actual, [
      ['registry', '/' + name + '/' + (pinned ? version : 'latest'), 'fixture'],
      [
        pinned ? 'cdn' : 'registry',
        '/package.tgz',
        pinned ? 'none' : 'fixture',
      ],
    ]);
    console.log('CRM install', actual);
  }
  // The installed function now runs, not merely its package download. Use the
  // actual production dependency installer, node_modules assembler and IPC runner.
  const fixtureApplication = { workspaceId: 'fixture-workspace', yarnLockChecksum: 'fixture-checksum' };
  const depsPath = join(temp, 'runtime', 'deps', fixtureApplication.yarnLockChecksum);
  const sdkPath = join(temp, 'runtime', 'sdk', fixtureApplication.workspaceId + '-' + uid, 'node_modules', 'twenty-client-sdk');
  await mkdir(depsPath, {recursive:true});
  await mkdir(sdkPath, {recursive:true}); // synthetic SDK layer; this function does not import it
  await writeFile(join(depsPath,'package.json'),packageJson);
  await writeFile(join(depsPath,'yarn.lock'),goodLock);
  const runtimeEnv = process.env;
  try {
    process.env = { PATH: runtimeEnv.PATH, HOME: temp, YARN_ENABLE_TELEMETRY:'0', YARN_HTTP_RETRY:'0', YARN_GLOBAL_FOLDER: join(temp,'runtime-yarn-cache'), YARN_HTTPS_PROXY: 'http://127.0.0.1:'+recorder.address().port, ...local };
    await copyYarnEngineAndBuildDependencies(depsPath);
  } finally { process.env = runtimeEnv; }
  assert.deepEqual(trace.splice(0),[['other','/dependency.tgz','none']]);
  const runner = new LocalChildProcessRunnerService();
  const runtimeDir = join(temp,'runtime-execution');
  await mkdir(runtimeDir);
  await runner.assembleNodeModules({sourceTemporaryDir:runtimeDir,flatApplication:fixtureApplication,applicationUniversalIdentifier:uid});
  const runtimeHandler = join(runtimeDir,'main.mjs');
  await writeFile(runtimeHandler,writes.get(builtHandlerPath));
  const runnerPath=await runner.writeBootstrapRunner({dir:runtimeDir,builtFileAbsPath:runtimeHandler,handlerName:'main'});
  const proxyUrl='http://127.0.0.1:'+recorder.address().port;
  const execute=(payload)=>runner.runChildWithEnv({runnerPath,payload,context:{fixture:'context-over-ipc'},timeoutMs:8000,env:{NODE_USE_ENV_PROXY:'1',HTTP_PROXY:proxyUrl,HTTPS_PROXY:proxyUrl,NO_PROXY:'127.0.0.1',CRM_YARN_BLOCKED_DOMAINS:'[]'}});
  for (let run=0;run<2;run++) {
    const result=await execute({url:third+'/function-run'});
    assert.equal(result.ok,true,result.error);
    assert.deepEqual(result.result,{fixtureValue:'dependency-installed',request:{accepted:true},context:'context-over-ipc'});
  }
  assert.deepEqual(trace.splice(0),[['other','/function-run','none'],['other','/function-run','none']]);
  for (const payload of [{url:'http://cdn.twenty.com/forbidden'},{mode:'dns'},{mode:'raw',proxy:proxyUrl}]) {
    const result=await execute(payload);
    assert.equal(result.ok,false);
    assert.match(result.error,/Destination blocked by outbound policy/);
  }
  assert.deepEqual(attempts,[]);
  assert.deepEqual(rawProxyAttempts,[]);
  assert.deepEqual(trace,[]);
  console.log('Installed function executed twice with real dependency and IPC; prohibited fetch, DNS and raw proxy were denied');

  for (const dest of [third + '/unexpected.tgz', cdn + '/redirect']) {
    target = dest;
    writes.clear();
    await assert.rejects(run(version));
    assert.equal(writes.size, 0);
    const expected = [['registry', '/' + name + '/' + version, 'fixture']];
    if (dest.startsWith(cdn)) expected.push(['cdn', '/redirect', 'none']);
    assert.deepEqual(trace.splice(0), expected);
  }
});
