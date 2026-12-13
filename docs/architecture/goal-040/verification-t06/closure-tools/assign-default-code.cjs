// Owner-approved one-time configuration change, NOT a test fixture.
// Run only in existing DEV. No SQL writes. Evidence saved to a new directory.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {SCHEMA,runSql,EXPECTED_IMAGE}=require('../final-closure-evidence-gap/gap-lib.cjs');
const ID='b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const CODE='IRR-DEFAULT';
const OUT=path.join(__dirname,'..','owner-approved-default-code');
const hash=s=>createHash('sha256').update(s).digest('hex');
const write=(name,obj)=>fs.writeFileSync(path.join(OUT,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
function snapshot(){
 const query='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n'+
 'SELECT jsonb_build_object(\'target\',(SELECT to_jsonb(p) FROM "'+SCHEMA+'"."_priceList" p WHERE id=\''+ID+'\'),\'reserved\',(SELECT count(*) FROM "'+SCHEMA+'"."_priceList" WHERE upper(trim(code))=\''+CODE+'\' AND id<>\''+ID+'\'),\'defaults\',(SELECT count(*) FROM "'+SCHEMA+'"."_priceList" WHERE "isDefault" AND "isActive" AND "currencyCode"=\'IRR\' AND "deletedAt" IS NULL),\'currency\',(SELECT count(*) FROM "'+SCHEMA+'"."_quotationCurrency" WHERE code=\'IRR\' AND "isActive" AND "deletedAt" IS NULL),\'prices\',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),\'[]\'::jsonb) FROM "'+SCHEMA+'"."_price" p WHERE "priceListId"=\''+ID+'\'))::text;\nCOMMIT;';
 const raw=JSON.parse(runSql(query).split(/\r?\n/).find(s=>s.startsWith('{')));
 const t=raw.target;
 assert.ok(t&&t.id===ID&&t.isActive===true&&t.isDefault===true&&t.currencyCode==='IRR'&&!t.deletedAt,'Target identity/state mismatch');
 assert.equal(raw.defaults,1);
 assert.equal(raw.currency,1);
 assert.equal(raw.reserved,0,'Code already reserved, including deleted lists');
 const day=new Date().toISOString().slice(0,10);
 assert.ok(!t.validFrom||t.validFrom.slice(0,10)<=day);
 assert.ok(!t.validTo||t.validTo.slice(0,10)>=day);
 const invariant={...t};for(const k of ['code','updatedAt','updatedBy','updatedBySource','updatedByWorkspaceMemberId','updatedByName','updatedByContext'])delete invariant[k];
 return {id:t.id,name:t.name,code:t.code,updatedAt:t.updatedAt,priceCount:raw.prices.length,priceHash:hash(JSON.stringify(raw.prices)),listInvariantHash:hash(JSON.stringify(invariant))};
}
async function main(){
 assert.equal(execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim(),'feat/crm129-g040-fast-dev');
 assert.equal(execFileSync('docker',['inspect','twenty-server-1','--format','{{.Config.Image}}'],{encoding:'utf8'}).trim(),EXPECTED_IMAGE);
 assert.ok(!fs.existsSync(OUT),'Evidence already exists; do not overwrite or repeat');
 const state=process.env.CRM129_AUTH_STATE||path.join(os.tmpdir(),'crm129-pilot-a-auth.json');
 assert.ok(fs.existsSync(state),'Existing owner session required');
 const before=snapshot();
 assert.ok(before.code===null||before.code===''||before.code===CODE,'Nonblank different code is immutable');
 fs.mkdirSync(OUT);
 write('before.json',before);
 if(before.code===CODE){write('result.json',{status:'ALREADY_ASSIGNED',before});return;}
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,channel:'msedge',args:['--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1']});
 try{
  const ctx=await browser.newContext({storageState:state,locale:'fa-IR'});
  const page=await ctx.newPage();
  const response=await page.goto('http://glorious-aqua-whale.localhost:3001/',{waitUntil:'domcontentloaded',timeout:90000});
  assert.ok(response?.ok(),'Existing DEV preview unavailable');
  const result=await page.evaluate(async({id,code})=>{
   const r=await fetch('/graphql',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'mutation { updatePriceList(id: "'+id+'", data:{ code: "'+code+'" }) { id code name isActive isDefault currencyCode } }'})});
   const body=await r.json();return {httpStatus:r.status,data:body.data?.updatePriceList??null,errors:body.errors?.map(e=>e.message)??[]};
  },{id:ID,code:CODE});
  write('mutation.json',result);
  assert.equal(result.httpStatus,200);
  assert.deepEqual(result.errors,[]);
  assert.equal(result.data?.id,ID);
  assert.equal(result.data?.code,CODE);
  const after=snapshot();
  write('after.json',after);
  assert.equal(after.code,CODE);
  assert.equal(after.priceCount,before.priceCount);
  assert.equal(after.priceHash,before.priceHash,'Membership or price changed');
  assert.equal(after.listInvariantHash,before.listInvariantHash,'Unexpected list field changed');
  write('result.json',{status:'OWNER_APPROVED_CODE_ASSIGNED',id:ID,code:CODE,pricesUnchanged:true,nonAuditListFieldsUnchanged:true});
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
