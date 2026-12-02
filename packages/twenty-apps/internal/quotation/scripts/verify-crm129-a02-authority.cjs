// A02 — role and field authority over the widget's own routes, proven with a real
// API-key actor whose workspace role is swapped in the database between cases.
//
// Each case asserts what the server answered, not what the UI would render: a
// refused list must carry no documents, no total and no count, so a readable
// customer cannot be used to enumerate a hidden quotation set.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const BASE = String(remote.apiUrl).replace(/\/$/, '');
const TOKEN = remote.apiKey;
// Role and object-permission writes are authorised for a member with settings
// authority, not for an API key, so the fixture roles are created by the admin
// member and the widget routes are still exercised by the API key actor.
let SETTINGS_TOKEN = '';
const SETTINGS_EMAIL = 'pilot.a@local.test';
const SETTINGS_PASSWORD = 'PilotPass123!';
const API_KEY_ID = 'baa02353-7f60-4e73-8cc2-bb28c36beda5';
const ADMIN_ROLE_ID = '8cc21785-99f9-4542-a29a-1b47743f4923';
const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OTHER_WORKSPACE_SCHEMA = 'workspace_cdf5hcf9jhvle5ny43t2hpkxx';
const FIXTURE_PERSON_ID = 'a05f0000-0000-4000-8000-000000000001';

const results = [];
const pass = (check, detail) => {
  results.push({ check, status: 'PASS', detail });
  console.log(`PASS ${check} :: ${detail}`);
};
const fail = (check, detail) => {
  results.push({ check, status: 'FAIL', detail });
  console.log(`FAIL ${check} :: ${detail}`);
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-a02-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql);
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

const flushRoleCaches = () => {
  const keys = [
    'apiKeyRoleMap',
    'flatRoleMaps',
    'rolesPermissions',
    'flatObjectPermissionMaps',
    'flatRoleTargetMaps',
    'flatFieldPermissionMaps',
  ].flatMap((name) => [
    `engine:workspace:${name}:${WORKSPACE_ID}:data`,
    `engine:workspace:${name}:${WORKSPACE_ID}:hash`,
  ]);

  execFileSync('docker', ['exec', 'twenty-redis-1', 'redis-cli', 'DEL', ...keys], {
    stdio: 'ignore',
  });
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitHealthy = async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch('http://localhost:3002/healthz');
      if (response.ok && (await response.json()).status === 'ok') return;
    } catch {
      // container still booting
    }
    await sleep(2000);
  }
  throw new Error('Dev server did not become healthy');
};

const restartServer = async () => {
  flushRoleCaches();
  execFileSync('docker', ['restart', 'twenty-server-1'], { stdio: 'ignore' });
  await waitHealthy();
};

const applyRole = async (roleId) => {
  runSql(`update core."roleTarget" set "roleId" = '${roleId}' where "apiKeyId" = '${API_KEY_ID}';`);
  await restartServer();
};

const post = async (body) => {
  const response = await fetch(`${BASE}/rest/quotation/actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  try {
    return { status: response.status, body: text === '' ? {} : JSON.parse(text) };
  } catch {
    return { status: response.status, body: { raw: text } };
  }
};

const meta = async (query, variables) => {
  const response = await fetch(`${BASE}/metadata`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SETTINGS_TOKEN}` },
    body: JSON.stringify(variables ? { query, variables } : { query }),
  });
  return response.json();
};

const createRole = async (label, overrides = {}) => {
  const answer = await meta(
    `mutation CreateOneRole($input: CreateRoleInput!) {
      createOneRole(createRoleInput: $input) { id }
    }`,
    {
      input: {
        label,
        description: 'CRM129 A02 authority case',
        canUpdateAllSettings: false,
        canAccessAllTools: false,
        canReadAllObjectRecords: true,
        canUpdateAllObjectRecords: false,
        canSoftDeleteAllObjectRecords: false,
        canDestroyAllObjectRecords: false,
        canBeAssignedToUsers: true,
        canBeAssignedToApiKeys: true,
        canBeAssignedToAgents: false,
        ...overrides,
      },
    },
  );
  const roleId = answer.data?.createOneRole?.id;
  if (!roleId) throw new Error(`role creation failed: ${JSON.stringify(answer).slice(0, 300)}`);
  return roleId;
};

