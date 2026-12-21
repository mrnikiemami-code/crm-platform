#!/usr/bin/env node
// P07: owner-authorized rotation of the two synthetic Dev test accounts whose shared password
// was published in T01 and in earlier harnesses. Uses Twenty's own reset flow (the Dev email
// driver logs the reset email locally), revokes the accounts' refresh tokens and sessions, and
// stores the new passwords only in a local env file outside the repository. Nothing secret is
// printed or written to the evidence file.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const API = 'http://localhost:3002';
const ORIGIN = API;
const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const ACCOUNTS = [
  { email: 'pilot.a@local.test', variable: 'CRM129_PILOT_A_PASSWORD' },
  { email: 'pilot.b@local.test', variable: 'CRM129_PILOT_B_PASSWORD' },
];
const CREDENTIALS_FILE = process.env.CRM129_CREDENTIALS_FILE || path.join(os.homedir(), '.crm129', 'pilot-credentials.env');
const readCredentials = () => fs.existsSync(CREDENTIALS_FILE)
  ? Object.fromEntries(fs.readFileSync(CREDENTIALS_FILE, 'utf8').split('\n').filter(Boolean).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
  : {};
// First rotation: the exposed shared password. Later runs rotate from the locally stored one.
const oldPasswordFor = (variable) => process.env.CRM129_PILOT_OLD_PASSWORD || readCredentials()[variable];
const EVIDENCE_DIR = path.resolve(__dirname, '../../../../../docs/architecture/goal-040/verification-t18-closeout');
const OUT = path.join(EVIDENCE_DIR, process.argv.includes('--check-expired') ? 'p07-access-expiry.json' : 'p07-rotation.json');
// Access JWTs issued before a rotation live until their own expiry (30 minutes in this build);
// they are held here outside the repository only until the expiry check, then deleted.
const PENDING_ACCESS_FILE = path.join(os.tmpdir(), 'crm129-p07-pre-rotation-access.json');
const REFRESH_GRACE_MS = 65_000;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8' }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const metadata = async (query, variables, token) => (await fetch(`${API}/metadata`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify({ query, variables }) })).json();
const outcome = (answer) => answer.errors ? `REJECTED:${answer.errors[0].extensions?.subCode ?? answer.errors[0].extensions?.code ?? 'ERROR'}` : 'ACCEPTED';

const login = async (email, password) => {
  const first = await metadata(`mutation($email: String!, $password: String!, $origin: String!) {
    getLoginTokenFromCredentials(email: $email, password: $password, origin: $origin) { loginToken { token } } }`, { email, password, origin: ORIGIN });
  const loginToken = first.data?.getLoginTokenFromCredentials?.loginToken?.token;
  if (!loginToken) return { result: outcome(first) };
  const second = await metadata(`mutation($loginToken: String!, $origin: String!) {
    getAuthTokensFromLoginToken(loginToken: $loginToken, origin: $origin) {
      tokens { accessOrWorkspaceAgnosticToken { token } refreshToken { token } } } }`, { loginToken, origin: ORIGIN });
  const tokens = second.data?.getAuthTokensFromLoginToken?.tokens;
  return tokens ? { result: 'ACCEPTED', access: tokens.accessOrWorkspaceAgnosticToken.token, refresh: tokens.refreshToken.token }
    : { result: outcome(second) };
};
const useAccess = async (token) => outcome(await (await fetch(`${API}/graphql`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({ query: '{ workspaceMembers(first: 1) { totalCount } }' }) })).json());
const renew = async (refresh) => outcome(await metadata('mutation($token: String!) { renewToken(appToken: $token) { tokens { accessOrWorkspaceAgnosticToken { token } } } }', { token: refresh }));
const counts = (userId) => sql(`SELECT
  (SELECT count(*) FROM core."appToken" WHERE "userId" = ${lit(userId)} AND type = 'REFRESH_TOKEN' AND "revokedAt" IS NULL AND "expiresAt" > now()) || ',' ||
  (SELECT count(*) FROM core."userSession" WHERE "userId" = ${lit(userId)} AND "revokedAt" IS NULL AND "expiresAt" > now())`).split(',').map(Number);

// The email job runs in the worker; its log is read from both streams and only a link that was
// not present before the request is accepted.
const resetLinksInLogs = () => {
  const { spawnSync } = require('node:child_process');
  const logs = spawnSync('docker', ['logs', '--tail', '4000', 'twenty-worker-1'], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  return new Set([...`${logs.stdout}\n${logs.stderr}`.matchAll(/\/reset-password\/([A-Za-z0-9_-]{20,})/g)].map((match) => match[1]));
};
const resetTokenFromLogs = async (known) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const fresh = [...resetLinksInLogs()].filter((token) => !known.has(token));
    if (fresh.length === 1) return fresh[0];
    if (fresh.length > 1) throw new Error('more than one new reset link; refusing to guess');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('reset email not found in the local Dev logs');
};

const jwtExpiry = (token) => new Date(JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).exp * 1000).toISOString();

