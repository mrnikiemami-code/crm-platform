#!/usr/bin/env node
// EPI POC rollback: unregister the bindings, then remove only the fixture
// entities recorded in the ledger, each after an ownership check.
const fs = require('node:fs');
const path = require('node:path');

const {
  EVIDENCE_DIR,
  WORKSPACE_ID,
  WORKSPACE_SCHEMA,
  SECRETS_PATH,
  loadLedger,
  saveLedger,
  psql,
  gql,
  gqlOrThrow,
  mintAdmin,
  errorText,
} = require('./epi-poc-lib.cjs');

const FIXTURE_EMAIL = /^epi\.[a-z]+@local\.test$/;
const FIXTURE_ROLE_LABEL = /^EPI-POC /;
const FIXTURE_OBJECT_NAME = /^epi[A-Z]/;
const OBJECT_DELETE_ORDER = ['followUp', 'workRecord', 'registry', 'esfahanAnchor', 'tehranAnchor'];
const BINDING_FIELD_KEYS = ['followUpScope', 'workRecordScope'];

const steps = [];
const record = (name, passed, details) => {
  steps.push({ name, passed, details });
  console.log(passed ? 'DONE' : 'FAIL', name, JSON.stringify(details));
};

const assertOwned = (name, condition, details) => {
  if (!condition) {
    record(`ownership.${name}`, false, details);
    throw new Error(`ownership check failed for ${name}; leaving it in place`);
  }
};

const unregisterBindings = async (admin, ledger) => {
  for (const fieldKey of BINDING_FIELD_KEYS) {
    const field = ledger.fields[fieldKey];
    const row = psql(`select f."objectMetadataId" || '|' || coalesce(f.settings::text, 'null') from core."fieldMetadata" f where f.id = '${field.id}' and f."workspaceId" = '${WORKSPACE_ID}';`);

    if (row === '') {
      record(`unregister.${fieldKey}`, true, { alreadyGone: true });
      continue;
    }

    const [objectMetadataId, settingsText] = [row.slice(0, row.indexOf('|')), row.slice(row.indexOf('|') + 1)];

    assertOwned(fieldKey, Object.values(ledger.objects).some((object) => object.id === objectMetadataId), { objectMetadataId });

    const { entityPermissionScope, ...settings } = JSON.parse(settingsText) ?? {};

    if (entityPermissionScope) {
      await gqlOrThrow(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: field.id, update: { settings } } }, 'metadata');
    }

    record(`unregister.${fieldKey}`, true, { hadBinding: Boolean(entityPermissionScope) });
  }
};

const revokeApiKeys = async (admin, ledger) => {
  for (const [key, apiKey] of Object.entries(ledger.apiKeys ?? {})) {
    const row = psql(`select name || '|' || coalesce("revokedAt"::text, '') from core."apiKey" where id = '${apiKey.id}' and "workspaceId" = '${WORKSPACE_ID}';`);

    if (row === '') {
      record(`apiKey.${key}`, true, { alreadyGone: true });
      continue;
    }

    const [name, revokedAt] = row.split('|');

    assertOwned(`apiKey.${key}`, name.startsWith('EPI-POC '), { name });

    if (revokedAt === '') {
      await gqlOrThrow(admin, `mutation($input: RevokeApiKeyInput!) { revokeApiKey(input: $input) { id } }`, { input: { id: apiKey.id } }, 'metadata');
    }

    record(`apiKey.${key}`, true, { revoked: true });
  }
};

const deleteObjects = async (admin, ledger) => {
  for (const objectKey of OBJECT_DELETE_ORDER) {
    const object = ledger.objects[objectKey];
    const row = psql(`select "nameSingular" || '|' || "isActive" from core."objectMetadata" where id = '${object.id}' and "workspaceId" = '${WORKSPACE_ID}';`);

    if (row === '') {
      record(`object.${objectKey}`, true, { alreadyGone: true });
      continue;
    }

    const [nameSingular, isActive] = row.split('|');

    assertOwned(`object.${objectKey}`, nameSingular === object.nameSingular && FIXTURE_OBJECT_NAME.test(nameSingular), { nameSingular });

    if (isActive === 'true') {
      await gqlOrThrow(admin, `mutation($input: UpdateOneObjectInput!) { updateOneObject(input: $input) { id } }`, { input: { id: object.id, update: { isActive: false } } }, 'metadata');
    }

    await gqlOrThrow(admin, `mutation($input: DeleteOneObjectInput!) { deleteOneObject(input: $input) { id } }`, { input: { id: object.id } }, 'metadata');
    record(`object.${objectKey}`, psql(`select count(*) from core."objectMetadata" where id = '${object.id}';`) === '0', { nameSingular });
  }
};

