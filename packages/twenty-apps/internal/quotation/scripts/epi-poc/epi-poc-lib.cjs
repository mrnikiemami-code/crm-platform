// Shared helpers for the EPI permission-anchor POC harness.
// Never prints tokens, passwords or variable values.
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = 'http://localhost:3002';
const ORIGIN = BASE;
const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const WORKSPACE_SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
// The first POC run's evidence stays in verification-epi-poc; later runs write
// to their own folder so committed results are never overwritten
const EVIDENCE_DIR =
  process.env.EPI_POC_EVIDENCE_DIR ??
  path.resolve(
    __dirname,
    '../../../../../../docs/architecture/goal-040/verification-epi-poc/hardening',
  );

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const LEDGER_PATH = path.join(EVIDENCE_DIR, 'fixture-ledger.json');
const SECRETS_PATH = path.join(os.tmpdir(), 'epi-poc-secrets.json');

const readJson = (filePath, fallback) =>
  fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf8')) : fallback;
const writeJson = (filePath, value) =>
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);

const loadLedger = () => readJson(LEDGER_PATH, { createdAt: new Date().toISOString(), objects: {}, fields: {}, roles: {}, users: {}, apiKeys: {}, registry: {}, notes: [] });
const saveLedger = (ledger) => writeJson(LEDGER_PATH, ledger);
const loadSecrets = () => readJson(SECRETS_PATH, { users: {}, apiKeys: {} });
const saveSecrets = (secrets) => writeJson(SECRETS_PATH, secrets);

const psql = (sql) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-v', 'ON_ERROR_STOP=1'],
    { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim();

const request = async ({ method = 'POST', url, token, body, headers = {} }) => {
  const startedAt = performance.now();
  const response = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json;

  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 500) };
  }

  return { status: response.status, json, ms: performance.now() - startedAt, bytes: text.length };
};

const gql = async (token, query, variables, endpoint = 'graphql') => {
  const { json, ms, bytes } = await request({
    url: `${BASE}/${endpoint}`,
    token,
    body: variables ? { query, variables } : { query },
  });

  return { data: json.data, errors: json.errors, ms, bytes };
};

const gqlOrThrow = async (token, query, variables, endpoint = 'graphql') => {
  const result = await gql(token, query, variables, endpoint);

  if (result.errors?.length) {
    throw new Error(`${endpoint} error: ${JSON.stringify(result.errors).slice(0, 600)}`);
  }

  return result.data;
};

const mint = async (email, password) => {
  const login = await gqlOrThrow(
    null,
    `mutation($email: String!, $password: String!, $origin: String!) {
      getLoginTokenFromCredentials(email: $email, password: $password, origin: $origin) { loginToken { token } }
    }`,
    { email, password, origin: ORIGIN },
    'metadata',
  );
  const tokens = await gqlOrThrow(
    null,
    `mutation($loginToken: String!, $origin: String!) {
      getAuthTokensFromLoginToken(loginToken: $loginToken, origin: $origin) {
        tokens { accessOrWorkspaceAgnosticToken { token } }
      }
    }`,
    { loginToken: login.getLoginTokenFromCredentials.loginToken.token, origin: ORIGIN },
    'metadata',
  );

  return tokens.getAuthTokensFromLoginToken.tokens.accessOrWorkspaceAgnosticToken.token;
};

const mintAdmin = () => {
  if (!process.env.CRM129_PILOT_A_PASSWORD) {
    throw new Error('CRM129_PILOT_A_PASSWORD is not set');
  }

  return mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
};

const randomPassword = () => `Epi-${crypto.randomBytes(18).toString('base64url')}9a`;

const errorText = (result) =>
  (result.errors ?? []).map((error) => error.message).join(' | ');

const ROLES = {
  operator: { label: 'EPI-POC Operator', grants: { tehranAnchor: 'rw', esfahanAnchor: 'rw', registry: 'rw', workRecord: 'rw', followUp: 'rw', plainObject: 'rw' } },
  tehran: { label: 'EPI-POC Tehran', apiKeys: true, grants: { tehranAnchor: 'rw', registry: 'r', workRecord: 'rw', followUp: 'rw', attachment: 'rw', note: 'rw', noteTarget: 'rw', timelineActivity: 'r' }, restrictSecretNote: true },
  esfahan: { label: 'EPI-POC Esfahan', grants: { esfahanAnchor: 'rw', registry: 'r', workRecord: 'rw', followUp: 'rw' } },
  // business objects writable on purpose: only the read-only anchors may block updates
  supervisor: { label: 'EPI-POC Supervisor', grants: { tehranAnchor: 'r', esfahanAnchor: 'r', registry: 'r', workRecord: 'rw', followUp: 'rw' } },
  noBase: { label: 'EPI-POC NoBase', grants: { tehranAnchor: 'rw', registry: 'r' } },
  broad: { label: 'EPI-POC BroadDefault', broad: true, grants: {} },
};

const standardObjectIds = () =>
  Object.fromEntries(
    psql(`select "nameSingular" || '|' || id from core."objectMetadata" where "workspaceId" = '${WORKSPACE_ID}' and "nameSingular" in ('attachment', 'note', 'noteTarget', 'timelineActivity');`)
      .split('\n')
      .map((line) => line.split('|')),
  );

// upsertObjectPermissions replaces the role's whole override set, so every
// change sends the full list with the adjusted entries; 'omit' drops the
// override row itself
const applyRoleGrants = async (admin, ledger, roleKey, adjustments = {}) => {
  const standardIds = standardObjectIds();
  const grants = { ...ROLES[roleKey].grants, ...adjustments };
  const objectPermissions = Object.entries(grants).filter(([, mode]) => mode !== 'omit').map(([grantKey, mode]) => ({
    objectMetadataId: ledger.objects[grantKey]?.id ?? standardIds[grantKey],
    canReadObjectRecords: mode !== 'none',
    canUpdateObjectRecords: mode === 'rw',
    canSoftDeleteObjectRecords: mode === 'rw',
    canDestroyObjectRecords: false,
  }));

  if (objectPermissions.length === 0) return;

  await gqlOrThrow(
    admin,
    `mutation($input: UpsertObjectPermissionsInput!) { upsertObjectPermissions(upsertObjectPermissionsInput: $input) { objectMetadataId } }`,
    { input: { roleId: ledger.roles[roleKey].id, objectPermissions } },
    'metadata',
  );
};

const percentile = (values, fraction) => {
  const sorted = [...values].sort((left, right) => left - right);

  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))]);
};

module.exports = {
  BASE,
  ORIGIN,
  WORKSPACE_ID,
  WORKSPACE_SCHEMA,
  EVIDENCE_DIR,
  LEDGER_PATH,
  SECRETS_PATH,
  loadLedger,
  saveLedger,
  loadSecrets,
  saveSecrets,
  psql,
  request,
  gql,
  gqlOrThrow,
  mint,
  mintAdmin,
  randomPassword,
  errorText,
  percentile,
  ROLES,
  applyRoleGrants,
};
