#!/usr/bin/env node
// T19 prerequisite gate (offline): with no owner approval, every Asan read is refused before any
// transport, returns no rows (never Mock data presented as Asan) and writes nothing.
// Reads only; prints codes, never values of application variables.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mint } = require('./crm129-mint-user-token.cjs');

const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t18-closeout');
// ASAN_CONTRACT_RECHECK_REQUIRED is refused while the adapter is being constructed, before any transport exists.
const REFUSALS = ['ASAN_CONTRACT_RECHECK_REQUIRED', 'ASAN_READ_APPROVAL_REQUIRED', 'ASAN_TRANSPORT_UNAVAILABLE', 'TRANSPORT_NOT_APPROVED', 'CONNECTION_NOT_APPROVED'];

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8' }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const table = (name) => `"${SCHEMA}"."${name}"`;
const call = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 200), httpStatus: response.status }; }
};

// Encrypted values are enc:v2:<key>:<base64(iv 12 + ciphertext + tag 16)>; only the plaintext length is reported.
const variableLengths = () => Object.fromEntries(sql(`SELECT v.key || '|' || coalesce(v.value, '') FROM core."applicationVariable" v
    JOIN core.application a ON a.id = v."applicationId"
    WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)} AND (v.key LIKE 'ASAN_%' OR v.key LIKE 'ACCOUNTING_%') ORDER BY v.key`)
  .split('\n').filter(Boolean).map((line) => {
    const [key, value] = line.split('|');
    const match = /^enc:v2:[^:]+:(.+)$/.exec(value);
    return [key, match ? Buffer.from(match[1], 'base64').length - 28 : value.length];
  }));

(async () => {
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const connections = sql(`SELECT id FROM ${table('_accountingConnection')} WHERE "adapterId" = 'asan' AND "deletedAt" IS NULL ORDER BY "createdAt"`).split('\n').filter(Boolean);
  const writeCounts = () => sql(`SELECT (SELECT count(*) FROM ${table('_accountingItemLink')}) || '|' || (SELECT count(*) FROM ${table('_accountingPartyLink')}) || '|' ||
    (SELECT count(*) FROM ${table('_accountingSyncOperation')}) || '|' || (SELECT count(*) FROM ${table('_catalogItem')})`);
  const variables = variableLengths();
  const before = writeCounts();
  const reads = [];
  for (const connectionId of connections) {
    for (const action of ['accounting-import-preview-items-page', 'accounting-import-preview-parties-page']) {
      const response = await call(admin, { action, connectionId, search: '', cursor: null, pageSize: 25, refresh: true });
      reads.push({ connectionId, action, success: response.success === true, code: response.code ?? null, rows: response.page?.rows?.length ?? 0 });
    }
  }
  const after = writeCounts();
  const approvalVariables = Object.entries(variables).filter(([key]) => key.startsWith('ASAN_'));
  const result = {
    checkedAt: new Date().toISOString(),
    asanConnections: connections.length,
    approvalVariablePlaintextBytes: Object.fromEntries(approvalVariables),
    otherAccountingVariablePlaintextBytes: Object.fromEntries(Object.entries(variables).filter(([key]) => !key.startsWith('ASAN_'))),
    reads,
    writeCountsUnchanged: before === after,
  };
  fs.writeFileSync(path.join(OUT_DIR, 't19-asan-gate.json'), JSON.stringify(result, null, 2) + '\n');
  assert.ok(connections.length > 0, 'Asan fixtures exist');
  assert.ok(approvalVariables.every(([, length]) => length === 0), 'every Asan approval variable is empty');
  assert.ok(reads.every((read) => !read.success && read.rows === 0), 'no Asan read succeeds or returns rows');
  assert.ok(reads.every((read) => REFUSALS.includes(read.code)), 'every refusal is an approval or transport refusal: ' + [...new Set(reads.map((read) => read.code))]);
  assert.equal(after, before, 'refused reads write nothing');
  console.log('PASS t19-asan-gate', JSON.stringify({ connections: connections.length, codes: [...new Set(reads.map((read) => read.code))] }));
})().catch((error) => {
  console.error('FAIL', String(error?.message || error).slice(0, 800));
  process.exitCode = 1;
});
