// Node 24; execute from isolated deps as documented in HANDOFF-R03.
// Real Axios, HTTP/Workflow tools, Digest auth adapter and proxy/receivers.
// All requested origins are loopback or intercepted before a real connection.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import { isIP } from 'node:net';
import { createServer, request } from 'node:http';
import { resolve, join } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';

// No external DNS: a hypothetical regression can only reach loopback.
const lookup = dns.lookup.bind(dns);
const promiseLookup = dns.promises.lookup.bind(dns.promises);
dns.lookup = (host, ...args) => lookup(isIP(host) ? host : '127.0.0.1', ...args);
dns.promises.lookup = (host, ...args) => promiseLookup(isIP(host) ? host : '127.0.0.1', ...args);
syncBuiltinESMExports();

const root = resolve(process.argv[2] || '.');
const serverRoot = join(root, 'packages/twenty-server');
const shared = join(root, 'packages/twenty-shared/src');
const modules = await build({
  stdin: {
    resolveDir: join(serverRoot, 'src'),
    contents: `export * from './engine/core-modules/secure-http-client/secure-http-client.service';
      export * from './engine/core-modules/tool/tools/http-tool/http-tool';
      export * from './modules/workflow/workflow-executor/workflow-actions/http-request/http-request.workflow-action';
      export * from './modules/calendar/calendar-event-import-manager/drivers/caldav/lib/auth/create-basic-digest-auth-fetch';
      export * from './modules/calendar/calendar-event-import-manager/drivers/caldav/services/caldav-client.service';`,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{ name: 'isolated-adapters', setup(b) {
    b.onResolve({filter:/^(axios|axios-retry|zod|@lifeomic\/axios-fetch|@sniptt\/guards|digest-fetch|tsdav)$/}, ({path}) => ({path:import.meta.resolve(path),external:true}));
    b.onResolve({filter:/^src\/(engine\/core-modules\/(secure-http-client\/|tool\/tools\/http-tool\/)|modules\/(calendar\/calendar-event-import-manager\/drivers\/caldav\/lib\/auth\/|workflow\/workflow-executor\/(workflow-actions\/(http-request\/|tool-backed\/)|utils\/find-step-or-throw\.util))|utils\/truncate-string-to-utf8-byte-budget\.util)/}, ({path})=>({path:join(serverRoot,path+'.ts')}));
    b.onResolve({filter:/^(src\/|@nestjs\/|twenty-shared\/)/},({path})=>({path,namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},({path})=>({resolveDir:shared,contents:path==='twenty-shared/workflow' ? `export * from './workflow/utils/parseDataFromContentType'; export * from './workflow/types/WorkflowActionType';` : `
      export * from './utils/isBlockedOutboundHost';
      export const isDefined=x=>x!=null, Injectable=()=>()=>{};
      export class Logger {warn(){} log(){} debug(){} error(){}}
      export class WorkflowStepExecutorException extends Error{};
      export const WorkflowStepExecutorExceptionCode={INVALID_STEP_TYPE:'INVALID_STEP_TYPE',STEP_NOT_FOUND:'STEP_NOT_FOUND'};
      export const resolveInput=x=>x;
      export class WorkflowRunStepLogWorkspaceService{};
      export class TwentyConfigService{};
    `}));
  }}],
});
const { SecureHttpClientService, HttpTool, HttpRequestWorkflowAction, createBasicDigestAuthFetch, CalDavClientService } = await import('data:text/javascript;base64,'+Buffer.from(modules.outputFiles[0].text).toString('base64'));

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {server.closeAllConnections();server.close();});
  return `http://127.0.0.1:${server.address().port}`;
}