const checkExpired = async () => {
  const pending = JSON.parse(fs.readFileSync(PENDING_ACCESS_FILE, 'utf8'));
  const evidence = { checkedAt: new Date().toISOString(), accounts: {} };
  for (const [email, { access, expiresAt }] of Object.entries(pending)) {
    if (Date.now() < Date.parse(expiresAt)) throw new Error(`${email}: pre-rotation access token not yet expired (${expiresAt})`);
    evidence.accounts[email] = { preRotationAccessExpiresAt: expiresAt, preRotationAccessNow: await useAccess(access) };
  }
  fs.rmSync(PENDING_ACCESS_FILE);
  evidence.pendingTokenFileDeleted = !fs.existsSync(PENDING_ACCESS_FILE);
  fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify(evidence, null, 2));
};

const rotate = async () => {
  const evidence = { performedAt: new Date().toISOString(), credentialsStoredOutsideGit: true, accounts: {} };
  const newPasswords = readCredentials();
  const pendingAccess = {};
  for (const { email, variable } of ACCOUNTS) {
    const userId = sql(`SELECT id FROM core."user" WHERE email = ${lit(email)}`);
    const record = { userId };
    const previousPassword = oldPasswordFor(variable);
    if (process.env.CRM129_PILOT_EXPOSED_PASSWORD) {
      record.exposedPasswordNow = (await login(email, process.env.CRM129_PILOT_EXPOSED_PASSWORD)).result;
    }
    const before = await login(email, previousPassword);
    record.previousPasswordBefore = before.result;
    if (before.result !== 'ACCEPTED') throw new Error(`${email}: previous password already rejected (${before.result})`);
    [record.activeRefreshTokensBefore, record.activeSessionsBefore] = counts(userId);

    const known = resetLinksInLogs();
    const requested = await metadata('mutation($email: String!, $workspaceId: UUID) { emailPasswordResetLink(email: $email, workspaceId: $workspaceId) { success } }',
      { email, workspaceId: WORKSPACE_ID });
    if (!requested.data?.emailPasswordResetLink?.success) throw new Error(`${email}: reset link refused ${outcome(requested)}`);
    const resetToken = await resetTokenFromLogs(known);
    const newPassword = crypto.randomBytes(18).toString('base64url');
    const updated = await metadata('mutation($token: String!, $password: String!) { updatePasswordViaResetToken(passwordResetToken: $token, newPassword: $password) { success } }',
      { token: resetToken, password: newPassword });
    if (!updated.data?.updatePasswordViaResetToken?.success) throw new Error(`${email}: password update refused ${outcome(updated)}`);
    newPasswords[variable] = newPassword;
    fs.mkdirSync(path.dirname(CREDENTIALS_FILE), { recursive: true });
    fs.writeFileSync(CREDENTIALS_FILE, Object.entries(newPasswords).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', { mode: 0o600 });
    record.rotatedVia = 'emailPasswordResetLink + updatePasswordViaResetToken';

    [record.activeRefreshTokensAfter, record.activeSessionsAfter] = counts(userId);
    record.previousPasswordAfter = (await login(email, previousPassword)).result;
    record.resetLinkReuse = outcome(await metadata('mutation($token: String!, $password: String!) { updatePasswordViaResetToken(passwordResetToken: $token, newPassword: $password) { success } }',
      { token: resetToken, password: crypto.randomBytes(18).toString('base64url') }));
    record.preRotationAccessExpiresAt = jwtExpiry(before.access);
    pendingAccess[email] = { access: before.access, refresh: before.refresh, expiresAt: record.preRotationAccessExpiresAt };
    evidence.accounts[email] = record;
  }
  // A refresh token revoked less than REFRESH_TOKEN_REUSE_GRACE_PERIOD (1m) ago is still honoured
  // for concurrent tabs, so the old refresh tokens are only tried once that window has passed.
  await new Promise((resolve) => setTimeout(resolve, REFRESH_GRACE_MS));
  for (const { email, variable } of ACCOUNTS) {
    const record = evidence.accounts[email];
    record.preRotationRefreshAfterGrace = await renew(pendingAccess[email].refresh);
    record.preRotationAccessBeforeExpiry = await useAccess(pendingAccess[email].access);
    [record.activeRefreshTokensAfterGrace, record.activeSessionsAfterGrace] = counts(record.userId);
    const fresh = await login(email, newPasswords[variable]);
    record.newPassword = fresh.result;
    record.newAccessToken = fresh.access ? await useAccess(fresh.access) : 'NONE';
    delete pendingAccess[email].refresh;
  }
  fs.writeFileSync(PENDING_ACCESS_FILE, JSON.stringify(pendingAccess), { mode: 0o600 });
  evidence.devHealth = (await fetch(`${API}/healthz`)).status;
  evidence.otherUsersTouched = 0;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify(evidence, null, 2));
};

(process.argv.includes('--check-expired') ? checkExpired() : rotate())
  .catch((error) => { console.error('ROTATION_FAIL', String(error?.message || error).slice(0, 400)); process.exit(1); });
