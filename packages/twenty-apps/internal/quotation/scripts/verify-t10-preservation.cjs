// T10 §25 historical and unrelated data preservation on the existing dev database.
//
//   node scripts/verify-t10-preservation.cjs snapshot <file>   records digests of protected rows
//   node scripts/verify-t10-preservation.cjs compare <file>    re-computes and requires equality
//
// Only rows that existed before T10 started (created before CUTOFF) are protected; rows the
// T10 suites create and remove themselves are tracked by those suites. Read-only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
// Commit time of the T09 closure (5035645); T10 work began after it.
const CUTOFF = process.env.T10_CUTOFF || '2026-12-18T09:26:46+03:30';

const sql = (query) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";

// Whole-row digests, tombstones included, ordered by id.
const digest = (table, where = 'true') => {
  const [count, md5, touched] = sql(`select count(*)||'|'||coalesce(md5(string_agg(to_jsonb(t)::text, ',' order by t.id)), 'none')
      ||'|'||count(*) filter (where t."updatedAt" >= ${lit(CUTOFF)}::timestamptz)
    from "${schema}"."${table}" t where t."createdAt" < ${lit(CUTOFF)}::timestamptz and (${where})`).split('|');
  return { count: Number(count), md5, updatedSinceCutoff: Number(touched) };
};

const IRR_DEFAULT = sql(`select id from "${schema}"."_priceList" where code='IRR-DEFAULT' and "deletedAt" is null`);
assert.match(IRR_DEFAULT, /^[0-9a-f-]{36}$/, 'IRR-DEFAULT price list must exist');

const CLASSES = {
  'unrelated native persons': () => digest('person'),
  'unrelated native companies': () => digest('company'),
  'active accounting party links': () => digest('_accountingPartyLink', 't."deletedAt" is null'),
  'retired accounting party links (tombstones)': () => digest('_accountingPartyLink', 't."deletedAt" is not null'),
  'accounting operation ledger': () => digest('_accountingSyncOperation'),
  'accounting connections incl. price-tier mappings': () => digest('_accountingConnection'),
  'accounting finance access': () => digest('_accountingFinanceAccess'),
  'catalog items': () => digest('_catalogItem'),
  'accounting item links': () => digest('_accountingItemLink'),
  'price lists': () => digest('_priceList'),
  'IRR-DEFAULT versions': () => digest('_priceListVersion', `t."priceListId"=${lit(IRR_DEFAULT)}`),
  'IRR-DEFAULT prices': () => digest('_price', `t."priceListId"=${lit(IRR_DEFAULT)}`),
  'published price-list versions': () => digest('_priceListVersion', `t.state='PUBLISHED'`),
  'draft price-list versions': () => digest('_priceListVersion', `t.state='DRAFT'`),
  'historical price rows': () => digest('_price'),
  'customer-to-quotation links': () => digest('_quotationCustomerLink'),
  'issued quotations': () => digest('_quotation', `t.status<>'DRAFT'`),
  'draft quotations': () => digest('_quotation', `t.status='DRAFT'`),
  'quotation lines': () => digest('_quotationLine'),
  'quotation revisions and sealed snapshots': () => digest('_quotationRevision'),
  'quotation shares': () => digest('_quotationShare'),
  'quotation sequences': () => digest('_quotationSequence'),
};

const capture = () => Object.fromEntries(Object.entries(CLASSES).map(([name, read]) => [name, read()]));

const [mode, file] = process.argv.slice(2);
assert.ok(['snapshot', 'compare'].includes(mode) && file, 'usage: snapshot|compare <file>');
const target = path.resolve(file);

if (mode === 'snapshot') {
  const snapshot = { cutoff: CUTOFF, takenAt: new Date().toISOString(), classes: capture() };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(snapshot, null, 2));
  for (const [name, value] of Object.entries(snapshot.classes)) console.log(`${name}: ${value.count} rows ${value.md5} updatedSinceCutoff=${value.updatedSinceCutoff}`);
  console.log('T10_PRESERVATION_SNAPSHOT', target);
} else {
  const before = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.equal(before.cutoff, CUTOFF, 'snapshot taken with a different cutoff');
  const after = capture();
  const rows = Object.entries(before.classes).map(([name, value]) => ({
    class: name, rows: value.count, before: value.md5, after: after[name].md5,
    status: value.md5 === after[name].md5 && value.count === after[name].count ? 'PASS' : 'FAIL' }));
  const result = { cutoff: CUTOFF, snapshotTakenAt: before.takenAt, comparedAt: new Date().toISOString(), rows };
  const out = target.replace(/\.json$/, '') + '-compare.json';
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  for (const row of rows) console.log(`${row.status} ${row.class}: ${row.rows} rows ${row.before}${row.status === 'PASS' ? '' : ' -> ' + row.after}`);
  const failed = rows.filter((row) => row.status !== 'PASS');
  if (failed.length) { console.error('T10_PRESERVATION_FAIL', failed.map((row) => row.class).join(', ')); process.exit(1); }
  console.log('T10_PRESERVATION_OK', out);
}
