// Read-only, complete legacy-row evidence; run before SDK apply and after fixture cleanup.
// Usage: node capture-preservation-digests.cjs capture <schema> <new-output.json>
//        node capture-preservation-digests.cjs compare <before.json> <after.json>
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const [mode, first, second] = process.argv.slice(2);
const sha = value => createHash('sha256').update(value, 'utf8').digest('hex');
const assert = (ok, message) => { if (!ok) throw new Error(message); };
if (mode === 'capture') {
  assert(/^workspace_[a-z0-9]+$/.test(first ?? ''), 'Explicit workspace schema required');
  assert(second && !fs.existsSync(second), 'New evidence output required; never overwrite');
  const schema = '"' + first + '"';
  const queries = {
    // Every stored row, including deleted rows; JSON retains NULLs and all old columns.
    price: 'to_jsonb(t)',
    priceList: "to_jsonb(t) - ARRAY['code','isActive','validFrom','validTo']::text[]",
    catalogBasePrices: 'jsonb_build_object(\'id\',t.id,\'basePriceExact\',t."basePriceExact",\'basePriceCurrencyCode\',t."basePriceCurrencyCode",\'deletedAt\',t."deletedAt")',
    quotationRevision: 'to_jsonb(t)',
  };
  const tables = { price: '_price', priceList: '_priceList', catalogBasePrices: '_catalogItem', quotationRevision: '_quotationRevision' };
  // A single repeatable-read, read-only transaction across all four tables.
  const sql = [
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;",
    "SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle = 'ISO, YMD';",
    ...Object.entries(queries).map(([key, expr]) => "SELECT jsonb_build_array('" + key + "', t.id::text, " + expr + ")::text FROM " + schema + '."' + tables[key] + '" t ORDER BY t.id;'),
    "COMMIT;"
  ].join('\n');
  const run = spawnSync('docker', ['exec','-i','twenty-db-1','psql','-X','-q','-U','postgres','-d','default','-v','ON_ERROR_STOP=1','-t','-A'], {input:sql,encoding:'utf8',maxBuffer:128*1024*1024});
  assert(run.status === 0 && !run.error, 'Read-only snapshot failed: ' + (run.stderr || run.error || run.status));
  const rows = Object.fromEntries(Object.keys(queries).map(key => [key, []]));
  for (const line of run.stdout.split(/\r?\n/).filter(Boolean)) {
    const [key, id, value] = JSON.parse(line);
    assert(Object.hasOwn(rows,key) && typeof id === 'string' && value && typeof value === 'object', 'Unexpected SQL snapshot row');
    // Only hashes leave process memory; do not emit financial or customer records.
    rows[key].push({id,sha:sha(JSON.stringify(value))});
  }
  const tablesOut = Object.fromEntries(Object.entries(rows).map(([key, entries]) => [key,{count:entries.length,sha:sha(JSON.stringify(entries)),rows:entries}]));
  fs.writeFileSync(second,JSON.stringify({format:1,schema:first,capturedAt:new Date().toISOString(),tables:tablesOut},null,2),{flag:'wx'});
  console.log(JSON.stringify(Object.fromEntries(Object.entries(tablesOut).map(([key,v])=>[key,{count:v.count,sha:v.sha}])),null,2));
} else if (mode === 'compare') {
  assert(first && second,'Before/after file paths required');
  const before=JSON.parse(fs.readFileSync(first,'utf8'));
  const after=JSON.parse(fs.readFileSync(second,'utf8'));
  assert(before.format===1 && after.format===1 && before.schema===after.schema,'Incompatible snapshots');
  let ok=true;
  for (const key of ['price','priceList','catalogBasePrices','quotationRevision']) {
    const a=before.tables[key],b=after.tables[key];
    assert(a && b && Array.isArray(a.rows) && Array.isArray(b.rows),'Missing snapshot table: '+key);
    const left=new Map(a.rows.map(r=>[r.id,r.sha])),right=new Map(b.rows.map(r=>[r.id,r.sha]));
    const missing=[...left.keys()].filter(id=>!right.has(id));
    const changed=[...left.keys()].filter(id=>right.has(id)&&right.get(id)!==left.get(id));
    const extra=[...right.keys()].filter(id=>!left.has(id));
    const pass=missing.length===0 && changed.length===0 && extra.length===0 && a.sha===b.sha;
    ok=ok&&pass;
    console.log(JSON.stringify({table:key,pass,before:a.count,after:b.count,missing,changed,extra}));
  }
  if(!ok)process.exitCode=1;
} else throw new Error('Expected capture or compare');
