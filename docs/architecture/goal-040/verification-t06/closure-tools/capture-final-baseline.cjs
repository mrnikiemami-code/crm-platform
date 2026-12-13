// Pre-refresh PDF baseline only. No fixture writes.
const {
  SCHEMA, runSql, writeJson, fs, os, path,
} = require('../final-closure-evidence-gap/gap-lib.cjs');
const { capturePdfBatch } = require('./pdf-stability.cjs');
const { chromium } = require('playwright');

const OUT = path.join(__dirname,'..','final-closure-execution-20261213');
const RAW = path.join(OUT, 'raw');
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const HOST = 'glorious-aqua-whale.localhost';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const PRESERVE = path.resolve(__dirname, '..', 'closure-tools', 'preservation.cjs');
const { spawnSync } = require('node:child_process');

fs.mkdirSync(RAW, { recursive: true });

const main = async () => {
  const seals = runSql(
    `select h.id || '|' || r.id || '|' || coalesce(r."snapshotHash",'') from "${SCHEMA}"."_quotation" h join "${SCHEMA}"."_quotationRevision" r on r."quotationId"=h.id and r."deletedAt" is null where h."deletedAt" is null and h."quotationNumber" is not null order by r.id`,
  ).split(/\r?\n/).filter(Boolean).map((row) => {
    const [quotationId, revisionId, snapshotHash] = row.split('|');
    return { quotationId, revisionId, snapshotHash };
  });
  writeJson(path.join(RAW, 'seal-enumeration-pre-refresh.json'), { count: seals.length, seals });

  const beforePath = path.join(OUT, 'before.json');
  if (fs.existsSync(beforePath)) throw Error('Baseline already exists');
  const capture = spawnSync('node', [PRESERVE, 'capture', SCHEMA, beforePath], {
    encoding: 'utf8', maxBuffer: 128 * 1024 * 1024,
  });
  if (capture.status !== 0) throw new Error(capture.stderr || capture.stdout || 'before capture failed');

  const browser = await chromium.launch({
    headless: true, channel: 'msedge',
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`],
  });
  const ctx = await browser.newContext({ storageState: STATE_PATH, locale: 'fa-IR' });
  const page = await ctx.newPage();
  const home = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  if (!home || !home.ok()) throw new Error('home navigation failed');
  const sessionAction = async (body) => {
    const response = await page.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return { status: res.status, text: await res.text() };
    }, body);
    try { return JSON.parse(response.text); } catch { return { parseError: true, raw: String(response.text).slice(0, 400) }; }
  };

  const pdfPreRefresh = await capturePdfBatch({ sessionAction, seals });
  writeJson(path.join(RAW, 'T06-15-pdf-pre-refresh.json'), { pdfPreRefresh });
  await browser.close();
  console.log('PDF pre-refresh captured', pdfPreRefresh.filter((r) => r.success).length, '/', pdfPreRefresh.length);
};

main().catch((e) => { console.error(e); process.exitCode = 1; });
