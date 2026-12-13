// Readiness only. No business fixture writes, build, restart, SDK or config changes.
// Run from repository root, after fast-forward. Uses existing signed DEV session.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {readMockItemRows}=require('./mock-import-evidence.cjs');
const {SCHEMA,UNIT_ID,EXPECTED_IMAGE,runSql}=require('../final-closure-evidence-gap/gap-lib.cjs');
const rows=[];
const note=(id,ok,detail)=>{rows.push({id,ok,detail});console.log(JSON.stringify(rows.at(-1)));};
const check=async(id,fn)=>{try{note(id,true,await fn());}catch(e){note(id,false,String(e.message??e).slice(0,500));}};
const sql=(body)=>runSql('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n'+body+'\nCOMMIT;');
const jsonSql=body=>JSON.parse(sql(body).split(/\r?\n/).filter(s=>s.startsWith('[')||s.startsWith('{')).at(-1));
const cli=(pkg,bin,cwd,args)=>{
  const opts={paths:[path.resolve(cwd),process.cwd()]};
  const manifest=require.resolve(pkg+'/package.json',opts);
  const meta=JSON.parse(fs.readFileSync(manifest,'utf8'));
  const relative=typeof meta.bin==='string'?meta.bin:meta.bin[bin];
  assert.ok(relative,'Missing bin '+bin);
  const r=spawnSync(process.execPath,[path.resolve(path.dirname(manifest),relative),...args],{cwd,stdio:'inherit',timeout:300000});
  assert.equal(r.status,0,pkg+' failed: '+(r.error?.message??r.signal??r.status));
  return {package:pkg,exit:0};
};
async function main(){
  await check('branch-and-source',()=>{
    const branch=execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim();
    assert.equal(branch,'feat/crm129-g040-fast-dev');
    execFileSync('git',['merge-base','--is-ancestor','f6e949aea8d3845f52e7cb18083763ea0c112ae6','HEAD']);
    assert.equal(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim(),'','Tracked tree is dirty');
    return {branch,head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()};
  });
  await check('isolated-import-contract',()=>{
    execFileSync(process.execPath,[path.join(__dirname,'mock-import-evidence-regression.cjs')],{stdio:'inherit'});
    return 'PASS';
  });
  await check('isolated-browser-locator',()=>{
    execFileSync(process.execPath,[path.join(__dirname,'draft-ui-regression.cjs')],{stdio:'inherit',timeout:90000});
    return 'PASS';
  });
  await check('actual-pdf-renderer',()=>cli('tsx','tsx','packages/twenty-server',['--tsconfig','tsconfig.json','test/spikes/quotation-pdf/verify-sealed-pdf-stability.ts']));
  // nx.json defines tsgo, not tsc, as the repository-wide authoritative typecheck.
  // Use the installed Nx target without rebuilding dependencies or accepting cached results.
  await check('server-source-typecheck',()=>cli('nx','nx','.', ['run','twenty-server:typecheck','--excludeTaskDependencies','--skip-nx-cache']));
  await check('front-source-typecheck',()=>cli('typescript','tsc','packages/twenty-front',['--noEmit','--incremental','false','-p','tsconfig.json']));
  await check('server-focused-tests',()=>cli('jest','jest','packages/twenty-server',['--config','jest.config.mjs','--runInBand','--runTestsByPath','src/modules/quotation/pdf/__tests__/stable-pdf-font-subset.util.spec.ts','src/modules/quotation/services/__tests__/quotation-pdf.service.spec.ts']));
  // Front unit tests use Jest; Vitest here runs only Storybook stories.
  await check('front-drag-regression',()=>cli('jest','jest','packages/twenty-front',['--config','jest.config.mjs','--runInBand','--runTestsByPath','src/modules/ui/utilities/drag-and-drop/components/__tests__/DragDropItemSortableCell.test.tsx']));
  await check('existing-infrastructure',()=>{
    const image=execFileSync('docker',['inspect','twenty-server-1','--format','{{.Config.Image}}'],{encoding:'utf8'}).trim();
    assert.equal(image,EXPECTED_IMAGE);
    for(const name of ['twenty-server-1','twenty-worker-1','twenty-db-1']){
      assert.equal(execFileSync('docker',['inspect',name,'--format','{{.State.Running}}'],{encoding:'utf8'}).trim(),'true',name+' stopped');
    }
    return {image,containers:3};
  });
  const connectionId='71569ab6-dfeb-4b6b-b7ee-74b5a460870d';
  await check('fixture-authority',()=>{
    const info=jsonSql('SELECT jsonb_build_object('+
      "'mock',(SELECT count(*) FROM \""+SCHEMA+"\".\"_accountingConnection\" WHERE id='"+connectionId+"' AND \"adapterId\"='mock' AND \"isActive\" AND \"deletedAt\" IS NULL),"+
      "'unit',(SELECT count(*) FROM \""+SCHEMA+"\".\"_quotationUnit\" WHERE id='"+UNIT_ID+"' AND \"isActive\" AND \"deletedAt\" IS NULL),"+
      "'defaultLists',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'code',code,'validFrom',\"validFrom\",'validTo',\"validTo\")),'[]') FROM \""+SCHEMA+"\".\"_priceList\" WHERE \"currencyCode\"='IRR' AND \"isActive\" AND \"isDefault\" AND \"deletedAt\" IS NULL))::text;");
    assert.equal(Number(info.mock),1,'Existing mock not active');
    assert.equal(Number(info.unit),1,'Existing fixture unit unavailable');
    assert.equal(info.defaultLists.length,1,'Exactly one active default IRR list required');
    const list=info.defaultLists[0],day=new Date().toISOString().slice(0,10);
    assert.ok(typeof list.code==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(list.code),'Legacy default list '+list.id+' requires owner-approved permanent code assignment before priced import; do not modify silently');
    assert.ok(!list.validFrom||list.validFrom.slice(0,10)<=day);
    assert.ok(!list.validTo||list.validTo.slice(0,10)>=day);
    return {mock:true,unit:true,defaultList:list.id};
  });
  await check('signed-preview-and-free-fixtures',async()=>{
    const state=process.env.CRM129_AUTH_STATE||path.join(os.tmpdir(),'crm129-pilot-a-auth.json');
    assert.ok(fs.existsSync(state),'Existing signed session file not present');
    const base=process.env.CRM129_DEV_URL||'http://glorious-aqua-whale.localhost:3001';
    const host=new URL(base).hostname;
    assert.equal(host,'glorious-aqua-whale.localhost');
    const {chromium}=require('playwright');
    const browser=await chromium.launch({headless:true,channel:'msedge',args:['--host-resolver-rules=MAP '+host+' 127.0.0.1']});
    try{
      const ctx=await browser.newContext({storageState:state,locale:'fa-IR'});
      const page=await ctx.newPage();
      const response=await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:90000});
      assert.ok(response?.ok(),'Preview unreachable');
      const action=body=>page.evaluate(async b=>{
        const r=await fetch('/rest/quotation/actions',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify(b)});
        return r.json();
      },body);
      const listProbe=await action({action:'catalog-picker-lists',currencyCode:'IRR'});
      assert.equal(listProbe?.success,true,'Signed quotation action not ready');
      const remote=await readMockItemRows({action,connectionId});
      const existing=new Set(jsonSql('SELECT coalesce(jsonb_agg(sku),\'[]\')::text FROM "'+SCHEMA+'"."_catalogItem" WHERE sku IS NOT NULL;'));
      const links=new Set(jsonSql('SELECT coalesce(jsonb_agg("externalItemId"),\'[]\')::text FROM "'+SCHEMA+'"."_accountingItemLink" WHERE "connectionId"=\''+connectionId+'\' AND "deletedAt" IS NULL;'));
      const eligible=remote.filter(r=>r.decision==='CREATE'&&typeof r.code==='string'&&/^[0-9]+$/.test(r.code)&&Number(r.code)>0&&remote.filter(x=>x.code===r.code).length===1&&!existing.has(r.code)&&!links.has(r.externalItemId)&&r.existingLinkId===null&&typeof r.remoteVersion==='string'&&r.remoteVersion&&typeof r.priceMicros==='string'&&/^[0-9]+[.][0-9]{6}$/.test(r.priceMicros)&&!r.vendorUnitId&&!r.vendorUnitName);
      const activeEligible=eligible.filter(r=>Array.isArray(r.warnings)&&!r.warnings.includes('REMOTE_ITEM_INACTIVE'));
      // Each priced/nonpriced fixture can execute the refusal-first order, then
      // be reactivated via the native API and execute the successful order.
      // No reuse after successful import, no original record is touched.
      assert.ok(activeEligible.length>=2,'Need two active unused priced mock SKUs including tombstone check; found '+activeEligible.length);
      return {remoteCount:remote.length,eligible:activeEligible.slice(0,2).map(r=>({code:r.code,externalItemId:r.externalItemId,remoteVersion:r.remoteVersion,expectedPrice:r.priceMicros}))};
    }finally{await browser.close();}
  });
  const ready=rows.every(r=>r.ok);
  console.log(JSON.stringify({status:ready?'PREFLIGHT_PASS_NOT_ACCEPTANCE':'NOT_READY',checks:rows},null,2));
  process.exitCode=ready?0:1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
