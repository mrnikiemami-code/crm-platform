// Actual source, isolated framework boundaries. Never connect to a real recipient.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { test, after } from 'node:test';
import { build } from 'esbuild';

const repo = resolve(process.argv[2] ?? '.');
const src = p => join(repo,'packages',p,'src');
const front = src('twenty-front'), shared = src('twenty-shared'), server = src('twenty-server'), ui = src('twenty-ui');
const upgrade = 'engine/core-modules/upgrade/constants/';
const files = [
  [server,'engine/metadata-modules/webhook/jobs/call-webhook.job.ts'],
  [server,'engine/core-modules/file/utils/is-bundled-gallery-image.util.ts'],
  [front,'modules/applications/utils/isCrmStandardApplication.ts'],
  [front,'modules/applications/utils/isTwentyStandardApplication.ts'],
  [front,'modules/client-config/states/allowExternalCompanyIcons.ts'],
  [front,'modules/client-config/states/allowRequestsToTwentyIcons.ts'],
  [front,'modules/settings/constants/IsUpstreamPromoEnabled.ts'],
  [front,'modules/settings/constants/IsTwentyPromoEnabled.ts'],
  [front,'modules/object-metadata/utils/getImageIdentifierFieldValue.ts'],
  [front,'utils/image/getAbsoluteImageUrl.ts'],
  [shared,'constants/DisabledCompaniesBaseUrl.ts'],[shared,'constants/TwentyCompaniesBaseUrl.ts'],
  [shared,'constants/DisabledExternalIconsBaseUrl.ts'],[shared,'constants/TwentyIconsBaseUrl.ts'],
  [shared,'utils/validation/isValidCrmSubdomain.ts'],[shared,'utils/validation/isValidTwentySubdomain.ts'],
  [shared,'application/constants/TwentyStandardApplicationUniversalIdentifier.ts'],
  [ui,'primitives/navigation/Link/constants/CrmPricingLink.ts'],[ui,'primitives/navigation/Link/constants/TwentyPricingLink.ts'],
  [server,upgrade+'crm-cross-upgrade-supported-version.constant.ts'],
  [server,upgrade+'twenty-cross-upgrade-supported-version.constant.ts'],
  [server,upgrade+'twenty-current-version.constant.ts'],[server,upgrade+'twenty-previous-versions.constant.ts'],
];
const stubs = {
  '@nestjs/common':'export class Logger {error(){}}',
  '@sniptt/guards':'export const isNonEmptyString = v => typeof v === "string" && v.length > 0;',
  'twenty-shared/utils':`export {ensureAbsoluteUrl} from "${join(shared,'utils/url/ensureAbsoluteUrl.ts')}"; export const isDefined = v => v != null; export {getImageAbsoluteURI} from "${join(shared,'utils/image/getImageAbsoluteURI.ts')}";`,
  '~/config':'export const REACT_APP_SERVER_BASE_URL = "https://api.example.test";',
  'twenty-shared/application':`export * from "${join(shared,'application/constants/TwentyStandardApplicationUniversalIdentifier.ts')}";`,
  'twenty-shared/types':'export const FieldMetadataType = {FILES:"FILES", LINKS:"LINKS"};',
  '@/ui/utilities/state/jotai/utils/createAtomState':'export const createAtomState = config => Object.freeze(config);',
  'src/engine/core-modules/event-logs/emit/build-event-envelope':'export const buildWorkspaceEventEnvelope = (ctx,event,properties,at) => ({ctx,event,properties,at}); export const computeEventContextFields = ctx=>ctx;',
  'src/engine/core-modules/event-logs/emit/event-log-emitter.service':'export class EventLogEmitterService {}',
  'src/engine/core-modules/event-logs/emit/events/workspace-event/webhook/webhook-response':'export const WEBHOOK_RESPONSE_EVENT = "webhook.response";',
  'src/engine/core-modules/message-queue/decorators/process.decorator':'export const Process = () => () => {};',
  'src/engine/core-modules/message-queue/decorators/processor.decorator':'export const Processor = () => () => {};',
  'src/engine/core-modules/message-queue/message-queue.constants':'export const MessageQueue = {webhookQueue:"webhook"};',
  'src/engine/core-modules/metrics/metrics.service':'export class MetricsService {}',
  'src/engine/core-modules/metrics/types/metrics-keys.type':'export const MetricsKeys = {JobWebhookCallCompleted:"completed"};',
  'src/engine/core-modules/secure-http-client/secure-http-client.service':'export class SecureHttpClientService {}',
};
const tmp = mkdtempSync(join(tmpdir(),'crm-r14-'));
after(()=>rmSync(tmp,{recursive:true,force:true}));
const built = await build({
  stdin:{contents:files.map(([base,p])=>`export * from "${join(base,p)}";`).join('\n'),resolveDir:repo},
  bundle:true,write:false,platform:'node',format:'cjs',tsconfigRaw:{compilerOptions:{experimentalDecorators:true}},
  plugins:[{name:'r14-fixture-boundaries',setup(b){
    b.onResolve({filter:/.*/},({path})=>{
      if (Object.hasOwn(stubs,path)) return {path,namespace:'fixture'};
      if (path.startsWith('src/'+upgrade)) return {path:join(server,path.slice(4)+'.ts')};
      if (path === '@/ui/navigation/navigation-drawer/constants/DefaultWorkspaceLogo') return {path:join(front,'modules/ui/navigation/navigation-drawer/constants/DefaultWorkspaceLogo.ts')};
      if (path.startsWith('@/constants/')) return {path:join(shared,path.slice(2)+'.ts')};
    });
    b.onLoad({filter:/.*/,namespace:'fixture'},({path})=>({contents:stubs[path],loader:'js',resolveDir:repo}));
  }}],
});
const out=join(tmp,'source.cjs');
writeFileSync(out,built.outputFiles[0].contents);
const actual=createRequire(import.meta.url)(out);

