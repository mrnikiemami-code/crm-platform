// Mints a real workspace-member access token for the Dev workspace.
// Metadata settings mutations (roles, object permissions) are authorised for a
// member; an API key is not a settings actor, so A02 cannot create its own roles
// when it authenticates with one.
const fetch = (...args) => globalThis.fetch(...args);

const BASE = 'http://localhost:3002';
const ORIGIN = BASE;

const graphql = async (query, variables) => {
  const response = await fetch(`${BASE}/metadata`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(variables ? { query, variables } : { query }),
  });
  return response.json();
};

const mint = async (email, password) => {
  const login = await graphql(
    `mutation($email: String!, $password: String!, $origin: String!) {
      getLoginTokenFromCredentials(
        email: $email, password: $password, origin: $origin
      ) { loginToken { token } }
    }`,
    { email, password, origin: ORIGIN },
  );
  const loginToken = login.data?.getLoginTokenFromCredentials?.loginToken?.token;
  if (!loginToken) throw new Error(`login failed: ${JSON.stringify(login).slice(0, 300)}`);

  const tokens = await graphql(
    `mutation($loginToken: String!, $origin: String!) {
      getAuthTokensFromLoginToken(loginToken: $loginToken, origin: $origin) {
        tokens {
          accessOrWorkspaceAgnosticToken { token }
          refreshToken { token }
        }
      }
    }`,
    { loginToken, origin: ORIGIN },
  );
  const accessToken =
    tokens.data?.getAuthTokensFromLoginToken?.tokens
      ?.accessOrWorkspaceAgnosticToken?.token;
  if (!accessToken) throw new Error(`token exchange failed: ${JSON.stringify(tokens).slice(0, 400)}`);
  return accessToken;
};

module.exports = { mint, BASE, ORIGIN };

if (require.main === module) {
  mint(process.argv[2] ?? 'pilot.b@local.test', process.argv[3] ?? process.env.CRM129_PILOT_B_PASSWORD)
    .then((token) => console.log(token))
    .catch((error) => {
      console.error('MINT_FAIL', String(error).slice(0, 500));
      process.exit(1);
    });
}
