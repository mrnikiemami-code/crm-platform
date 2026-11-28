// Real auth probe: metadata sign-in + login-token exchange against Dev :3002.
const BASE = 'http://localhost:3002';
const EMAIL = 'pilot.b@local.test';
const PASSWORD = 'PilotPass123!';

const gql = async (endpoint, query, variables) => {
  const response = await fetch(`${BASE}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    redirect: 'manual',
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text };
};

(async () => {
  const signIn = await gql(
    'metadata',
    `mutation($email:String!,$password:String!){signIn(email:$email,password:$password){availableWorkspaces{availableWorkspacesForSignIn{loginToken}}}}`,
    { email: EMAIL, password: PASSWORD },
  );
  console.log('signIn status', signIn.status);
  console.log('signIn body', signIn.text.slice(0, 1500));
  let parsed;
  try { parsed = JSON.parse(signIn.text); } catch { process.exit(1); }
  const loginToken = parsed?.data?.signIn?.availableWorkspaces?.availableWorkspacesForSignIn?.[0]?.loginToken;
  console.log('loginToken?', Boolean(loginToken));
  if (!loginToken) return;
  const exchange = await gql(
    'metadata',
    `mutation($loginToken:String!,$origin:String!){getAuthTokensFromLoginToken(loginToken:$loginToken,origin:$origin){tokens{accessOrWorkspaceAgnosticToken{token expiresAt} refreshToken{token expiresAt}}}}`,
    { loginToken, origin: BASE },
  );
  console.log('exchange status', exchange.status);
  console.log('set-cookie', JSON.stringify(exchange.headers.getSetCookie?.() ?? []));
  console.log('exchange body', exchange.text.slice(0, 1200));
})().catch((error) => { console.error('AUTH_PROBE_FAIL', error); process.exit(1); });