test('neutral aliases preserve exact shared and UI exports; disabled endpoints stay inert',()=>{
  assert.equal(actual.DISABLED_COMPANIES_BASE_URL,'data:application/json,[]#');
  assert.equal(actual.TWENTY_COMPANIES_BASE_URL,actual.DISABLED_COMPANIES_BASE_URL);
  assert.equal(actual.DISABLED_EXTERNAL_ICONS_BASE_URL,'data:,#');
  assert.equal(actual.TWENTY_ICONS_BASE_URL,actual.DISABLED_EXTERNAL_ICONS_BASE_URL);
  assert.equal(actual.CRM_PRICING_LINK,'/settings/billing');
  assert.equal(actual.TWENTY_PRICING_LINK,actual.CRM_PRICING_LINK);
  assert.equal(actual.IS_UPSTREAM_PROMO_ENABLED,false);
  assert.equal(actual.IS_TWENTY_PROMO_ENABLED,false);
  assert.equal(actual.isValidTwentySubdomain,actual.isValidCrmSubdomain);
  for(const [input,valid] of [['a',true],['test-123',true],['a'.repeat(30),true],['a'.repeat(31),false],['api-test',false],['-abc',false],['ABC',false],['a.b',false],['',false]]) assert.equal(actual.isValidCrmSubdomain(input),valid,input);
});
test('stable standard application identifier, upgrade version tuple and atom identity',()=>{
  assert.equal(actual.TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,'20202020-64aa-4b6f-b003-9c74b97cee20');
  assert.equal(actual.isTwentyStandardApplication,actual.isCrmStandardApplication);
  assert.equal(actual.isCrmStandardApplication({universalIdentifier:actual.TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER}),true);
  for(const a of [null,{}, {universalIdentifier:'independent-app'}]) assert.equal(actual.isCrmStandardApplication(a),false);
  assert.equal(actual.TWENTY_CROSS_UPGRADE_SUPPORTED_VERSIONS,actual.CRM_CROSS_UPGRADE_SUPPORTED_VERSIONS);
  assert.deepEqual(actual.CRM_CROSS_UPGRADE_SUPPORTED_VERSIONS,[...actual.TWENTY_PREVIOUS_VERSIONS,actual.TWENTY_CURRENT_VERSION]);
  assert.equal(actual.allowRequestsToTwentyIconsState,actual.allowExternalCompanyIconsState);
  assert.equal(actual.allowExternalCompanyIconsState.defaultValue,false);
  const image = actual.getImageIdentifierFieldValue;
  assert.equal(image({link:'example.test'},{name:'link',type:'LINKS'},true),null);
  for(const flag of [undefined,true,false]) assert.equal(image({picture:[{url:'/files/customer-picture'}]},{name:'picture',type:'FILES'},flag),'/files/customer-picture');
  const config=readFileSync(join(front,'modules/client-config/hooks/useClientConfig.ts'),'utf8');
  assert.match(config,/setAllowExternalCompanyIcons\(false\)/);
  const service=readFileSync(join(server,'engine/core-modules/client-config/services/client-config.service.ts'),'utf8');
  assert.match(service,/allowRequestsToTwentyIcons: false/);
});

