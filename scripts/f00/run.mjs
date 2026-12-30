// Node 24. This runner collects evidence. It never edits G99 runtime.json.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdtempSync,
  existsSync,
  mkdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, delimiter, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import release from '../check-crm-release.cjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const here = join(root, 'scripts/f00');
const read = (p) => readFileSync(p, 'utf8');
const plan = {
  'workspace-isolation': ['ownership'],
  'auth-mcp-oauth': ['consent'],
  'api-sdk': ['sdk'],
  'ai-help-python': ['python'],
  sms: ['kavenegar', 'razpayamak'],
  bale: ['bale'],
  telegram: ['telegram'],
  'email-calendar': ['calendar'],
  'workflow-http-webhook': ['webhook'],
  'marketplace-worker': ['registry-urls', 'website-marketplace'],
  'partner-webhook': ['partner'],
  'enterprise-offline': ['enterprise'],
  'legal-history': ['history'],
  'ui-fa-en-pwa': ['crm-assets', 'browser'],
  website: ['website-shell'],
  'network-egress': ['vendor-egress'],
};
const fixtures = new Set([
  'ownership',
  'consent',
  'sdk',
  'bale',
  'kavenegar',
  'razpayamak',
  'telegram',
  'calendar',
  'webhook',
  'partner',
  'enterprise',
  'history',
]);
const safeEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    /^(PATH|HOME|USERPROFILE|SYSTEMROOT|WINDIR|TEMP|TMP|TMPDIR|LOCALAPPDATA|LANG|CRM_CHROMIUM_PATH|PLAYWRIGHT_BROWSERS_PATH)$/i.test(
      key,
    ),
  ),
);
if (!safeEnv.CRM_CHROMIUM_PATH) {
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ...[
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA,
    ]
      .filter(Boolean)
      .flatMap((p) => [
        join(p, 'Microsoft/Edge/Application/msedge.exe'),
        join(p, 'Google/Chrome/Application/chrome.exe'),
      ]),
  ];
  const browser = candidates.find((file) => existsSync(file));
  if (browser) safeEnv.CRM_CHROMIUM_PATH = browser;
}
function exec(command, args, options = {}) {
  const output = spawnSync(command, args, {
    cwd: root,
    env: safeEnv,
    encoding: 'utf8',
    timeout: 90000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
    ...options,
  });
  return {
    code: output.status,
    problem: output.error?.code || output.signal,
    text: [output.stdout, output.stderr].filter(Boolean).join('\n'),
  };
}
function git(...args) {
  const r = exec('git', args);
  return r.code === 0 ? r.text.trim() : null;
}
export function diagnose(r) {
  if (r.problem === 'ETIMEDOUT') return 'TIMEOUT';
  if (r.problem) return r.problem;
  if (
    /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|Cannot find (?:package|module)|Could not resolve|No module named|Executable doesn't exist|ENOENT/.test(
      r.text,
    )
  )
    return 'MISSING_DEPENDENCY';
  return 'CHECK_FAILED';
}
export function summarize(results) {
  return release.phases.map((name) => {
    const parts = (plan[name] ?? []).map(
      (k) => results[k] ?? { state: 'PENDING' },
    );
    const state = parts.some((p) => p.state === 'FAIL')
      ? 'FAIL'
      : parts.length && parts.every((p) => p.state === 'OK')
        ? 'OK'
        : parts.some((p) => p.state === 'OK')
          ? 'PARTIAL'
          : 'UNAVAILABLE';
    return {
      name,
      component: state,
      checks: plan[name] ?? [],
      acceptance: 'UNVERIFIED',
    };
  });
}
export function runEach(names, perform, save) {
  const results = {};
  for (const name of names) {
    try {
      results[name] = perform(name);
    } catch (e) {
      results[name] = { state: 'FAIL', reason: e.code ?? 'RUNNER_ERROR' };
    }
    save(results, name);
  }
  return results;
}
function prepareTools(dir, online) {
  const lock = JSON.parse(read(join(here, 'tools.lock.json')));
  const pkg = { ...lock.packages[''], private: true };
  for (const [path, item] of Object.entries(lock.packages)) {
    if (
      path &&
      (new URL(item.resolved).origin !== 'https://registry.npmjs.org' ||
        !item.integrity.startsWith('sha512-'))
    )
      throw Error('Unexpected tool registry');
  }
  const installed = createRequire(join(root, 'package.json'));
  const missing = Object.keys(pkg.dependencies).filter((name) => {
    try {
      installed.resolve(name);
      return false;
    } catch {
      return true;
    }
  });
  if (!missing.length) return { base: root, mode: 'existing' };
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
  copyFileSync(join(here, 'tools.lock.json'), join(dir, 'package-lock.json'));
  // Never install into the checkout. On Windows use the bundled npm CLI without a command shell.
  const npm =
    process.platform === 'win32'
      ? [
          process.execPath,
          join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
        ]
      : ['npm'];
  for (const offline of online ? [true, false] : [true]) {
    const result = exec(
      npm[0],
      [
        ...npm.slice(1),
        'ci',
        '--registry=https://registry.npmjs.org',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--fetch-retries=1',
        ...(offline ? ['--offline'] : []),
      ],
      {
        cwd: dir,
        timeout: 120000,
        env: {
          ...safeEnv,
          ...Object.fromEntries(
            Object.entries(process.env).filter(([k]) =>
              /^(HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|NPM_CONFIG_CACHE)$/i.test(
                k,
              ),
            ),
          ),
        },
      },
    );
    if (result.code === 0)
      return { base: dir, mode: offline ? 'cache' : 'registry' };
  }
  return { base: root, mode: 'unavailable', missing };
}
function toolForPython() {
  for (const bin of [
    process.env.F00_PYTHON,
    'python3',
    '/usr/bin/python3',
  ].filter(Boolean)) {
    const probe = exec(
      bin,
      ['-c', 'import requests,sys; print(sys.executable)'],
      { timeout: 5000 },
    );
    if (probe.code === 0) return dirname(probe.text.trim());
  }
}
function runCheck(name, tools, dir) {
  let args,
    env = {
      ...safeEnv,
      F00_MODULE_ROOT: tools.base,
      NODE_PATH: join(tools.base, 'node_modules'),
    };
  if (fixtures.has(name)) args = [join(here, 'fixtures.mjs'), name];
  else if (name === 'python') {
    const python = toolForPython();
    if (!python) return { state: 'UNAVAILABLE', reason: 'PYTHON3_REQUESTS' };
    env.PATH = python + delimiter + process.env.PATH;
    const script = 'check-r09-python-compatibility.mjs';
    let entry = join(root, 'scripts', script);
    if (tools.base !== root) {
      copyFileSync(entry, join(dir, script));
      entry = join(dir, script);
    }
    args = [entry, root];
  } else if (name === 'browser')
    args = ['--test', 'scripts/check-crm-pwa.test.mjs'];
  else if (name === 'release-checker')
    args = ['--test', 'scripts/check-crm-release.test.cjs'];
  else args = ['--test', 'scripts/check-' + name + '.test.mjs'];
  const before = Date.now();
  let r = exec(process.execPath, args, { env });
  let attempts = 1;
  if (r.problem === 'ETIMEDOUT') {
    r = exec(process.execPath, args, { env });
    attempts++;
  }
  const reason =
    r.code !== 0
      ? diagnose(r)
      : /(?:^|\n)(?:ℹ|#) skipped [1-9]/.test(r.text)
        ? 'SKIPPED'
        : undefined;
  const state = !reason
    ? 'OK'
    : ['MISSING_DEPENDENCY', 'SKIPPED'].includes(reason)
      ? 'UNAVAILABLE'
      : 'FAIL';
  const passed = Number(r.text.match(/(?:^|\n)(?:ℹ|#) pass (\d+)/)?.[1] ?? 0);
  return {
    state,
    reason,
    attempts,
    ms: Date.now() - before,
    testsPassed: passed || undefined,
  };
}
function main() {
  const { values } = parseArgs({
    options: {
      fetch: { type: 'boolean' },
      out: { type: 'string' },
      live: { type: 'boolean' },
      builder: { type: 'string' },
    },
  });
  const parent = resolve(values.out || tmpdir());
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, 'crm-f00-'));
  const work = mkdtempSync(join(tmpdir(), 'f00-tools-'));
  const head = git('rev-parse', '--show-toplevel');
  const sha =
    head && resolve(head) === resolve(root) ? git('rev-parse', 'HEAD') : null;
  const clean = Boolean(sha && git('status', '--porcelain') === '');
  const report = {
    sha,
    clean,
    started: new Date().toISOString(),
    forbiddenConnections: null,
    ownerApproval: null,
    releaseApproved: false,
  };
  console.log('Evidence', dir);
  const persist = () => {
    report.scenarios = summarize(report.results);
    writeFileSync(
      join(dir, 'checks.json'),
      JSON.stringify(report, null, 2) + '\n',
      { mode: 0o600 },
    );
    writeFileSync(
      join(dir, 'checks.md'),
      [
        '# F00 — component checks',
        '',
        'Source ' + (sha ?? 'unverified') + ' / clean ' + clean,
        '',
        '| Scenario | Component | Runtime acceptance | Evidence |',
        '|---|---|---|---|',
        ...report.scenarios.map(
          (row) =>
            '| ' +
            [
              row.name,
              row.component,
              row.acceptance,
              row.checks
                .map(
                  (k) =>
                    k +
                    ' ' +
                    (report.results[k]?.reason ??
                      report.results[k]?.state ??
                      'pending'),
                )
                .join(', '),
            ].join(' | ') +
            ' |',
        ),
        '',
        'G99 remains separate. Overall egress is unmeasured. See checks.json for runtime samples and build status.',
        '',
      ].join('\n'),
      { mode: 0o600 },
    );
  };
  try {
    let tools;
    try {
      tools = prepareTools(work, values.fetch);
    } catch {
      tools = { base: root, mode: 'provisioning-error' };
    }
    report.tools = { mode: tools.mode, missing: tools.missing };
    const checks = [
      ...new Set([...Object.values(plan).flat(), 'release-checker']),
    ];
    runEach(
      checks,
      (name) => runCheck(name, tools, work),
      (results, name) => {
        report.results = results;
        persist();
        console.log(name, results[name].state, results[name].reason ?? '');
      },
    );
    // A build or a missing Docker daemon must never suppress independent tests.
    if (values.builder) {
      if (
        !clean ||
        !sha ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(values.builder)
      )
        report.build = { state: 'UNAVAILABLE', reason: 'CHECK_GIT_OR_BUILDER' };
      else {
        const build = exec(
          'docker',
          [
            'buildx',
            'build',
            '--builder',
            values.builder,
            '--target',
            'twenty',
            '--load',
            '--progress=plain',
            '--build-arg',
            'CRM_REVISION=' + sha,
            '--build-arg',
            'APP_VERSION=2.42.0+' + sha,
            '-f',
            'packages/twenty-docker/twenty/Dockerfile',
            '-t',
            'crm-f00:' + sha,
            '.',
          ],
          { env: process.env, timeout: 3600000, stdio: 'inherit' },
        );
        const label =
          build.code === 0
            ? exec(
                'docker',
                [
                  'image',
                  'inspect',
                  '--format',
                  '{{index .Config.Labels "org.opencontainers.image.revision"}}',
                  'crm-f00:' + sha,
                ],
                { env: process.env },
              ).text.trim()
            : null;
        report.build = {
          state: label === sha ? 'OK' : 'FAIL',
          exit: build.code,
          problem: build.problem,
        };
      }
      persist();
    }
    if (values.live) {
      const live = exec(process.execPath, [join(here, 'probe.mjs')], {
        timeout: 40000,
      });
      try {
        report.observations = JSON.parse(live.text);
      } catch {
        report.observations = {
          probe: { state: 'FAIL', reason: 'PROBE_ERROR' },
        };
      }
    }
    report.finished = new Date().toISOString();
    persist();
    const states = [
      ...Object.values(report.results),
      ...Object.values(report.observations ?? {}),
      ...(report.build ? [report.build] : []),
    ].map((x) => x.state);
    console.log(
      'Component rows OK',
      report.scenarios.filter((x) => x.component === 'OK').length,
      '/',
      release.phases.length,
      '— NOT release approval',
    );
    process.exitCode = states.includes('FAIL')
      ? 1
      : states.every((x) => x === 'OK')
        ? 0
        : 2;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main();