const removeUsers = async (admin, ledger) => {
  for (const [userKey, user] of Object.entries(ledger.users)) {
    const row = psql(`select u.email from core."userWorkspace" uw join core."user" u on u.id = uw."userId" where uw.id = '${user.userWorkspaceId}' and uw."workspaceId" = '${WORKSPACE_ID}' and uw."deletedAt" is null and u.id = '${user.userId}';`);

    if (row === '') {
      record(`user.${userKey}`, true, { alreadyGone: true });
      continue;
    }

    assertOwned(`user.${userKey}`, row === user.email && FIXTURE_EMAIL.test(row), { email: row });

    const otherActiveMembers = Number(psql(`select count(*) from ${WORKSPACE_SCHEMA}."workspaceMember" where "deletedAt" is null and "userEmail" not like 'epi.%@local.test';`));

    // the native removal deletes the whole workspace when the last member leaves
    assertOwned(`user.${userKey}.workspace-keeps-members`, otherActiveMembers >= 2, { otherActiveMembers });

    const response = await gql(admin, `mutation($id: String!) { deleteUserFromWorkspace(workspaceMemberIdToDelete: $id) { id } }`, { id: user.workspaceMemberId }, 'metadata');

    record(`user.${userKey}`, errorText(response) === '', { email: user.email, error: errorText(response).slice(0, 120) });
  }
};

const deleteRoles = async (admin, ledger) => {
  for (const [roleKey, role] of Object.entries(ledger.roles)) {
    const label = psql(`select label from core.role where id = '${role.id}' and "workspaceId" = '${WORKSPACE_ID}';`);

    if (label === '') {
      record(`role.${roleKey}`, true, { alreadyGone: true });
      continue;
    }

    assertOwned(`role.${roleKey}`, label === role.label && FIXTURE_ROLE_LABEL.test(label), { label });

    const deleteRole = () => gql(admin, `mutation($roleId: UUID!) { deleteOneRole(roleId: $roleId) }`, { roleId: role.id }, 'metadata');
    let response = await deleteRole();
    let refreshedRoleMap = false;

    // native member removal leaves the cached user-workspace role map stale;
    // a migration on this fixture role invalidates it before the retry
    if (errorText(response).startsWith('User workspaces not found')) {
      await gqlOrThrow(admin, `mutation($input: UpdateRoleInput!) { updateOneRole(updateRoleInput: $input) { id } }`, { input: { id: role.id, update: { description: 'EPI permission-anchor POC fixture role (rollback)' } } }, 'metadata');
      refreshedRoleMap = true;
      response = await deleteRole();
    }

    record(`role.${roleKey}`, errorText(response) === '', { label, refreshedRoleMap, error: errorText(response).slice(0, 120) });
  }
};

const main = async () => {
  const ledger = loadLedger();
  const admin = await mintAdmin();

  try {
    await unregisterBindings(admin, ledger);
    await revokeApiKeys(admin, ledger);
    await deleteObjects(admin, ledger);
    await removeUsers(admin, ledger);
    await deleteRoles(admin, ledger);
  } finally {
    if (fs.existsSync(SECRETS_PATH) && steps.every((step) => step.passed)) {
      fs.rmSync(SECRETS_PATH);
      record('secrets.temp-file-removed', !fs.existsSync(SECRETS_PATH), {});
    }

    ledger.cleanup = { at: new Date().toISOString(), steps };
    saveLedger(ledger);
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'cleanup-evidence.json'), `${JSON.stringify({ generatedAt: ledger.cleanup.at, steps }, null, 2)}\n`);
  }

  if (!steps.every((step) => step.passed)) process.exit(1);
};

main().catch((error) => {
  console.error('CLEANUP_FAIL', error.message);
  process.exit(1);
});
