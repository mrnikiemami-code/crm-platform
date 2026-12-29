// Isolated regression gate: real application tool, local Python and requests;
// loopback MCP and fake E2B/metadata/JWT/storage boundaries only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild';

const repo = resolve(process.argv[2] ?? '.');
const serverSrc = join(repo, 'packages/twenty-server/src');
const sharedSrc = join(repo, 'packages/twenty-shared/src');
const require = createRequire(import.meta.url);
const temporary = mkdtempSync(join(tmpdir(), 'crm-r09-'));
const core = 'src/engine/core-modules/';
const toolPath = core + 'tool/tools/code-interpreter-tool/';
const codePath = core + 'code-interpreter/';
const metadata = 'src/engine/metadata-modules/';
const standard = 'src/engine/workspace-manager/twenty-standard-application/';
const actual = [
  toolPath + 'code-interpreter-tool',
  toolPath + 'get-code-interpreter-server-url.util',
  codePath + 'code-interpreter.service',
  codePath + 'drivers/local.driver',
  codePath + 'drivers/utils/get-or-create-session-sandbox.util',
  codePath + 'drivers/utils/release-session-sandboxes.util',
  codePath + 'drivers/utils/sweep-expired-session-sandboxes.util',
  codePath + 'constants/session-sandbox-metadata-key.constant',
  metadata + 'flat-skill/utils/resolve-standard-python-skill.util',
  metadata + 'flat-skill/utils/from-flat-skill-to-skill-dto.util',
  metadata + 'skill/skill.service',
  standard + 'utils/skill-metadata/create-standard-flat-skill-metadata.util',
  standard + 'constants/standard-skill.constant',
  standard + 'constants/standard-crm-python-skill-content.constant',
  'twenty-shared/application',
];
const fixtureClassNames = [
  'ApplicationService', 'FileStorageService', 'FileUrlService', 'FileService',
  'JwtWrapperService', 'SecureHttpClientService', 'TwentyConfigService',
  'CodeInterpreterDriverFactory', 'WorkspaceManyOrAllFlatEntityMapsCacheService',
  'WorkspaceMigrationValidateBuildAndRunService', 'WorkspaceMigrationBuilderException',
  'SkillException',
];
const fixtures = [
  ...fixtureClassNames.map(name => `export class ${name} {}`),
  'export const JwtTokenTypeEnum = { ACCESS: "ACCESS" };',
  'export const AuthProviderEnum = { Password: "password" };',
  'export const FileFolder = { AgentChat: "AgentChat" };',
  'export const SkillExceptionCode = {};',
  'export const ApplicationRegistrationSourceType = { LOCAL: "LOCAL" };',
  'export const Injectable = () => target => target;',
  'export class Logger { log() {} debug() {} warn() {} error() {} }',
  'export { randomUUID as v4 } from "node:crypto";',
  'export const isDefined = value => value !== null && value !== undefined;',
  'export const findFlatEntityByIdInFlatEntityMaps = ({flatEntityMaps, flatEntityId}) => flatEntityMaps.byUniversalIdentifier[flatEntityMaps.universalIdentifierById[flatEntityId]];',
  'export const findFlatEntityByIdInFlatEntityMapsOrThrow = findFlatEntityByIdInFlatEntityMaps;',
  'export const fromCreateSkillInputToUniversalFlatSkillToCreate = () => { throw Error("unexpected write") };',
  'export const fromDeleteSkillInputToFlatSkillOrThrow = fromCreateSkillInputToUniversalFlatSkillToCreate;',
  'export const fromUpdateSkillInputToFlatSkillToUpdateOrThrow = fromCreateSkillInputToUniversalFlatSkillToCreate;',
].join('\n');
const result = await build({
  stdin: { contents: actual.map(path => `export * from "${path}";`).join('\n'), resolveDir: repo },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'r09-isolated-boundaries',
    setup(builder) {
      builder.onResolve({ filter: /^zod$/ }, () => ({ path: require.resolve('zod'), external: true }));
      builder.onResolve({ filter: /^twenty-shared\/(utils|application)$/ }, ({path}) => ({path, namespace: 'shared'}));
      builder.onLoad({ filter: /.*/, namespace: 'shared' }, ({path}) => ({
        contents: path.endsWith('/utils')
          ? `export { isBlockedOutboundHost } from "${join(sharedSrc, 'utils/isBlockedOutboundHost.ts')}"; export const isDefined = v => v != null;`
          : `export * from "${join(sharedSrc, 'application/constants/TwentyStandardApplicationUniversalIdentifier.ts')}"; export const TWENTY_STANDARD_APPLICATION_NAME = 'CRM';`,
        resolveDir: repo, loader: 'ts',
      }));
      builder.onResolve({ filter: /^src\// }, ({path}) => {
        const useSource = path.startsWith(toolPath) ||
          (path.startsWith(codePath) && !path.endsWith('code-interpreter-driver.factory')) ||
          actual.includes(path) ||
          path.startsWith(standard + 'utils/skill-metadata/') ||
          path === standard + 'constants/twenty-standard-applications';
        return useSource ? { path: join(serverSrc, path.slice(4) + '.ts') } : { path, namespace: 'fixture' };
      });
      builder.onResolve({ filter: /^(?:@nestjs\/common|twenty-shared\/types|uuid)$/ }, ({path}) => ({path, namespace: 'fixture'}));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: fixtures, resolveDir: repo }));
    },
  }],
});
const bundle = join(temporary, 'r09.cjs');
writeFileSync(bundle, result.outputFiles[0].text);
const {
  CodeInterpreterTool, CodeInterpreterService, LocalDriver, getCodeInterpreterServerUrl,
  getOrCreateSessionSandbox, releaseSessionSandboxes, sweepExpiredSessionSandboxes,
  SESSION_SANDBOX_METADATA_KEY: CURRENT, LEGACY_SESSION_SANDBOX_METADATA_KEY: LEGACY,
  resolveStandardPythonSkill, fromFlatSkillToSkillDto, SkillService,
  STANDARD_FLAT_SKILL_METADATA_BUILDERS_BY_SKILL_NAME: builders,
  STANDARD_CODE_INTERPRETER_SKILL_CONTENT: codeContent,
  STANDARD_DATA_MANIPULATION_SKILL_CONTENT: dataContent,
  TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER: standardApplicationId,
} = require(bundle);