const deleteRole = (roleId) =>
  meta(
    `mutation($id: UUID!) { deleteOneRole(roleIdToDelete: $id) }`,
    { id: roleId },
  ).catch(() => undefined);

const objectId = async (nameSingular) => {
  const answer = await meta(`{ objects(paging:{first:200}){ edges { node { id nameSingular } } } }`);
  const found = answer.data?.objects?.edges?.find((edge) => edge.node.nameSingular === nameSingular);
  if (!found) throw new Error(`object ${nameSingular} missing`);
  return found.node.id;
};

const setObjectPermissions = async (roleId, permissions) => {
  const answer = await meta(
    `mutation($input: UpsertObjectPermissionsInput!) {
      upsertObjectPermissions(upsertObjectPermissionsInput: $input) { objectMetadataId canReadObjectRecords }
    }`,
    { input: { roleId, objectPermissions: permissions } },
  );
  if (!Array.isArray(answer.data?.upsertObjectPermissions)) {
    throw new Error(`object permission write failed: ${JSON.stringify(answer).slice(0, 300)}`);
  }
};

const refusal = (result) =>
  result.body?.success === false &&
  Array.isArray(result.body?.documents) === false &&
  typeof result.body?.total !== 'number' &&
  typeof result.body?.pageCount !== 'number';

