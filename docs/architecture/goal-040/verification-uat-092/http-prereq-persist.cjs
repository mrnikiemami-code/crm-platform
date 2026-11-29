const fs = require('node:fs');
const os = require('os');
const path = require('node:path');

const cfg = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = cfg.remotes['dev-crm129'];
const apiBase = String(remote.apiUrl).replace(/\/$/, '');
const ORIGIN = 'http://glorious-aqua-whale.localhost:3002';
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

const signIn = async (email, password) => {
  const session = await gql(
    'metadata',
    null,
    `mutation($email:String!,$password:String!){signIn(email:$email,password:$password){availableWorkspaces{availableWorkspacesForSignIn{loginToken id}}}}`,
    { email, password },
  );
  const entry =
    session?.data?.signIn?.availableWorkspaces?.availableWorkspacesForSignIn?.find(
      (row) => row.id === 'afc7afb6-94ef-4142-872b-52a81b3e91dd',
    ) ??
    session?.data?.signIn?.availableWorkspaces?.availableWorkspacesForSignIn?.[0];
  if (!entry?.loginToken) {
    throw new Error(`signIn failed: ${JSON.stringify(session).slice(0, 500)}`);
  }
  const exchange = await gql(
    'metadata',
    null,
    `mutation($loginToken:String!,$origin:String!){getAuthTokensFromLoginToken(loginToken:$loginToken,origin:$origin){tokens{accessOrWorkspaceAgnosticToken{token}}}}`,
    { loginToken: entry.loginToken, origin: ORIGIN },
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

const summarize = (label, res) => ({
  label,
  status: res.status,
  success: res.body?.success,
  message: res.body?.message,
  defaults: (res.body?.policies ?? res.body?.currencies ?? res.body?.units ?? res.body?.rules ?? [])
    .filter((row) => row.isDefault === true)
    .map((row) => ({ id: row.recordId ?? row.id, name: row.name })),
  count:
    res.body?.policies?.length ??
    res.body?.currencies?.length ??
    res.body?.units?.length ??
    res.body?.rules?.length ??
    null,
});

(async () => {
  const token = await signIn('pilot.a@local.test', 'PilotPass123!');
  console.log(JSON.stringify({ auth: 'ok', origin: ORIGIN }));

  const listsBefore = {};
  for (const action of [
    'tax-policy-list',
    'quotation-currency-list',
    'quotation-unit-list',
    'rounding-rule-list',
  ]) {
    listsBefore[action] = summarize(action, await rest(token, { action }));
  }
  console.log(JSON.stringify({ listsBefore }, null, 2));

  const unitName = `UAT092-UNIT-${stamp}`;
  const unitCreate = await rest(token, {
    action: 'quotation-unit-create',
    name: unitName,
    accountingCode: `U${stamp.slice(-5)}`,
  });
  console.log(JSON.stringify({ unitCreate: summarize('unit-create', unitCreate) }));

  const unitList = await rest(token, { action: 'quotation-unit-list' });
  const createdUnit = (unitList.body?.units ?? []).find(
    (row) => row.name === unitName,
  );
  console.log(
    JSON.stringify({
      unitPersisted: Boolean(createdUnit?.recordId || createdUnit?.id),
      unit: createdUnit
        ? {
            id: createdUnit.recordId ?? createdUnit.id,
            name: createdUnit.name,
            accountingCode: createdUnit.accountingCode,
          }
        : null,
    }),
  );

  const taxList = await rest(token, { action: 'tax-policy-list' });
  const policies = taxList.body?.policies ?? [];
  const nonDefault = policies.find((row) => row.isDefault !== true && row.isActive !== false);
  const currentDefault = policies.find((row) => row.isDefault === true);
  if (!nonDefault) {
    console.log(JSON.stringify({ taxSetDefault: 'SKIP_NO_NON_DEFAULT' }));
  } else {
    const setDefault = await rest(token, {
      action: 'tax-policy-set-default',
      recordId: nonDefault.recordId,
    });
    const after = await rest(token, { action: 'tax-policy-list' });
    const defaults = (after.body?.policies ?? []).filter((row) => row.isDefault === true);
    console.log(
      JSON.stringify({
        taxSetDefault: {
          requested: nonDefault.recordId,
          previousDefault: currentDefault?.recordId ?? null,
          responseSuccess: setDefault.body?.success === true,
          responseDefaults: (setDefault.body?.policies ?? [])
            .filter((row) => row.isDefault === true)
            .map((row) => row.recordId),
          reloadDefaults: defaults.map((row) => row.recordId),
          uniqueActiveRequested:
            defaults.length === 1 && defaults[0].recordId === nonDefault.recordId,
        },
      }),
    );
    // restore previous default when possible
    if (currentDefault?.recordId) {
      await rest(token, {
        action: 'tax-policy-set-default',
        recordId: currentDefault.recordId,
      });
    }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