const calls = [], issued = new Map(), uploaded = [];
let redirectHits = 0, redirectNext = false;
const server = createServer(async (req, res) => {
  if (req.url === '/redirect-target') { redirectHits++; res.end(); return; }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const request = JSON.parse(raw);
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  const scope = issued.get(token);
  calls.push({ route: req.url, accept: req.headers.accept, token, request, scope });
  res.setHeader('Content-Type', 'application/json');
  const reply = (value, error = false, rawText = false) => res.end(JSON.stringify({
    jsonrpc: '2.0', id: request.id,
    result: { content: [{type: 'text', text: rawText ? value : JSON.stringify(value)}], isError: error },
  }));
  if (req.url !== '/mcp' || !scope) { res.statusCode = 401; return res.end(); }
  if (redirectNext) {
    redirectNext = false; res.statusCode = 307; res.setHeader('Location', '/redirect-target'); return res.end();
  }
  const {name, arguments: args} = request.params;
  const workspace = scope.workspaceId;
  if (name === 'get_tool_catalog') {
    const catalog = {read: [
      {name:'find_many_companies', description:'List companies'},
      {name:'find_one_company', description:'Read company'},
    ], ...(workspace === 'A' ? {write: [{name:'upsert_many_people', description:'Upsert people'}]} : {})};
    return reply({catalog: args.categories ? Object.fromEntries(Object.entries(catalog).filter(([key]) => args.categories.includes(key))) : catalog});
  }
  if (name === 'list_skills') return reply({skills: ['code-interpreter']});
  if (name === 'load_skills') return reply('native tool denied', true, true);
  if (name === 'search_help_center') return res.end(JSON.stringify({jsonrpc:'2.0', id:request.id, error:{code:-1, message:'fixture JSON-RPC error'}}));
  if (name !== 'execute_tool') return reply('unknown native tool', true, true);
  const {toolName, arguments: a} = args;
  if (toolName === 'find_one_company') {
    if (!a.id.startsWith(workspace + '-')) return reply('record access denied', true, true);
    return reply({success:true, result:{id:a.id}});
  }
  if (toolName === 'find_many_companies') {
    const keys = a.domainName?.primaryLinkUrl?.in ?? ['one'];
    return reply({success:true, result:{records: keys.map(key => ({id:workspace+'-'+key, name:key, domainName:{primaryLinkUrl:key}}))}});
  }
  if (toolName === 'upsert_many_people' && workspace === 'A') {
    return reply({success:true, result:{created:a.records.length - 1, updated:1}});
  }
  if (toolName === 'bad_counts') return reply({success:true, result:{created:1}});
  if (toolName === 'wrapped_failure') return reply({success:false, message:'wrapped permission denied'});
  return reply('permission denied', true, true);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let instanceUrl = `http://127.0.0.1:${server.address().port}`;
const driver = new LocalDriver({timeoutMs:15000, idleTimeoutMs:60000});
const config = {get: key => key === 'SERVER_URL' ? instanceUrl : 'LOCAL'};
const service = new CodeInterpreterService({getCurrentDriver: () => driver}, config);
const tool = new CodeInterpreterTool(service, {
  writeFile: async data => {uploaded.push(data); return {id:data.fileId};},
}, {
  getFileContentById: async ({workspaceId}) => ({
    buffer:Buffer.from('fixture-'+workspaceId), mimeType:'text/plain',
  }),
}, {
  signFileByIdUrl: async ({fileId,workspaceId}) => `https://crm.invalid/${workspaceId}/${fileId}`,
}, {
  findWorkspaceTwentyStandardAndCustomApplicationOrThrow: async ({workspaceId}) => ({
    workspaceCustomFlatApplication:{universalIdentifier: 'app-'+workspaceId},
  }),
}, {}, config, {
  signAsyncOrThrow: async (payload, options) => {
    assert.equal(options.expiresIn, '5m');
    assert.equal(payload.userWorkspaceId, 'member-'+payload.workspaceId);
    assert.equal(payload.userId, 'user-'+payload.workspaceId);
    assert.equal(payload.sub, payload.userId);
    const token = 'fixture-token-'+issued.size;
    issued.set(token,payload);
    return token;
  },
});
after(async () => {
  // Local driver's dev-only child processes are not E2B sandboxes.
  for (const session of driver.sessions.values()) session.child.kill('SIGKILL');
  await new Promise(resolve => server.close(resolve));
  rmSync(temporary, {recursive:true, force:true});
});

async function run(code, {workspaceId='A', threadId='one', files} = {}) {
  const states = [];
  const result = await tool.execute({code, files, loadingMessage:'Fixture'}, {
    workspaceId, threadId, userId:'user-'+workspaceId, userWorkspaceId:'member-'+workspaceId,
    onCodeExecutionUpdate: state => states.push(state),
  });
  assert.equal(states[0].state, 'pending');
  assert.ok(states.every(state => state.code === code), 'history contains original code only');
  assert.equal(states.at(-1).state, result.success ? 'completed' : 'error');
  return result;
}
function output(result) {
  assert.equal(result.success,true, result.stderr || result.error);
  return JSON.parse(result.stdout.trim());
}

test('fresh CRM Python: actual HTTP catalog/list/read/nested lookup/batched write/native list', async () => {
  const start = calls.length;
  const value = output(await run(`
import json, os
assert 'twen'+'ty' not in globals()
assert 'TW'+'ENTY_API_TOKEN' not in os.environ
catalog = crm.list_tools()
restricted = crm.list_tools(['read'])
listed = crm.call_tool('find_many_companies', {'limit': 5})
one = crm.call_tool('find_one_company', {'id': 'A-one'})
keys = [str(i) for i in range(201)] + ['0', None]
lookup = crm.lookup_by('companies', 'domainName.primaryLinkUrl', keys, select=['name'])
bulk = crm.bulk_upsert('people', [{'name':str(i)} for i in range(201)])
skills = crm.call_tool('list_skills')
print(json.dumps([catalog, restricted, listed, one, lookup, bulk, skills]))
`));
  assert.equal(value[0].length,3); assert.equal(value[1].length,2);
  assert.equal(value[2].records[0].id,'A-one'); assert.equal(value[3].id,'A-one');
  assert.equal(Object.keys(value[4]).length,201); assert.equal(value[4]['200'],'A-200');
  assert.deepEqual(value[5],{created:199,updated:2,upserted:201,failed:0,errors:[]});
  assert.deepEqual(value[6],{skills:['code-interpreter']});
  const sent = calls.slice(start);
  assert.ok(sent.every(c => c.route === '/mcp' && c.accept === 'application/json' && c.scope.workspaceId === 'A' && c.request.method === 'tools/call'));
  assert.ok(sent.every(c => !JSON.stringify(c.request).includes(c.token)));
  const lookups = sent.filter(c => c.request.params.arguments.arguments?.domainName);
  assert.deepEqual(lookups.map(c => c.request.params.arguments.arguments.domainName.primaryLinkUrl.in.length),[200,1]);
  assert.ok(lookups.every(c => JSON.stringify(c.request.params.arguments.arguments.select) === JSON.stringify(['id','domainName.primaryLinkUrl','name'])));
  assert.deepEqual(sent.filter(c => c.request.params.arguments.toolName === 'upsert_many_people').map(c => c.request.params.arguments.arguments.records.length),[200,1]);
});

test('old Python object/class/env and indirect saved functions retain state and fresh credentials', async () => {
  const previous = output(await run(`
state_marker = 'persist'
import os, json
def saved_lookup():
    return twenty.call_tool('find_one_company', {'id':'A-indirect'})
old_result = twenty.call_tool('find_one_company', {'id': 'A-old'})
class_result = TwentyMCP().call_tool('find_one_company', {'id': 'A-class'})
print(json.dumps([old_result, class_result, os.environ['TWENTY_SERVER_URL'] == os.environ['CRM_SERVER_URL'], os.environ['TWENTY_API_TOKEN'] == os.environ['CRM_API_TOKEN'], len(twenty.list_tools())]))
`));
  assert.deepEqual(previous,[{id:'A-old'},{id:'A-class'},true,true,3]);
  const oldToken = calls.at(-1).token;
  const current = output(await run(`
print(json.dumps([state_marker, saved_lookup(), os.environ['TW'+'ENTY_API_TOKEN'] == os.environ['CRM_API_TOKEN'], crm.call_tool('find_one_company', {'id':'A-new'})]))
`));
  assert.deepEqual(current,['persist',{id:'A-indirect'},true,{id:'A-new'}]);
  assert.notEqual(calls.at(-1).token, oldToken);
  assert.equal((await run('twenty = 41')).success,true);
  assert.deepEqual(output(await run('print(json.dumps(twenty + 1))')),42);
});

test('workspace/thread isolation, scoped catalog, and file round trip', async () => {
  const saved = await run(`
import json
print(json.dumps(open('/home/user/input.txt').read()))
with open('/home/user/output/report.txt','w') as f:
    f.write('synthetic report')
`, {files:[{filename:'input.txt',fileId:'fixture-file'}]});
  assert.equal(output(saved),'fixture-A');
  assert.equal(saved.files[0].filename,'report.txt');
  assert.ok(saved.files[0].url.startsWith('https://crm.invalid/A/'));
  assert.equal(uploaded.at(-1).workspaceId,'A');
  assert.equal(uploaded.at(-1).sourceFile.toString(),'synthetic report');
  const check = `
import json, os
print(json.dumps([globals().get('state_marker'), os.path.exists('/home/user/input.txt'), len(crm.list_tools()), 'twen'+'ty' in globals(), 'TW'+'ENTY_API_TOKEN' in os.environ]))
`;
  assert.deepEqual(output(await run(check,{workspaceId:'B'})),[null,false,2,false,false]);
  assert.deepEqual(output(await run(check,{threadId:'two'})),[null,false,3,false,false]);
  assert.deepEqual(output(await run(check)),['persist',true,3,true,true]);
});

test('MCP errors are not silent successes; redirects never receive credentials', async () => {
  for (const [code, expected, workspaceId] of [
    ["crm.call_tool('find_one_company', {'id':'A-old'})", /record access denied/, 'B'],
    ["crm.call_tool('load_skills', {})", /native tool denied/, 'A'],
    ["crm.call_tool('search_help_center', {})", /fixture JSON-RPC error/, 'A'],
    ["crm.call_tool('wrapped_failure')", /wrapped permission denied/, 'A'],
  ]) {
    const result = await run(code,{workspaceId});
    assert.equal(result.success,false);
    assert.match(result.stderr,expected);
    assert.doesNotMatch(result.stderr,/JSONDecodeError/);
  }
  const bulk = output(await run("print(json.dumps(crm.bulk_upsert('people', [{}])))",{workspaceId:'B'}));
  assert.equal(bulk.failed,1); assert.equal(bulk.upserted,0); assert.match(bulk.errors[0].error,/permission denied/);
  redirectNext = true;
  const redirected = await run("crm.call_tool('list_skills')");
  assert.equal(redirected.success,false); assert.match(redirected.stderr,/redirects are disabled/); assert.equal(redirectHits,0);
});

test('configured CRM endpoint validated before token signing or Python network call', async () => {
  assert.equal(getCodeInterpreterServerUrl('https://crm.invalid/base/'),'https://crm.invalid/base');
  const original = instanceUrl, issuedBefore = issued.size, callsBefore = calls.length;
  try {
    for (const invalid of ['https://app.twenty.com', 'https://twenty.com.', 'https://crm.invalid?x=1', 'https://foo@crm.invalid', 'http:///crm.invalid', 'ftp://crm.invalid', 'https://crm.invalid/#fragment']) {
      instanceUrl = invalid;
      assert.equal((await run('print("not executed")')).success,false,invalid);
    }
  } finally { instanceUrl = original; }
  assert.equal(issued.size,issuedBefore); assert.equal(calls.length,callsBefore);
});

function fakeSandbox(records, failed = []) {
  const connected = [], killed = [], created = [], timeout = [];
  const api = {
    list: () => {
      let done = false;
      return {get hasNext() {return !done;}, async nextItems(){ done=true; return records;}};
    },
    connect: async id => {
      connected.push(id);
      if (failed.includes(id)) throw Error('stale');
      return {sandboxId:id, setTimeout: async ms => timeout.push(ms), kill: async () => killed.push(id)};
    },
    create: async args => {created.push(args); return {sandboxId:'new'};},
    kill: async id => {killed.push(id);},
  };
  return {api, connected, killed, created, timeout};
}
const sessionId = 'A:one';
const sandboxRecord = (sandboxId, metadata, startedAt = new Date(0)) => ({sandboxId,metadata,startedAt});

test('E2B tag fixtures preserve existing session and reject conflicting or foreign metadata', async () => {
  const fixture = fakeSandbox([
    sandboxRecord('foreign',{[CURRENT]:'B:one'}),
    sandboxRecord('conflict',{[CURRENT]:sessionId,[LEGACY]:'B:one'}),
    sandboxRecord('stale',{[CURRENT]:sessionId,[LEGACY]:sessionId}),
    sandboxRecord('old',{[LEGACY]:sessionId}),
  ],['stale']);
  const options = {sandboxApi:fixture.api, apiKey:'fixture', sessionId, timeoutMs:50, idleTimeoutMs:100};
  const found = await getOrCreateSessionSandbox(options);
  assert.equal(found.isReused,true); assert.equal(found.sandbox.sandboxId,'old');
  assert.deepEqual(fixture.connected,['stale','old']); assert.deepEqual(fixture.timeout,[100]);
  assert.deepEqual(fixture.created,[]);
  fixture.killed.length=0;
  await releaseSessionSandboxes(fixture.api,'fixture',sessionId);
  assert.deepEqual(fixture.killed.sort(),['old','stale']);
  const fresh = fakeSandbox([sandboxRecord('foreign',{[CURRENT]:'B:one'})]);
  const newSession = await getOrCreateSessionSandbox({...options,sandboxApi:fresh.api});
  assert.equal(newSession.isReused,false); assert.deepEqual(fresh.created[0].metadata,{[CURRENT]:sessionId});
  const sweep = fakeSandbox([
    sandboxRecord('legacy',{[LEGACY]:sessionId}),
    sandboxRecord('current',{[CURRENT]:sessionId}),
    sandboxRecord('conflict',{[CURRENT]:sessionId,[LEGACY]:'B:one'}),
    sandboxRecord('empty',{[CURRENT]:''}),
    sandboxRecord('untagged',{}),
    sandboxRecord('recent',{[CURRENT]:sessionId},new Date()),
  ]);
  assert.equal(await sweepExpiredSessionSandboxes(sweep.api,'fixture',1000),2);
  assert.deepEqual(sweep.killed.sort(),['current','legacy']);
});

const hash = value => createHash('sha256').update(value).digest('hex');
function historicalDefaults() {
  const data = dataContent.replace(/\bcrm\b/g,'twenty');
  const intermediate = codeContent
    .replace(' If discovery is necessary at runtime, `crm.list_tools()` returns the permitted flat catalog (name and description); do not guess tool names.','')
    .replace('# Optional runtime-only discovery (no data writes).\n# tools = crm.list_tools()\n\n','');
  const original = intermediate
    .replace('## Calling CRM Tools','## Calling Twenty Tools')
    .replace(/\bcrm\b/g,'twenty')
    .replace('Use the provided tool catalog before running Python. Catalog tools are routed','Call `twenty.list_tools()` to discover exact names. Catalog tools are routed')
    .replace('# Find records — returns', '# List catalog tools (flat list, not grouped)\ntools = twenty.list_tools()\nprint(f"{len(tools)} catalog tools available")\nfor tool in tools[:5]:\n    print(f"- {tool[\'name\']}")\n\n# Find records — returns');
  assert.equal(hash(data),'f4bc9a9c73936edfb672b42773cd489ef9fd0b2cfb995e95257de9c76ff78e07');
  assert.equal(hash(intermediate),'81c03625c2b8965d89cfb07fa718edc324a284c4beb71640faa99fe0549661a6');
  assert.equal(hash(original),'faaf9b4e8abdc82e6ae8e44cbf42fac434418546b8c1610040b577cbe17bc674');
  return {data,intermediate,original};
}

test('fresh standard skills and exact old defaults on all read paths; edits/custom/IDs unchanged', async () => {
  const {data, intermediate, original} = historicalDefaults();
  const args = {workspaceId:'A',twentyStandardApplicationId:'app-A',now:'2026-01-01T00:00:00Z'};
  const freshData = builders['data-manipulation'](args);
  const freshCode = builders['code-interpreter'](args);
  assert.equal(freshData.content,dataContent); assert.equal(freshCode.content,codeContent);
  assert.equal(freshCode.applicationUniversalIdentifier,standardApplicationId);
  assert.equal(freshCode.isSystem,true); assert.equal(freshCode.isCustom,false);
  assert.equal(resolveStandardPythonSkill(freshCode),freshCode);
  const oldData = {...freshData,content:data};
  const oldCode = {...freshCode,content:original};
  assert.deepEqual(resolveStandardPythonSkill(oldData),freshData);
  assert.deepEqual(resolveStandardPythonSkill(oldCode),freshCode);
  assert.deepEqual(resolveStandardPythonSkill({...oldCode,content:intermediate}),freshCode);
  for (const changed of [
    {...oldCode,isCustom:true}, {...oldCode,isSystem:false},
    {...oldCode,applicationUniversalIdentifier:'custom-app'}, {...oldCode,universalIdentifier:'custom-skill'},
    {...oldCode,content:original+'\n'}, {...oldCode,name:'renamed'},
  ]) assert.equal(resolveStandardPythonSkill(changed),changed);
  const inactive = {...freshCode,id:'inactive',universalIdentifier:'other',isActive:false};
  const entries = [oldData,oldCode,inactive];
  const flatSkillMaps = {
    byUniversalIdentifier:Object.fromEntries(entries.map(s=>[s.universalIdentifier,s])),
    universalIdentifierById:Object.fromEntries(entries.map(s=>[s.id,s.universalIdentifier])),
  };
  const skillService = new SkillService({},{
    getOrRecomputeManyOrAllFlatEntityMaps: async ({workspaceId}) => {
      assert.equal(workspaceId,'A'); return {flatSkillMaps};
    },
  },{});
  assert.equal(fromFlatSkillToSkillDto(oldCode).content,codeContent);
  assert.equal((await skillService.findById(oldCode.id,'A')).content,codeContent);
  assert.equal((await skillService.findAll('A')).find(s=>s.id===oldData.id).content,dataContent);
  for (const skills of [
    await skillService.findAllFlatSkills('A'),
    await skillService.findFlatSkillsByNames(['data-manipulation','code-interpreter'],'A'),
    await skillService.findFlatSkillsByIds(entries.map(s=>s.id),'A'),
  ]) {
    assert.equal(skills.length,2);
    assert.equal(skills.find(s=>s.id===oldCode.id).content,codeContent);
    assert.equal(skills.find(s=>s.id===oldData.id).content,dataContent);
  }
  assert.equal(oldCode.content,original); assert.equal(oldData.content,data);
});
