const fs = require('node:fs');
const os = require('os');
const path = require('node:path');

const cfg = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const apiBase = String(cfg.remotes['dev-crm129'].apiUrl).replace(/\/$/, '');
const ORIGIN = 'http://glorious-aqua-whale.localhost:3002';
const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const stamp = Date.now().toString(36);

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

const signIn = async () => {
  const session = await gql(
    'metadata',
    null,
    `mutation($email:String!,$password:String!){signIn(email:$email,password:$password){availableWorkspaces{availableWorkspacesForSignIn{loginToken id}}}}`,
    { email: 'pilot.a@local.test', password: 'PilotPass123!' },
  );
  const entry =
    session?.data?.signIn?.availableWorkspaces?.availableWorkspacesForSignIn?.find(
      (row) => row.id === WORKSPACE_ID,
    );
  const exchange = await gql(
    'metadata',
    null,
    `mutation($loginToken:String!,$origin:String!){getAuthTokensFromLoginToken(loginToken:$loginToken,origin:$origin){tokens{accessOrWorkspaceAgnosticToken{token}}}}`,
    { loginToken: entry.loginToken, origin: ORIGIN },
  );
  return exchange.data.getAuthTokensFromLoginToken.tokens
    .accessOrWorkspaceAgnosticToken.token;
};

(async () => {
  const token = await signIn();
  const unitName = `UAT092-UNIT-${stamp}`;
  const code = `0${stamp.slice(-4)}`;
  const create = await rest(token, {
    action: 'quotation-unit-save',
    name: unitName,
    accountingCodeText: code,
    isActive: true,
  });
  const list = await rest(token, { action: 'quotation-unit-list' });
  const created = (list.body.units || []).find((unit) => unit.name === unitName);
  console.log(
    JSON.stringify(
      {
        createSuccess: create.body.success,
        createMessage: create.body.message,
        listCount: (list.body.units || []).length,
        created: created
          ? {
              id: created.recordId,
              name: created.name,
              accountingCode: created.accountingCode,
            }
          : null,
      },
      null,
      2,
    ),
  );

  const roundList = await rest(token, { action: 'rounding-rule-list' });
  const nonDef = (roundList.body.rules || []).find(
    (row) => !row.isDefault && row.isActive !== false,
  );
  const prev = (roundList.body.rules || []).find((row) => row.isDefault);
  if (nonDef) {
    const setDef = await rest(token, {
      action: 'rounding-rule-set-default',
      recordId: nonDef.recordId,
    });
    const after = await rest(token, { action: 'rounding-rule-list' });
    const defs = (after.body.rules || [])
      .filter((row) => row.isDefault)
      .map((row) => row.recordId);
    console.log(
      JSON.stringify({
        roundingSetDefault: {
          requested: nonDef.recordId,
          responseSuccess: setDef.body.success === true,
          ok: defs.length === 1 && defs[0] === nonDef.recordId,
          defs,
        },
      }),
    );
    if (prev) {
      await rest(token, {
        action: 'rounding-rule-set-default',
        recordId: prev.recordId,
      });
    }
  }

  const curList = await rest(token, { action: 'quotation-currency-list' });
  console.log(
    JSON.stringify({
      currencies: (curList.body.currencies || []).map((row) => ({
        id: row.recordId,
        name: row.name,
        isDefault: row.isDefault,
        isActive: row.isActive,
      })),
    }),
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