for (const safeMode of [true,false]) for(const useProxy of [false,true]) {
  test(`service adapters: safe mode ${safeMode}, proxy ${useProxy}`, async (t) => {
    const hits = [], proxyHits = [], unexpected = [], logs = [];
    let origin;
    const retryCounts = new Map();
    origin = await listen(t, async (req,res)=>{
      let body='';for await(const chunk of req) body+=chunk;
      const authorization=req.headers.authorization;
      hits.push({path:req.url,method:req.method,body,auth:authorization?.split(' ')[0]});
      if(req.url==='/retry' || req.url==='/retry-vendor') {
        const attempt=(retryCounts.get(req.url) ?? 0)+1;retryCounts.set(req.url,attempt);
        if(attempt===1) {res.writeHead(503);return res.end();}
      }
      if(req.url==='/vendor-redirect' || req.url==='/retry-vendor') {res.writeHead(307,{Location:'http://cdn.twenty.com:'+new URL(origin).port+'/forbidden'});return res.end();}
      if(req.url==='/allowed-redirect') {res.writeHead(307,{Location:origin+'/accepted'});return res.end();}
      if(req.url==='/digest' && !authorization?.startsWith('Digest ')) {
        res.writeHead(401,{'WWW-Authenticate':'Digest realm="fixture", nonce="fixture-nonce", qop="auth", algorithm=MD5'});return res.end();
      }
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({accepted:true}));
    });
    const proxy = await listen(t, (req,res)=>{
      let target;try {target=new URL(req.url);} catch {}
      if(!target || target.origin!==origin) {unexpected.push('unexpected target');res.writeHead(502);return res.end();}
      proxyHits.push(target.pathname);
      const forwarded=request(target,{method:req.method,headers:{...req.headers,host:target.host},agent:false},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
      forwarded.on('error',()=>{res.writeHead(502);res.end();});req.pipe(forwarded);
    });
    const prior = {...process.env};
    for (const key of Object.keys(process.env)) if (/proxy/i.test(key)) delete process.env[key];
    if(useProxy) {process.env.http_proxy=proxy;process.env.https_proxy=proxy;}
    t.after(()=>{process.env=prior;});
    const config={get:key=>({OUTBOUND_HTTP_SAFE_MODE_ENABLED:safeMode,OUTBOUND_HTTP_ALLOWED_INTERNAL_HOSTS:['127.0.0.1']})[key]};
    const secure=new SecureHttpClientService(config);
    const tool=new HttpTool(secure);
    const workflow=new HttpRequestWorkflowAction(tool,{setStepLog:async log=>logs.push(log)});
    const send=(url)=>tool.execute({url,method:'POST',headers:{'content-type':'application/json',authorization:'Bearer fixture-only'},body:{fixture:true}},{workspaceId:'fixture'});
    assert.equal((await send(origin+'/accepted')).success,true);
    assert.equal((await send(origin+'/allowed-redirect')).success,true);
    assert.equal((await send(origin+'/vendor-redirect')).success,false);
    const vendor='http://api.twenty.com:'+new URL(origin).port;
    assert.equal((await send(vendor+'/forbidden')).success,false);
    const retryClient=secure.getHttpClient({retries:1,timeout:3000});
    assert.equal((await retryClient.get(origin+'/retry')).status,200);
    await assert.rejects(retryClient.get(origin+'/retry-vendor'));
    assert.equal(retryCounts.get('/retry'),2);
    assert.equal(retryCounts.get('/retry-vendor'),2);
    const execute=(url)=>workflow.execute({currentStepId:'step',steps:[{id:'step',type:'HTTP_REQUEST',settings:{input:{url,method:'POST',headers:{'content-type':'application/json',authorization:'Bearer fixture-only'},body:{fixture:true}}}}],context:{},runInfo:{workspaceId:'fixture',workflowRunId:'run'}});
    assert.deepEqual((await execute(origin+'/accepted')).result,{accepted:true});
    assert.ok((await execute(origin+'/vendor-redirect')).error);
    assert.equal(logs.length,2);assert.doesNotMatch(JSON.stringify(logs),/fixture-only/);
    const davFetch=createBasicDigestAuthFetch('fixture','secret',secure.createSsrfSafeFetch());
    assert.equal((await davFetch(origin+'/digest')).status,200);
    assert.deepEqual(hits.filter(h=>h.path==='/digest').map(h=>h.auth),['Basic','Digest']);
    await assert.rejects(davFetch(origin+'/vendor-redirect'));
    await assert.rejects(new CalDavClientService(secure).getClient({serverUrl:vendor,username:'fixture',password:'secret'}),/Destination blocked/);
    assert.deepEqual(unexpected,[]);
    assert.equal(hits.filter(h=>h.path==='/forbidden').length,0);
    assert.ok(hits.some(h=>h.body==='{"fixture":true}' && h.auth==='Bearer'));
    if(useProxy) assert.equal(proxyHits.length,hits.length); else assert.deepEqual(proxyHits,[]);
  });
}