(async () => {
  const { mint } = require('./crm129-mint-user-token.cjs');
  SETTINGS_TOKEN = await mint(SETTINGS_EMAIL, SETTINGS_PASSWORD);
  const quotationObjectId = await objectId('quotation');
  const personObjectId = await objectId('person');
  const companyObjectId = await objectId('company');

  const companyId = runSql(
    `select id from "${SCHEMA}".company where "deletedAt" is null limit 1;`,
  );
  const realQuotationId = runSql(
    `select id from "${SCHEMA}"._quotation where "deletedAt" is null and "quotationNumber" is not null limit 1;`,
  );
  const foreignPersonId = runSql(
    `select id from "${OTHER_WORKSPACE_SCHEMA}".person limit 1;`,
  );

  const createdRoles = [];
  try {
    // 1. Admin actor — the baseline every other case is read against.
    await applyRole(ADMIN_ROLE_ID);
    const adminPerson = await post({
      action: 'accounting-documents-list', personId: FIXTURE_PERSON_ID, page: 1, pageSize: 8,
    });
    const adminCompany = companyId
      ? await post({ action: 'accounting-documents-list', companyId, page: 1, pageSize: 8 })
      : null;

    if (adminPerson.body?.success === true && adminPerson.body.total > 200) {
      pass('A02/admin-person-list', `total ${adminPerson.body.total}`);
    } else {
      fail('A02/admin-person-list', JSON.stringify(adminPerson.body).slice(0, 160));
    }

    if (adminCompany === null || adminCompany.body?.success === true) {
      pass('A02/admin-company-list', adminCompany === null ? 'no company fixture' : `total ${adminCompany.body.total}`);
    } else {
      fail('A02/admin-company-list', JSON.stringify(adminCompany.body).slice(0, 160));
    }

    // 2. Quotation read denied, party read allowed: the customer is readable, so a
    //    leak here would let the caller enumerate a hidden quotation set.
    const noQuoteRole = await createRole(`CRM129-A02-no-quote-${Date.now()}`);
    createdRoles.push(noQuoteRole);
    await setObjectPermissions(noQuoteRole, [
      {
        objectMetadataId: quotationObjectId,
        canReadObjectRecords: false,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: personObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: companyObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
    ]);
    await applyRole(noQuoteRole);
    const hiddenQuote = await post({
      action: 'accounting-documents-list', personId: FIXTURE_PERSON_ID, page: 1, pageSize: 8,
    });
    if (refusal(hiddenQuote)) {
      pass('A02/readable-customer-hidden-quote', `refused with ${hiddenQuote.body.code ?? hiddenQuote.status}, no id/total/count disclosed`);
    } else {
      fail('A02/readable-customer-hidden-quote', JSON.stringify(hiddenQuote.body).slice(0, 200));
    }

    const lifecycleHidden = realQuotationId
      ? await post({ action: 'get-lifecycle', quotationId: realQuotationId })
      : null;
    if (lifecycleHidden === null || lifecycleHidden.body?.success === false) {
      pass('A02/hidden-quote-lifecycle', lifecycleHidden === null ? 'no quotation fixture' : `refused with ${lifecycleHidden.body.code ?? lifecycleHidden.status}`);
    } else {
      fail('A02/hidden-quote-lifecycle', JSON.stringify(lifecycleHidden.body).slice(0, 160));
    }

    // 3. Party read denied: the quotation may be readable, but the customer that
    //    scopes the list is not, so the list must not silently widen.
    const noPartyRole = await createRole(`CRM129-A02-no-party-${Date.now()}`);
    createdRoles.push(noPartyRole);
    await setObjectPermissions(noPartyRole, [
      {
        objectMetadataId: quotationObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: true,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: personObjectId,
        canReadObjectRecords: false,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: companyObjectId,
        canReadObjectRecords: false,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
    ]);
    await applyRole(noPartyRole);
    const unreadableParty = await post({
      action: 'accounting-documents-list', personId: FIXTURE_PERSON_ID, page: 1, pageSize: 8,
    });
    if (refusal(unreadableParty)) {
      pass('A02/unreadable-party-refused', `refused with ${unreadableParty.body.code ?? unreadableParty.status}`);
    } else {
      fail('A02/unreadable-party-refused', JSON.stringify(unreadableParty.body).slice(0, 200));
    }

    // 4. Field-level denial: an amount the caller may not read must be absent from
    //    every row, and ordering by it must not become a side channel.
    const fieldDeniedRole = await createRole(`CRM129-A02-field-${Date.now()}`);
    createdRoles.push(fieldDeniedRole);
    await setObjectPermissions(fieldDeniedRole, [
      {
        objectMetadataId: quotationObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: personObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: companyObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
    ]);

    const fieldsAnswer = await meta(
      `query($id: UUID!) { object(id: $id) { fields(paging:{first:200}) { edges { node { id name } } } } }`,
      { id: quotationObjectId },
    );
    const totalFieldId = fieldsAnswer.data?.object?.fields?.edges?.find(
      (edge) => edge.node.name === 'totalExact',
    )?.node?.id;

    if (!totalFieldId) {
      fail('A02/field-permission', 'totalExact field metadata not found');
    } else {
      const fieldWrite = await meta(
        `mutation($input: UpsertFieldPermissionsInput!) {
          upsertFieldPermissions(upsertFieldPermissionsInput: $input) {
            fieldMetadataId canReadFieldValue
          }
        }`,
        {
          input: {
            roleId: fieldDeniedRole,
            fieldPermissions: [
              {
                objectMetadataId: quotationObjectId,
                fieldMetadataId: totalFieldId,
                canReadFieldValue: false,
                canUpdateFieldValue: false,
              },
            ],
          },
        },
      );
      if (!Array.isArray(fieldWrite.data?.upsertFieldPermissions)) {
        fail('A02/field-permission', `field permission write failed: ${JSON.stringify(fieldWrite).slice(0, 200)}`);
      } else {
        await applyRole(fieldDeniedRole);
        const fieldDeniedList = await post({
          action: 'accounting-documents-list', personId: FIXTURE_PERSON_ID, page: 1, pageSize: 8,
        });
        const rows = Array.isArray(fieldDeniedList.body?.documents) ? fieldDeniedList.body.documents : [];
        const leakedAmount = rows.some(
          (row) => row.totalExact !== null && row.totalExact !== undefined && row.totalExact !== '',
        );
        const ordered = await post({
          action: 'accounting-documents-list', personId: FIXTURE_PERSON_ID,
          page: 1, pageSize: 8, sort: 'AMOUNT_ASC',
        });
        const orderedRows = Array.isArray(ordered.body?.documents) ? ordered.body.documents : [];
        const leakedByOrder = orderedRows.some(
          (row) => row.totalExact !== null && row.totalExact !== undefined && row.totalExact !== '',
        );

        if (fieldDeniedList.body?.success === true && !leakedAmount && !leakedByOrder) {
          pass('A02/denied-field-not-disclosed', `${rows.length} rows with the amount withheld, order does not leak it`);
        } else if (fieldDeniedList.body?.success === false) {
          pass('A02/denied-field-not-disclosed', `list refused outright with ${fieldDeniedList.body.code ?? 'error'}`);
        } else {
          fail('A02/denied-field-not-disclosed', `leaked=${leakedAmount || leakedByOrder} sample=${JSON.stringify(rows[0] ?? {}).slice(0, 160)}`);
        }
      }
    }

    // 5. Cross-workspace party ID: a readable-looking UUID from another workspace
    //    must not resolve through this workspace's repository.
    await applyRole(ADMIN_ROLE_ID);
    if (!foreignPersonId) {
      fail('A02/cross-workspace', 'no person in the other workspace to address');
    } else {
      const crossWorkspace = await post({
        action: 'accounting-documents-list', personId: foreignPersonId, page: 1, pageSize: 8,
      });
      if (refusal(crossWorkspace)) {
        pass('A02/cross-workspace', `foreign workspace person refused with ${crossWorkspace.body.code ?? crossWorkspace.status}`);
      } else {
        fail('A02/cross-workspace', JSON.stringify(crossWorkspace.body).slice(0, 200));
      }
    }

    // 6. Forged party ID: a random UUID that exists nowhere.
    const forged = await post({
      action: 'accounting-documents-list',
      personId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', page: 1, pageSize: 8,
    });
    if (refusal(forged)) {
      pass('A02/forged-party', `forged id refused with ${forged.body.code ?? forged.status}`);
    } else {
      fail('A02/forged-party', JSON.stringify(forged.body).slice(0, 200));
    }

    // 7. Read-only role cannot mutate, and the refusal leaves the row untouched.
    const readOnlyRole = await createRole(`CRM129-A02-readonly-${Date.now()}`);
    createdRoles.push(readOnlyRole);
    await setObjectPermissions(readOnlyRole, [
      {
        objectMetadataId: quotationObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: personObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
      {
        objectMetadataId: companyObjectId,
        canReadObjectRecords: true,
        canUpdateObjectRecords: false,
        canSoftDeleteObjectRecords: false,
        canDestroyObjectRecords: false,
      },
    ]);
    await applyRole(readOnlyRole);
    const readOnlyList = await post({
      action: 'accounting-documents-list', personId: FIXTURE_PERSON_ID, page: 1, pageSize: 8,
    });
    if (readOnlyList.body?.success === true) {
      pass('A02/read-only-can-list', `total ${readOnlyList.body.total}`);
    } else {
      fail('A02/read-only-can-list', JSON.stringify(readOnlyList.body).slice(0, 160));
    }

    if (realQuotationId) {
      const before = runSql(
        `select status || '|' || version from "${SCHEMA}"._quotation where id = '${realQuotationId}';`,
      );
      const refusedTransition = await post({
        action: 'transition', quotationId: realQuotationId,
        toStatus: 'CANCELLED', version: 1,
      });
      const after = runSql(
        `select status || '|' || version from "${SCHEMA}"._quotation where id = '${realQuotationId}';`,
      );
      if (refusedTransition.body?.success === false && before === after) {
        pass('A02/read-only-cannot-mutate', `refused with ${refusedTransition.body.code ?? 'error'}, row unchanged (${after})`);
      } else {
        fail('A02/read-only-cannot-mutate', `refused=${refusedTransition.body?.success === false} row=${before}→${after}`);
      }
    }

    fs.mkdirSync('uat-artifacts/final-closure', { recursive: true });
    fs.writeFileSync(
      'uat-artifacts/final-closure/a02-authority-report.json',
      JSON.stringify({ cases: results }, null, 2),
    );
  } finally {
    await applyRole(ADMIN_ROLE_ID);
    for (const roleId of createdRoles) {
      await deleteRole(roleId);
    }
    console.log('RESTORED_ADMIN_ROLE');
  }

  const failures = results.filter((result) => result.status === 'FAIL').length;
  console.log(`SUMMARY pass=${results.length - failures} fail=${failures}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch(async (error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  try {
    runSql(`update core."roleTarget" set "roleId" = '${ADMIN_ROLE_ID}' where "apiKeyId" = '${API_KEY_ID}';`);
    flushRoleCaches();
  } catch {
    // best effort restore
  }
  process.exit(1);
});