test('actual webhook job: legacy recipient verifies HMAC, nonce, exact body, and unsigned delivery',async()=>{
  const secret='synthetic-webhook-key-r14', arrivals=[], contexts=[], events=[], metrics=[];
  const receiver=createServer(async(req,res)=>{
    let body='';for await(const chunk of req) body+=chunk;
    arrivals.push({headers:req.headers,body,method:req.method,url:req.url});
    res.writeHead(req.url==='/failure'?503:204).end();
  });
  receiver.listen(0,'127.0.0.1');await once(receiver,'listening');
  const base='http://127.0.0.1:'+receiver.address().port;
  try{
    const secure={
      getHttpClient(options,scope){
        assert.equal(options,undefined);contexts.push(scope);
        return {post:async(url,payload,options)=>{
          assert.ok(url.startsWith(base+'/'));assert.equal(options.timeout,5000);
          const response=await fetch(url,{method:'POST',body:JSON.stringify(payload),headers:options.headers,redirect:'error',signal:AbortSignal.timeout(options.timeout)});
          if(!response.ok)throw Object.assign(new Error('synthetic receiver status'),{response:{status:response.status}});
          return {status:response.status};
        }};
      }
    };
    const job=new actual.CallWebhookJob({dispatch:async batch=>events.push(...batch)},{incrementCounterForEvent:async value=>metrics.push(value)},secure);
    const payload={targetUrl:base+'/signed',webhookId:'fixture-webhook',workspaceId:'fixture-workspace',userId:'fixture-user',eventName:'person.updated',data:{id:'fixture-record',name:'CRM داده'}};
    const start=Date.now();
    await job.handle([{...payload,secret},{...payload,secret},{...payload,targetUrl:base+'/unsigned'},{...payload,targetUrl:base+'/failure',secret}]);
    assert.equal(arrivals.length,4);
    const signed=arrivals.filter(a=>a.url==='/signed');
    assert.equal(signed.length,2);
    for(const arrival of signed){
      const h=arrival.headers;
      assert.equal(arrival.method,'POST');assert.equal(h['content-type'],'application/json');
      assert.equal(arrival.body,JSON.stringify(payload));
      assert.ok(!arrival.body.includes(secret));
      const timestamp=h['x-twenty-webhook-timestamp'];
      assert.ok(Number(timestamp)>=start && Number(timestamp)<=Date.now());
      assert.match(h['x-twenty-webhook-nonce'],/^[0-9a-f]{32}$/);
      assert.equal(h['x-twenty-webhook-signature'],createHmac('sha256',secret).update(timestamp+':'+arrival.body).digest('hex'));
      assert.ok(!Object.keys(h).some(k=>k.startsWith('x-crm-webhook-')));
    }
    assert.notEqual(signed[0].headers['x-twenty-webhook-nonce'],signed[1].headers['x-twenty-webhook-nonce']);
    const unsigned=arrivals.find(a=>a.url==='/unsigned');
    assert.ok(!Object.keys(unsigned.headers).some(k=>k.startsWith('x-twenty-webhook-')||k.startsWith('x-crm-webhook-')));
    assert.deepEqual(JSON.parse(unsigned.body),{...payload,targetUrl:base+'/unsigned'});
    assert.equal(contexts.length,4);
    assert.ok(contexts.every(c=>c.workspaceId===payload.workspaceId&&c.userId===payload.userId&&c.source==='webhook'));
    assert.equal(events.length,4);assert.equal(events.filter(e=>e.properties.success).length,3);
    assert.equal(events.find(e=>!e.properties.success).properties.status,503);
    assert.equal(metrics.length,3);
    // Secure transport rejects a destination before posting. Preserve existing response behavior.
    const blockedJob=new actual.CallWebhookJob({dispatch:async batch=>events.push(...batch)},{incrementCounterForEvent:async()=>assert.fail('blocked metric')},{getHttpClient:()=>({post:async()=>{throw Error('internal IP address is not allowed')}})});
    await blockedJob.handle([{...payload,secret}]);
    assert.equal(events.at(-1).properties.error,'Webhook URL resolves to a private/internal IP address');
    assert.equal(arrivals.length,4);
  }finally {receiver.close();await once(receiver,'close');}
});

test('bundled gallery path normalization preserves windows and POSIX behavior without blocking custom images',()=>{
  const id='a8c47f21-3b9e-4d2a-8f61-9c0e7d4a2b51';
  for(const path of ['public/gallery/slack-cover.png','public\\gallery\\slack-cover.png','/gallery/slack-cover.png']) {
    assert.equal(actual.isBundledGalleryImage(id,path),true,path);
    assert.equal(actual.isBundledGalleryImage('independent-app',path),false,path);
  }
  assert.equal(actual.isBundledGalleryImage(id,'public/gallery/customer.png'),false);
});


test('workspace default is a frontend asset and stored signed/blocked image semantics stay intact',()=>{
  globalThis.window = {location:{origin:'https://front.example.test'}};
  try {
    for(const input of [undefined,null,'']) {
      const url=actual.getWorkspaceLogoUrl(input);
      assert.equal(url,'https://front.example.test/crm.svg');
      assert.equal(actual.getAbsoluteImageUrl(url),url);
    }
    const signed='workspace/logo.png?token=fixture';
    assert.equal(actual.getWorkspaceLogoUrl(signed),'https://api.example.test/files/'+signed);
    for(const input of ['https://cdn.example.test/logo.png?token=fixture','/workspace/logo.png?token=fixture','/crm.svg','data:image/png;base64,AAAA','https://app.twenty.com/logo.png']){
      assert.equal(actual.getWorkspaceLogoUrl(input),actual.getAbsoluteImageUrl(input));
    }
    assert.match(actual.getWorkspaceLogoUrl('https://app.twenty.com/logo.png'),/^data:image/);
  } finally { delete globalThis.window; }
});
