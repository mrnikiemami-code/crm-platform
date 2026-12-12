// T06 evidence-only read-only snapshot and exact fixture-ledger comparison.
// node preservation.cjs capture <workspace_schema> <new.json>
// node preservation.cjs compare <before.json> <after.json> <fixture-ledger.json> <new-report.json>
// Ledger: {"_price":[{"id":"uuid","disposition":"soft-deleted"}], ...}
// For _quotationRevision only, disposition "retained-sealed" requires separate seal evidence.
// No PDF rendering here: independently hash historical PDF bytes using the supported renderer.
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const tables = ['_price','_priceList','_catalogItem','_quotation','_quotationLine','_quotationRevision','_quotationCurrency'];
const hash = s => createHash('sha256').update(s,'utf8').digest('hex');
const check = (v,m) => { if (!v) throw new Error(m); };
const read = p => JSON.parse(fs.readFileSync(p,'utf8'));
const write = (p,v) => fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const [mode,a,b,c,d] = process.argv.slice(2);
if (mode === 'capture') {
  check(/^workspace_[a-z0-9]+$/.test(a || ''),'Explicit workspace schema required');
  check(b && !fs.existsSync(b),'New output required');
  const sql = [
    'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;',
    "SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle = 'ISO, YMD';",
    ...tables.map(t => "SELECT jsonb_build_array('" + t + "',t.id::text,to_jsonb(t))::text FROM \"" + a + "\".\"" + t + "\" t ORDER BY t.id;"),
    'COMMIT;'
  ].join('\n');
  const p = spawnSync('docker',['exec','-i','twenty-db-1','psql','-X','-q','-U','postgres','-d','default','-v','ON_ERROR_STOP=1','-t','-A'],{input:sql,encoding:'utf8',maxBuffer:128*1024*1024});
  check(p.status === 0 && !p.error,'Snapshot failed: '+(p.stderr || p.error || p.status));
  const rows = Object.fromEntries(tables.map(t=>[t,[]]));
  for (const line of p.stdout.split(/\r?\n/).filter(Boolean)) {
    const [table,id,value]=JSON.parse(line);
    check(Object.hasOwn(rows,table)&&typeof id==='string'&&value&&typeof value==='object','Unexpected snapshot row');
    const original={...value};
    if(table==='_quotationLine') delete original.priceSourceKind;
    rows[table].push({id,sha:hash(JSON.stringify(value)),legacySha:hash(JSON.stringify(original)),deleted:Object.hasOwn(value,'deletedAt')?value.deletedAt!==null:null});
  }
  write(b,{format:2,schema:a,capturedAt:new Date().toISOString(),tables:rows});
} else if (mode === 'compare') {
  check(a&&b&&c&&d,'Before, after, ledger and new output required');
  const before=read(a),after=read(b),ledger=read(c);
  check(before.format===2&&after.format===2&&before.schema===after.schema,'Incompatible snapshots');
  check(Object.keys(ledger).every(t=>tables.includes(t)),'Unknown ledger table');
  const report={schema:before.schema,tables:{},pass:true};
  for(const t of tables){
    const left=new Map(before.tables[t].map(r=>[r.id,r])),right=new Map(after.tables[t].map(r=>[r.id,r]));
    check(left.size===before.tables[t].length&&right.size===after.tables[t].length,'Duplicate snapshot ID');
    const entries=ledger[t]||[], allowed=new Map(entries.map(r=>[r.id,r.disposition]));
    check(allowed.size===entries.length,'Duplicate ledger ID: '+t);
    check(entries.every(r=>typeof r.id==='string'&&['soft-deleted','removed','retained-sealed'].includes(r.disposition)),'Invalid ledger entry: '+t);
    const missing=[...left.keys()].filter(id=>!right.has(id));
    const changed=[...left.keys()].filter(id=>right.has(id)&&left.get(id).sha!==right.get(id).sha);
    const extra=[...right.keys()].filter(id=>!left.has(id));
    const unregistered=extra.filter(id=>!allowed.has(id));
    const invalidLedger=entries.filter(r=>{
      if(left.has(r.id))return true;
      const row=right.get(r.id);
      if(r.disposition==='removed')return !!row;
      if(r.disposition==='soft-deleted')return !row||row.deleted!==true;
      return t!=='_quotationRevision'||!row||row.deleted!==false;
    }).map(r=>r.id);
    const retained=entries.filter(r=>r.disposition==='retained-sealed').map(r=>r.id);
    const pass=!missing.length&&!changed.length&&!unregistered.length&&!invalidLedger.length;
    report.tables[t]={pass,before:left.size,after:right.size,missing,changed,extra,unregistered,invalidLedger,retainedSealsRequiringSeparateProof:retained};
    report.pass&&=pass;
  }
  write(d,report);
  console.log(JSON.stringify(report,null,2));
  if(!report.pass)process.exitCode=1;
} else throw new Error('Expected capture or compare');
