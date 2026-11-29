const fs = require('node:fs');
const os = require('os');
const path = require('node:path');

const cfg = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = cfg.remotes['dev-crm129'];
const apiBase = String(remote.apiUrl).replace(/\/$/, '');

const gql = async (endpoint, token, query, variables) => {
  const response = await fetch(`${apiBase}/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
};

const rest = async (token, body) => {
  const response = await fetch(`${apiBase}/rest/quotation/actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    return { status: response.status, body: { raw: text.slice(0, 400) } };
  }
};

const signIn = async (email, password) => {
  const session = await gql(
    'metadata',
    null,
    `mutation($email:String!,$password:String!){signIn(email:$email,password:$password){availableWorkspaces{availableWorkspacesForSignIn{loginToken id}}}}`,
    { email, password },
  );
  const loginToken =
    session?.data?.signIn?.availableWorkspaces?.availableWorkspacesForSignIn?.[0]
      ?.loginToken;
  if (!loginToken) {
    throw new Error(`signIn failed: ${JSON.stringify(session).slice(0, 500)}`);
  }
  const exchange = await gql(
    'metadata',
    null,
    `mutation($loginToken:String!,$origin:String!){getAuthTokensFromLoginToken(loginToken:$loginToken,origin:$origin){tokens{accessOrWorkspaceAgnosticToken{token}}}}`,
    { loginToken, origin: apiBase },
  );
  const token =
    exchange?.data?.getAuthTokensFromLoginToken?.tokens
      ?.accessOrWorkspaceAgnosticToken?.token;
  if (!token) {
    throw new Error(
      `exchange failed: ${JSON.stringify(exchange).slice(0, 800)}`,
    );
  }
  return token;
};

(async () => {
  console.log(
    JSON.stringify({
      apiBase,
      hasApiKey: Boolean(remote.apiKey),
    }),
  );

  const apiKeyResult = await rest(remote.apiKey, { action: 'tax-policy-list' });
  console.log(
    JSON.stringify({
      via: 'apiKey',
      status: apiKeyResult.status,
      success: apiKeyResult.body?.success,
      message: apiKeyResult.body?.message,
      count: apiKeyResult.body?.policies?.length,
    }),
  );

  let userToken = null;
  try {
    userToken = await signIn('pilot.a@local.test', 'PilotPass123!');
    console.log(JSON.stringify({ via: 'user', ok: true }));
  } catch (error) {
    console.log(
      JSON.stringify({ via: 'user', ok: false, error: String(error.message) }),
    );
  }

  if (userToken) {
    for (const action of [
      'tax-policy-list',
      'quotation-currency-list',
      'quotation-unit-list',
      'rounding-rule-list',
    ]) {
      const res = await rest(userToken, { action });
      console.log(
        JSON.stringify({
          action,
          status: res.status,
          success: res.body?.success,
          message: res.body?.message,
          count:
            res.body?.policies?.length ??
            res.body?.currencies?.length ??
            res.body?.units?.length ??
            res.body?.rules?.length ??
            null,
        }),
      );
    }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
