#!/usr/bin/env node
// T19 OFF-mode gate: with no read approval configured, every Asan read is refused before any
// transport, returns no rows (never Mock data presented as Asan) and writes nothing.
// The approval state is verified BEFORE any token is minted, any application request is made or
// any evidence is written; this harness must never run while a real read approval is configured.
// Values of application variables are never printed; only key names and plaintext lengths.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const APPROVED_DEV_API = 'http://localhost:3002';
const WORKSPACE_SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
// Canonical names from src/application.config.ts; ASAN_APPROVED_READ_ENABLED is the read kill switch.
const REQUIRED_APPROVAL_KEYS = [
  'ASAN_APPROVED_READ_BASE_URL',
  'ASAN_APPROVED_READ_CONNECTION_ID',
  'ASAN_APPROVED_READ_DATASET_ID',
  'ASAN_APPROVED_READ_ENABLED',
  'ASAN_APPROVED_READ_GENERATION',
  'ASAN_APPROVED_READ_IPV4',
  'ASAN_APPROVED_READ_REMOTE_USER_ID',
  'ASAN_TRANSPORT_APPROVED',
  'ASAN_TUNNEL_TOKEN',
];
const KILL_SWITCH_KEY = 'ASAN_APPROVED_READ_ENABLED';
// ASAN_CONTRACT_RECHECK_REQUIRED is refused while the adapter is being constructed, before any transport exists.
const REFUSALS = ['ASAN_CONTRACT_RECHECK_REQUIRED', 'ASAN_READ_APPROVAL_REQUIRED', 'ASAN_TRANSPORT_UNAVAILABLE', 'TRANSPORT_NOT_APPROVED', 'CONNECTION_NOT_APPROVED'];
const READ_ACTIONS = ['accounting-import-preview-items-page', 'accounting-import-preview-parties-page'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Stored values are enc:v2:<key>:<base64(iv 12 + ciphertext + tag 16)>, so plaintext = decoded - 28.
const plaintextLength = (value) => {
  if (typeof value !== 'string') return null;
  const match = /^enc:v2:[^:\s]+:([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const bytes = Buffer.from(match[1], 'base64');
  if (bytes.toString('base64') !== match[1] || bytes.length < 28) return null;
  return bytes.length - 28;
};

const refuse = (reason, key = null) => ({ ok: false, reason, ...(key ? { key } : {}) });

const evaluateApprovalState = ({ apiBase, workspaces, applications, rows }) => {
  if (apiBase !== APPROVED_DEV_API) return refuse('API_NOT_APPROVED_DEV');
  if (!Array.isArray(workspaces) || workspaces.length !== 1 || !UUID.test(String(workspaces[0]))) return refuse('WORKSPACE_AMBIGUOUS');
  if (!Array.isArray(applications) || applications.length !== 1 || !UUID.test(String(applications[0]?.id))) return refuse('APPLICATION_AMBIGUOUS');
  if (applications[0].workspaceId !== workspaces[0]) return refuse('APPLICATION_WORKSPACE_MISMATCH');
  if (!Array.isArray(rows)) return refuse('PREFLIGHT_READ_FAILED');
  const asanRows = rows.filter((row) => typeof row?.key === 'string' && row.key.startsWith('ASAN_'));
  for (const row of asanRows) {
    if (!REQUIRED_APPROVAL_KEYS.includes(row.key)) return refuse('UNEXPECTED_KEY', row.key);
    if (row.workspaceId !== workspaces[0] || row.applicationId !== applications[0].id) return refuse('VARIABLE_SCOPE_MISMATCH', row.key);
  }
  const lengths = {};
  for (const key of REQUIRED_APPROVAL_KEYS) {
    const matches = asanRows.filter((row) => row.key === key);
    if (matches.length === 0) return refuse('MISSING_KEY', key);
    if (matches.length > 1) return refuse('DUPLICATE_KEY', key);
    const length = plaintextLength(matches[0].value);
    if (length === null) return refuse('MALFORMED_VALUE', key);
    if (length > 0) return refuse(key === KILL_SWITCH_KEY ? 'KILL_SWITCH_ON' : 'APPROVAL_NOT_EMPTY', key);
    lengths[key] = length;
  }
  return { ok: true, workspaceId: workspaces[0], applicationId: applications[0].id, approvalPlaintextBytes: lengths };
};

const readStateSafely = async (deps) => {
  try {
    return { state: await deps.readState() };
  } catch {
    return { state: null };
  }
};

const REDACTED_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

// Only an explicit, known refusal with no rows counts; anything else (success, rows, unknown or
// missing code, malformed body) is an unexpected response and stops the run.
const classifyResponse = (response) => {
  if (response === null || typeof response !== 'object' || Array.isArray(response)) return { known: false, shape: 'NOT_AN_OBJECT' };
  const code = typeof response.code === 'string' && REDACTED_CODE.test(response.code) ? response.code : null;
  const rows = response.page === undefined || response.page === null ? 0 : Array.isArray(response.page?.rows) ? response.page.rows.length : null;
  const known = response.success === false && code !== null && REFUSALS.includes(code) && rows === 0;
  return { known, success: typeof response.success === 'boolean' ? response.success : null, code, rows };
};

// Runs the OFF-mode denial check. Every side effect goes through deps so the deny paths are testable.
// The approval state is re-verified before the mint, before every request and after the run; this is
// defense in depth, not an atomic lock, so the exclusive OFF-mode operator window is still required.
const runGate = async (deps) => {
  const first = await readStateSafely(deps);
  const preflight = first.state === null ? refuse('PREFLIGHT_READ_FAILED') : evaluateApprovalState({ apiBase: deps.apiBase, ...first.state });
  if (!preflight.ok) return { status: 'PREFLIGHT_REFUSED', preflight };

  const stillOff = async (stage) => {
    const next = await readStateSafely(deps);
    const verdict = next.state === null ? refuse('PREFLIGHT_READ_FAILED') : evaluateApprovalState({ apiBase: deps.apiBase, ...next.state });
    if (!verdict.ok) return { status: 'ABORTED_STATE_CHANGED', stage, recheck: verdict };
    if (verdict.workspaceId !== preflight.workspaceId || verdict.applicationId !== preflight.applicationId) {
      return { status: 'ABORTED_STATE_CHANGED', stage, recheck: refuse('IDENTITY_DRIFT') };
    }
    return null;
  };

  let connections;
  let countsBefore;
  try {
    connections = await deps.readAsanConnections();
    countsBefore = await deps.readWriteCounts();
  } catch {
    return { status: 'ABORTED_READ_FAILED', stage: 'before-mint' };
  }
  const beforeMint = await stillOff('before-mint');
  if (beforeMint) return beforeMint;
  const token = await deps.mint();
  const reads = [];
  for (const [connectionIndex, connectionId] of connections.entries()) {
    for (const action of READ_ACTIONS) {
      const beforeRequest = await stillOff(`before-request-${reads.length + 1}`);
      if (beforeRequest) return { ...beforeRequest, requestsSent: reads.length };
      let response;
      try {
        response = await deps.request(token, { action, connectionId, search: '', cursor: null, pageSize: 25, refresh: true });
      } catch {
        return { status: 'ABORTED_UNEXPECTED_RESPONSE', requestsSent: reads.length + 1, failure: { connectionIndex, action, shape: 'REQUEST_ERROR' } };
      }
      const classified = classifyResponse(response);
      if (!classified.known) {
        const { known, ...redacted } = classified;
        return { status: 'ABORTED_UNEXPECTED_RESPONSE', requestsSent: reads.length + 1, failure: { connectionIndex, action, ...redacted } };
      }
      reads.push({ connectionId, action, success: false, code: classified.code, rows: 0 });
    }
  }
  const countsAfter = await deps.readWriteCounts();
  const afterRun = await stillOff('after-run');
  if (afterRun) return { ...afterRun, requestsSent: reads.length };

  const failures = [];
  if (connections.length === 0) failures.push('NO_ASAN_CONNECTIONS');
  if (reads.length !== connections.length * READ_ACTIONS.length) failures.push('READ_COUNT_MISMATCH');
  if (countsAfter !== countsBefore) failures.push('WRITE_COUNTS_CHANGED');
  const result = {
    status: failures.length === 0 ? 'PASS' : 'FAIL',
    failures,
    preflight: { workspaceId: preflight.workspaceId, applicationId: preflight.applicationId, approvalPlaintextBytes: preflight.approvalPlaintextBytes },
    recheck: 'OFF',
    asanConnections: connections.length,
    readCodes: [...new Set(reads.map((read) => read.code))],
    reads,
    writeCountsUnchanged: countsAfter === countsBefore,
    approvalEvidenceScope: 'Envelope layout and decoded length only; this is not cryptographic authentication of the stored values.',
    networkEvidence: 'Not captured. Pre-transport refusal is proven by source (adapter construction) and by response codes, not by socket capture.',
  };
  deps.writeEvidence(result);
  return result;
};

module.exports = { APPROVED_DEV_API, REQUIRED_APPROVAL_KEYS, plaintextLength, evaluateApprovalState, classifyResponse, runGate };

if (require.main === module) {
  const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
  const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
  const table = (name) => `"${WORKSPACE_SCHEMA}"."${name}"`;
  const apiBase = process.env.CRM129_API_URL || APPROVED_DEV_API;
  const outDir = path.resolve(__dirname, '../../../../..', 'docs/architecture/goal-040/verification-t19');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  const deps = {
    apiBase,
    readState: async () => {
      const workspaces = JSON.parse(sql(`SELECT coalesce(json_agg(id), '[]') FROM core.workspace WHERE "databaseSchema" = ${lit(WORKSPACE_SCHEMA)}`));
      const applications = JSON.parse(sql(`SELECT coalesce(json_agg(json_build_object('id', a.id, 'workspaceId', a."workspaceId")), '[]')
        FROM core.application a WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)} AND a."workspaceId" IN (SELECT id FROM core.workspace WHERE "databaseSchema" = ${lit(WORKSPACE_SCHEMA)})`));
      const rows = applications.length === 1
        ? JSON.parse(sql(`SELECT coalesce(json_agg(json_build_object('key', key, 'value', value, 'workspaceId', "workspaceId", 'applicationId', "applicationId")), '[]')
            FROM core."applicationVariable" WHERE "applicationId" = ${lit(applications[0].id)} AND key LIKE 'ASAN\\_%'`))
        : [];
      return { workspaces, applications, rows };
    },
    readAsanConnections: async () => sql(`SELECT id FROM ${table('_accountingConnection')} WHERE "adapterId" = 'asan' AND "deletedAt" IS NULL ORDER BY "createdAt"`).split('\n').filter(Boolean),
    readWriteCounts: async () => sql(`SELECT (SELECT count(*) FROM ${table('_accountingItemLink')}) || '|' || (SELECT count(*) FROM ${table('_accountingPartyLink')}) || '|' ||
      (SELECT count(*) FROM ${table('_accountingSyncOperation')}) || '|' || (SELECT count(*) FROM ${table('_catalogItem')}) || '|' || (SELECT count(*) FROM ${table('person')})`),
    mint: async () => require('./crm129-mint-user-token.cjs').mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD),
    request: async (token, body) => {
      const response = await fetch(`${APPROVED_DEV_API}/rest/quotation/actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body), redirect: 'error',
      });
      const text = await response.text();
      try { return text ? JSON.parse(text) : {}; } catch { return { code: `HTTP_${response.status}` }; }
    },
    writeEvidence: (result) => {
      fs.mkdirSync(outDir, { recursive: true });
      const file = path.join(outDir, `t19-off-gate-${stamp}.json`);
      fs.writeFileSync(file + '.partial', JSON.stringify({ checkedAt: new Date().toISOString(), ...result }, null, 2) + '\n', { flag: 'wx' });
      fs.renameSync(file + '.partial', file);
      console.log('EVIDENCE', path.relative(process.cwd(), file));
    },
  };

  if (process.argv.includes('--preflight-only')) {
    readStateSafely(deps).then(({ state }) => {
      const verdict = state === null ? refuse('PREFLIGHT_READ_FAILED') : evaluateApprovalState({ apiBase, ...state });
      console.log(verdict.ok ? 'PREFLIGHT_OFF' : 'PREFLIGHT_REFUSED', JSON.stringify(verdict));
      if (!verdict.ok) process.exitCode = 1;
    });
    return;
  }

  runGate(deps).then((result) => {
    const summary = { status: result.status, ...(result.preflight?.ok === false ? { reason: result.preflight.reason, key: result.preflight.key ?? null } : {}),
      ...(result.recheck?.ok === false ? { recheck: result.recheck.reason, stage: result.stage } : {}),
      ...(result.failure ? { failure: result.failure, requestsSent: result.requestsSent } : {}), ...(result.readCodes ? { connections: result.asanConnections, codes: result.readCodes, failures: result.failures } : {}) };
    console.log(result.status === 'PASS' ? 'PASS' : 'REFUSED_OR_FAILED', JSON.stringify(summary));
    assert.equal(result.status, 'PASS');
  }).catch((error) => {
    console.error('FAIL', String(error?.message || error).slice(0, 300));
    process.exitCode = 1;
  });
}
