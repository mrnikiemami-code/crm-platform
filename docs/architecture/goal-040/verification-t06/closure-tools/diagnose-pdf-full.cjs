// Read-only targeted diagnostics. No PDF byte/text content leaves memory.
// Use PDFKit classic xref offsets to hash each object and compare structure.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {inflateSync}=require('node:zlib');
const {chromium}=require('playwright');
const {runSql,SCHEMA}=require('../final-closure-evidence-gap/gap-lib.cjs');
const ROOT=path.join(__dirname,'..');
const phase='compression-full';
const OUT=path.join(ROOT,'final-closure-pdf-diagnostics-'+phase);
const prior=JSON.parse(fs.readFileSync(path.join(ROOT,'final-closure-execution-20261213','STOP-PDF-NONDETERMINISM.json'),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const targetIds=runSql('SELECT r.id FROM "'+SCHEMA+'"."_quotationRevision" r JOIN "'+SCHEMA+'"."_quotation" h ON h.id=r."quotationId" WHERE r."deletedAt" IS NULL AND h."deletedAt" IS NULL AND h."quotationNumber" IS NOT NULL ORDER BY r.id').split(/\r?\n/).filter(Boolean); assert.ok(targetIds.length>=36,'Historical set unexpectedly reduced');
const uuid=/^[0-9a-f-]{36}$/;
function inspect(bytes){
 const text=bytes.toString('latin1');
 const offset=Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1]);
 assert.ok(Number.isSafeInteger(offset)&&text.startsWith('xref',offset),'Expected classic xref');
 const xref=text.slice(offset).split(/\r?\n/);let i=1;const offsets=[];
 while(i<xref.length&&!xref[i].startsWith('trailer')){
  const h=/^(\d+)\s+(\d+)$/.exec(xref[i++].trim());assert.ok(h,'Bad xref header');
  for(let n=0;n<Number(h[2]);n++){const m=/^(\d{10})\s+\d{5}\s+([nf])/.exec(xref[i++]);assert.ok(m);if(m[2]==='n')offsets.push({id:Number(h[1])+n,offset:Number(m[1])});}
 }
 offsets.sort((a,b)=>a.offset-b.offset);
 return {sha256:sha(bytes),length:bytes.length,trailerHash:sha(text.slice(offset)),objects:offsets.map((obj,j)=>{
  const raw=bytes.subarray(obj.offset,offsets[j+1]?.offset??offset);
  const t=raw.toString('latin1');
  const stream=/\bstream\r?\n/.exec(t);
  const header=stream?t.slice(0,stream.index):t;
  let decodedHash=null;
  if(stream&&/\/FlateDecode\b/.test(header)){
   const end=t.lastIndexOf('endstream');
   try{decodedHash=sha(inflateSync(raw.subarray(stream.index+stream[0].length,end)));}catch{}
  }
  const tags=['FontDescriptor','FontFile2','FontFile3','ToUnicode','BaseFont','CreationDate','ModDate','Contents','Metadata'].filter(k=>header.includes('/'+k));
  return {id:obj.id,length:raw.length,sha256:sha(raw),decodedHash,tags};
 })};
}
async function main(){
 assert.ok(!fs.existsSync(OUT),'New diagnostic directory required');fs.mkdirSync(OUT);
 assert.ok(targetIds.every(x=>uuid.test(x)));
 const seals=JSON.parse(runSql("SELECT coalesce(jsonb_agg(jsonb_build_object('revisionId',id,'quotationId',\"quotationId\",'snapshotHash',\"snapshotHash\",'issuedAt',\"issuedAt\",'status',status)),'[]')::text FROM \""+SCHEMA+"\".\"_quotationRevision\" WHERE id IN ("+targetIds.map(x=>"'"+x+"'").join(',')+");"));
 assert.equal(seals.length,targetIds.length);
 const state=process.env.CRM129_AUTH_STATE||path.join(os.tmpdir(),'crm129-pilot-a-auth.json');
 const browser=await chromium.launch({headless:true,channel:'msedge',args:['--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1']});
 const rows=[];
 try{
  const ctx=await browser.newContext({storageState:state,locale:'fa-IR'});const page=await ctx.newPage();
  const home=await page.goto('http://glorious-aqua-whale.localhost:3001/',{waitUntil:'domcontentloaded',timeout:90000});assert.ok(home?.ok());
  const render=async seal=>{
   const r=await page.evaluate(async quotationId=>{
    const res=await fetch('/rest/quotation/actions',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'generate-pdf',quotationId})});
    const b=await res.json();return {status:res.status,success:b.success,code:b.code??null,pdfBase64:b.pdfBase64??null};
   },seal.quotationId);
   if(!r.success||!r.pdfBase64)return {success:false,status:r.status,code:r.code};
   const bytes=Buffer.from(r.pdfBase64,'base64');
   try{return {success:true,...inspect(bytes)}}catch(e){return {success:true,sha256:sha(bytes),length:bytes.length,parserError:e.message}}
  };
  const first=new Map();for(const seal of seals)first.set(seal.revisionId,await render(seal));
  await page.waitForTimeout(1200);
  for(const seal of [...seals].reverse()){
   const a=first.get(seal.revisionId),b=await render(seal);
   const changed=a.objects&&b.objects?a.objects.filter(x=>b.objects.find(y=>y.id===x.id)?.sha256!==x.sha256).map(x=>({before:x,after:b.objects.find(y=>y.id===x.id)??null})):null;
   rows.push({seal,before:a,after:b,changed,exact:a.success&&b.success&&a.sha256===b.sha256});
   fs.writeFileSync(path.join(OUT,'diagnostics.json'),JSON.stringify(rows,null,2)+'\n');
  }
 }finally{await browser.close();}
 console.log(JSON.stringify({targets:rows.length,exact:rows.filter(r=>r.exact).length,unavailable:rows.filter(r=>!r.before.success||!r.after.success).length}));
 if(rows.some(r=>!r.exact))process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
