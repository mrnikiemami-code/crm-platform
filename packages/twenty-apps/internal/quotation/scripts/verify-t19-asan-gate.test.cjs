// Run with: node --test packages/twenty-apps/internal/quotation/scripts/verify-t19-asan-gate.test.cjs
// Stubs only: no database, network, credential or real approval flag is used.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { APPROVED_DEV_API, REQUIRED_APPROVAL_KEYS, plaintextLength, runGate } = require('./verify-t19-asan-gate.cjs');

const WORKSPACE = '11111111-1111-4111-8111-111111111111';
const APPLICATION = '22222222-2222-4222-8222-222222222222';
const CONNECTIONS = ['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
const encrypted = (plaintextBytes) => `enc:v2:key-1:${randomBytes(28 + plaintextBytes).toString('base64')}`;
const row = (key, value = encrypted(0)) => ({ key, value, workspaceId: WORKSPACE, applicationId: APPLICATION });
const offState = () => ({ workspaces: [WORKSPACE], applications: [{ id: APPLICATION, workspaceId: WORKSPACE }], rows: REQUIRED_APPROVAL_KEYS.map((key) => row(key)) });

const harness = ({ state = offState(), readState, apiBase = APPROVED_DEV_API, response = { success: false, code: 'ASAN_CONTRACT_RECHECK_REQUIRED' } } = {}) => {
  const calls = { readState: 0, mint: 0, request: 0, writeEvidence: 0, readAsanConnections: 0 };
  const deps = {
    apiBase,
    readState: async () => { calls.readState += 1; return readState ? readState(calls.readState) : structuredClone(state); },
    readAsanConnections: async () => { calls.readAsanConnections += 1; return CONNECTIONS; },
    readWriteCounts: async () => '1|2|3|4|5',
    mint: async () => { calls.mint += 1; return 'token'; },
    request: async () => { calls.request += 1; return response; },
    writeEvidence: () => { calls.writeEvidence += 1; },
  };
  return { deps, calls };
};

const assertNoSideEffects = (calls) => {
  assert.equal(calls.mint, 0, 'no token minted');
  assert.equal(calls.request, 0, 'no application request');
  assert.equal(calls.writeEvidence, 0, 'no evidence written');
  assert.equal(calls.readAsanConnections, 0, 'nothing beyond the approval state is read');
};

const refusedCases = [
  ['non-empty approval value', (state) => { state.rows.find((entry) => entry.key === 'ASAN_APPROVED_READ_BASE_URL').value = encrypted(24); }, 'APPROVAL_NOT_EMPTY', 'ASAN_APPROVED_READ_BASE_URL'],
  ['kill switch on', (state) => { state.rows.find((entry) => entry.key === 'ASAN_APPROVED_READ_ENABLED').value = encrypted(4); }, 'KILL_SWITCH_ON', 'ASAN_APPROVED_READ_ENABLED'],
  ['non-empty tunnel token', (state) => { state.rows.find((entry) => entry.key === 'ASAN_TUNNEL_TOKEN').value = encrypted(40); }, 'APPROVAL_NOT_EMPTY', 'ASAN_TUNNEL_TOKEN'],
  ['missing key', (state) => { state.rows = state.rows.filter((entry) => entry.key !== 'ASAN_APPROVED_READ_IPV4'); }, 'MISSING_KEY', 'ASAN_APPROVED_READ_IPV4'],
  ['duplicate key', (state) => { state.rows.push(row('ASAN_APPROVED_READ_GENERATION')); }, 'DUPLICATE_KEY', 'ASAN_APPROVED_READ_GENERATION'],
  ['unexpected key', (state) => { state.rows.push(row('ASAN_APPROVED_READ_PORT')); }, 'UNEXPECTED_KEY', 'ASAN_APPROVED_READ_PORT'],
  ['plaintext value', (state) => { state.rows.find((entry) => entry.key === 'ASAN_TRANSPORT_APPROVED').value = 'false'; }, 'MALFORMED_VALUE', 'ASAN_TRANSPORT_APPROVED'],
  ['null value', (state) => { state.rows.find((entry) => entry.key === 'ASAN_APPROVED_READ_DATASET_ID').value = null; }, 'MALFORMED_VALUE', 'ASAN_APPROVED_READ_DATASET_ID'],
  ['truncated ciphertext', (state) => { state.rows.find((entry) => entry.key === 'ASAN_APPROVED_READ_REMOTE_USER_ID').value = `enc:v2:key-1:${randomBytes(20).toString('base64')}`; }, 'MALFORMED_VALUE', 'ASAN_APPROVED_READ_REMOTE_USER_ID'],
  ['invalid base64', (state) => { state.rows.find((entry) => entry.key === 'ASAN_APPROVED_READ_CONNECTION_ID').value = 'enc:v2:key-1:@@@'; }, 'MALFORMED_VALUE', 'ASAN_APPROVED_READ_CONNECTION_ID'],
  ['variable of another workspace', (state) => { state.rows[0].workspaceId = '55555555-5555-4555-8555-555555555555'; }, 'VARIABLE_SCOPE_MISMATCH', REQUIRED_APPROVAL_KEYS[0]],
  ['ambiguous application', (state) => { state.applications.push({ id: '66666666-6666-4666-8666-666666666666', workspaceId: WORKSPACE }); }, 'APPLICATION_AMBIGUOUS'],
  ['no application', (state) => { state.applications = []; }, 'APPLICATION_AMBIGUOUS'],
  ['ambiguous workspace', (state) => { state.workspaces.push('77777777-7777-4777-8777-777777777777'); }, 'WORKSPACE_AMBIGUOUS'],
];

for (const [name, mutate, reason, key] of refusedCases) {
  test(`refuses before any side effect: ${name}`, async () => {
    const state = offState();
    mutate(state);
    const { deps, calls } = harness({ state });
    const result = await runGate(deps);
    assert.equal(result.status, 'PREFLIGHT_REFUSED');
    assert.equal(result.preflight.reason, reason);
    if (key) assert.equal(result.preflight.key, key);
    assert.ok(!JSON.stringify(result).includes('enc:v2'), 'no stored value is reported');
    assertNoSideEffects(calls);
  });
}

test('refuses before any side effect when the approval state cannot be read', async () => {
  const { deps, calls } = harness({ readState: () => { throw new Error('connection refused'); } });
  const result = await runGate(deps);
  assert.deepEqual(result, { status: 'PREFLIGHT_REFUSED', preflight: { ok: false, reason: 'PREFLIGHT_READ_FAILED' } });
  assertNoSideEffects(calls);
});

test('refuses before any side effect when pointed at a non-approved API', async () => {
  const { deps, calls } = harness({ apiBase: 'https://asan.example.invalid' });
  const result = await runGate(deps);
  assert.equal(result.preflight.reason, 'API_NOT_APPROVED_DEV');
  assertNoSideEffects(calls);
});

test('a fully known OFF state allows only the intended OFF-mode reads and one evidence write', async () => {
  const { deps, calls } = harness();
  const result = await runGate(deps);
  assert.equal(result.status, 'PASS');
  assert.deepEqual(result.failures, []);
  // preflight + before mint + before each request + after the run
  assert.equal(calls.readState, 1 + 1 + CONNECTIONS.length * 2 + 1);
  assert.equal(calls.mint, 1);
  assert.equal(calls.request, CONNECTIONS.length * 2);
  assert.equal(calls.writeEvidence, 1);
  assert.ok(Object.values(result.preflight.approvalPlaintextBytes).every((length) => length === 0));
});

const activateFrom = (firstActiveCall, mutate) => (call) => {
  const state = offState();
  if (call >= firstActiveCall) mutate(state);
  return state;
};
const killSwitchOn = (state) => { state.rows.find((entry) => entry.key === 'ASAN_APPROVED_READ_ENABLED').value = encrypted(4); };

test('approval appearing before the mint prevents the mint and every request', async () => {
  const { deps, calls } = harness({ readState: activateFrom(2, killSwitchOn) });
  const result = await runGate(deps);
  assert.equal(result.status, 'ABORTED_STATE_CHANGED');
  assert.equal(result.recheck.reason, 'KILL_SWITCH_ON');
  assert.deepEqual([calls.mint, calls.request, calls.writeEvidence], [0, 0, 0]);
});

test('approval appearing between requests prevents every subsequent request', async () => {
  // calls: 1 preflight, 2 before mint, 3 before request 1, 4 before request 2
  const { deps, calls } = harness({ readState: activateFrom(4, killSwitchOn) });
  const result = await runGate(deps);
  assert.equal(result.status, 'ABORTED_STATE_CHANGED');
  assert.equal(result.stage, 'before-request-2');
  assert.deepEqual([calls.request, calls.writeEvidence], [1, 0]);
});

test('workspace or application drift between requests prevents every subsequent request', async () => {
  for (const drift of [
    (state) => { state.applications = [{ id: '88888888-8888-4888-8888-888888888888', workspaceId: WORKSPACE }]; state.rows.forEach((entry) => { entry.applicationId = '88888888-8888-4888-8888-888888888888'; }); },
    (state) => { const other = '99999999-9999-4999-8999-999999999999'; state.workspaces = [other]; state.applications[0].workspaceId = other; state.rows.forEach((entry) => { entry.workspaceId = other; }); },
  ]) {
    const { deps, calls } = harness({ readState: activateFrom(4, drift) });
    const result = await runGate(deps);
    assert.equal(result.status, 'ABORTED_STATE_CHANGED');
    assert.equal(result.recheck.reason, 'IDENTITY_DRIFT');
    assert.deepEqual([calls.request, calls.writeEvidence], [1, 0]);
  }
});

test('approval appearing after the last request leaves prior evidence untouched', async () => {
  const { deps, calls } = harness({ readState: activateFrom(1 + 1 + CONNECTIONS.length * 2 + 1, killSwitchOn) });
  const result = await runGate(deps);
  assert.equal(result.status, 'ABORTED_STATE_CHANGED');
  assert.equal(result.stage, 'after-run');
  assert.equal(calls.writeEvidence, 0);
});

const unexpectedResponses = [
  ['success with a row', { success: true, page: { rows: [{ secret: 'x' }] } }],
  ['refusal code with rows', { success: false, code: 'ASAN_CONTRACT_RECHECK_REQUIRED', page: { rows: [{}] } }],
  ['unknown refusal code', { success: false, code: 'SOMETHING_ELSE' }],
  ['missing success flag', { code: 'ASAN_CONTRACT_RECHECK_REQUIRED' }],
  ['missing code', { success: false }],
  ['malformed rows', { success: false, code: 'ASAN_CONTRACT_RECHECK_REQUIRED', page: { rows: 'x' } }],
  ['non-object body', null],
];

for (const [name, response] of unexpectedResponses) {
  test(`stops after the first unexpected response: ${name}`, async () => {
    const { deps, calls } = harness({ response });
    const result = await runGate(deps);
    assert.equal(result.status, 'ABORTED_UNEXPECTED_RESPONSE');
    assert.equal(result.requestsSent, 1);
    assert.deepEqual([calls.request, calls.writeEvidence], [1, 0]);
    assert.ok(!JSON.stringify(result).includes('secret'), 'response content is not reported');
  });
}

test('stops after a request error without another request', async () => {
  const { deps, calls } = harness();
  deps.request = async () => { calls.request += 1; throw new Error('socket hang up'); };
  const result = await runGate(deps);
  assert.equal(result.status, 'ABORTED_UNEXPECTED_RESPONSE');
  assert.equal(result.failure.shape, 'REQUEST_ERROR');
  assert.deepEqual([calls.request, calls.writeEvidence], [1, 0]);
});

test('plaintext length follows the enc:v2 layout', () => {
  assert.equal(plaintextLength(encrypted(0)), 0);
  assert.equal(plaintextLength(encrypted(4)), 4);
  assert.equal(plaintextLength(''), null);
  assert.equal(plaintextLength('enc:v1:key:' + randomBytes(28).toString('base64')), null);
});
