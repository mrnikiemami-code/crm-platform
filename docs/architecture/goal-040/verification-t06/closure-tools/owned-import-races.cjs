// Actual signed mock import/native mutation on the SAME test-owned item.
// All input is discovered from current preview; no product hook or live Asan.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {SCHEMA,UNIT_ID,CURRENCY_LOCK_KEY,runSql,softDelete}=require('../final-closure-evidence-gap/gap-lib.cjs');
const {readMockItemRows,ownedLinkSelection,assertImportRace}=require('./mock-import-evidence.cjs');
const connectionId='71569ab6-dfeb-4b6b-b7ee-74b5a460870d';
const listId='b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const table=t=>'"'+SCHEMA+'"."'+t+'"';
const json=q=>JSON.parse(runSql(q));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=20000){
 const start=Date.now();
 for(;;){const result=await fn();if(result)return result;
 if(Date.now()-start>=timeout)throw Error('Timed out waiting for '+label);await delay(100);}
}
async function orderedRace(first,second){
 const holder=spawn('docker',['exec','-i','twenty-db-1','psql','-X','-q','-t','-A','-U','postgres','-d','default','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});
 let out='',err='',exited=false;
 holder.stdout.on('data',x=>out+=x.toString());holder.stderr.on('data',x=>err+=x.toString());holder.stdin.on('error',()=>{});
 const closed=new Promise(resolve=>{holder.on('close',code=>{exited=true;resolve(code)});holder.on('error',()=>{exited=true;resolve(-1)});});
 const ops=[];
 const start=op=>{const p=Promise.resolve().then(op).then(value=>({value}),e=>({error:String(e.message??e)}));ops.push(p);return p;};
 try{
  holder.stdin.write('BEGIN;\nSELECT pg_advisory_xact_lock(hashtext('+lit(CURRENCY_LOCK_KEY)+'));\nSELECT \'HELD:\'||pg_backend_pid();\n');
  const pid=await until(()=>{if(exited)throw Error(err||'holder exited');return Number(out.match(/HELD:(\d+)/)?.[1])||null;},'holder lock');
  const waiting=()=>json("SELECT coalesce(jsonb_agg(jsonb_build_object('pid',w.pid,'mode',w.mode,'waitstart',w.waitstart,'blockers',pg_blocking_pids(w.pid)) ORDER BY w.waitstart),'[]')::text FROM pg_locks w JOIN pg_locks h ON h.pid="+pid+" AND h.locktype='advisory' AND h.granted AND w.locktype=h.locktype AND w.database=h.database AND w.classid=h.classid AND w.objid=h.objid AND w.objsubid=h.objsubid WHERE NOT w.granted;");
  start(first);
  const one=await until(()=>{const w=waiting();if(w.length>1)throw Error('Unexpected concurrent waiter');return w.length===1?w:null;},'first signed operation queued');
  start(second);
  const two=await until(()=>{const w=waiting();if(w.length>2)throw Error('Unexpected concurrent waiter');return w.length===2?w:null;},'second signed operation queued');
  assert.equal(two[0].pid,one[0].pid);
  assert.ok(two[0].blockers.includes(pid),'First waiter not blocked by held lock');
  assert.ok(two[1].blockers.includes(pid)||two[1].blockers.includes(two[0].pid));
  holder.stdin.end('COMMIT;\n');
  assert.equal(await closed,0,err);
  const results=await Promise.all(ops);
  for(const r of results)assert.ok(!r.error,r.error);
  return {queue:two,first:results[0].value,second:results[1].value};
 }finally{
  if(!exited){try{holder.stdin.end('ROLLBACK;\n')}catch{}await closed;}
  await Promise.all(ops);
 }
}
function state(id){
 assert.match(id,uuid);
 return json("SELECT jsonb_build_object('item',(SELECT jsonb_build_object('id',id,'sku',sku,'unitRecordId',\"unitRecordId\",'isActive',\"isActive\",'deletedAt',\"deletedAt\") FROM "+table('_catalogItem')+" WHERE id="+lit(id)+"),'links',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'itemId',\"itemId\",'externalItemId',\"externalItemId\",'remoteVersion',\"remoteVersion\")),'[]') FROM "+table('_accountingItemLink')+" WHERE \"itemId\"="+lit(id)+" AND \"deletedAt\" IS NULL),'prices',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'priceListId',\"priceListId\",'unitPriceExact',\"unitPriceExact\"::text)),'[]') FROM "+table('_price')+" WHERE \"itemId\"="+lit(id)+" AND \"deletedAt\" IS NULL))::text;");
}
async function executeImportRaces({action,gql,createItem,track,stamp,record=()=>{}}){
 const defaultList=json("SELECT jsonb_build_object('id',id,'code',code,'isDefault',\"isDefault\",'isActive',\"isActive\")::text FROM "+table('_priceList')+" WHERE id="+lit(listId));
 assert.equal(defaultList.code,'IRR-DEFAULT');assert.equal(defaultList.isDefault,true);assert.equal(defaultList.isActive,true);
 const remote=await readMockItemRows({action,connectionId});
 const skus=new Set(json("SELECT coalesce(jsonb_agg(sku),'[]')::text FROM "+table('_catalogItem')+" WHERE sku IS NOT NULL;"));
 const links=new Set(json("SELECT coalesce(jsonb_agg(\"externalItemId\"),'[]')::text FROM "+table('_accountingItemLink')+" WHERE \"connectionId\"="+lit(connectionId)+" AND \"deletedAt\" IS NULL;"));
 const free=remote.filter(r=>r.decision==='CREATE'&&r.existingLinkId===null&&typeof r.code==='string'&&/^[0-9]+$/.test(r.code)&&Number(r.code)>0&&remote.filter(x=>x.code===r.code).length===1&&!skus.has(r.code)&&!links.has(r.externalItemId)&&typeof r.remoteVersion==='string'&&r.remoteVersion&&typeof r.priceMicros==='string'&&/^[0-9]+[.][0-9]{6}$/.test(r.priceMicros)&&!r.vendorUnitId&&!r.vendorUnitName&&Array.isArray(r.warnings)&&!r.warnings.includes('REMOTE_ITEM_INACTIVE'));
 assert.ok(free.length>=2,'Two unused active mock identities required');
 const owned=new Set(),evidence=[];
 try{
  for(const [index,applyPrices] of [true,false].entries()){
   const r=free[index];
   const created=await createItem(stamp+'-IMPORT-'+index,'PRODUCT','1000000.000000',r.code);
   assert.match(created.id||'',uuid);owned.add(created.id);
   const fixture=state(created.id).item;
   const initial=state(created.id);assert.equal(initial.links.length,0);assert.equal(initial.prices.length,0);
   const preview=await readMockItemRows({action,connectionId,refresh:true});
   const {selection,expectedPrice}=ownedLinkSelection({rows:preview,fixture,ownedItemIds:owned,applyPrices});
   const apply=()=>action({action:'accounting-import-apply-items',connectionId,selections:[{...selection,kind:'PRODUCT'}],applyPrices,allowRemoteVersionUpdate:false});
   const setActive=isActive=>gql('mutation { updateCatalogItem(id: "'+created.id+'", data:{ isActive: '+isActive+' }) { id isActive } }');
   for(const importFirst of [false,true]){
    const race=await orderedRace(importFirst?apply:()=>setActive(false),importFirst?()=>setActive(false):apply);
    const after=state(created.id);
    const importResult=importFirst?race.first:race.second,nativeResult=importFirst?race.second:race.first;
    const result={applyPrices,importFirst,selection,queue:race.queue,importResult,nativeResult,after,expectedPrice};
    evidence.push(result);await record('race-'+index+'-'+importFirst,result);
    for(const price of after.prices){track('_price',price.id);assert.equal(price.priceListId,listId);}
    assertImportRace({...result,fixtureId:created.id});
    if(!importFirst){
      assert.equal(importResult.code,'CATALOG_IDENTITY_CONFLICT','Expected refusal from locked inactive target, not unrelated failure');
      const reactivate=await setActive(true);assert.equal(reactivate?.data?.updateCatalogItem?.isActive,true);
      assert.equal(state(created.id).item.isActive,true);
    }
   }
  }
  return {pass:true,evidence};
 }finally{
  // Caller tracks items/prices in its normal preservation ledger; clean links
  // separately and record each generated ID. No original target is writable.
  for(const id of owned){
   const current=state(id);
   for(const p of current.prices)track('_price',p.id);
   const ids=current.links.map(x=>x.id);ids.forEach(x=>assert.match(x,uuid));
   const cleanup=softDelete('_accountingItemLink',ids);
   await record('links-cleanup-'+id,{itemId:id,ids,cleanup});
   assert.equal(cleanup.remaining,'0');
  }
 }
}
module.exports={executeImportRaces};
