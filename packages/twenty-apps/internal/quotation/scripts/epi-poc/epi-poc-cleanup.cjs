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

const FIXTURE_EMAIL = /^epi[0-9]*\.[a-z]+@local\.test$/;
const FIXTURE_ROLE_LABEL = /^EPI-POC /;
const FIXTURE_OBJECT_NAME = /^epi[A-Z]/;
const OBJECT_DELETE_ORDER = ['followUp', 'workRecord', 'registry', 'plainObject', 'esfahanAnchor', 'tehranAnchor'];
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

const DECLARATION = `query { entityPermissionScopeDeclaration }`;
const LINK_TABLES = ['timelineActivity', 'noteTarget', 'attachment', 'taskTarget'];
const fixtureUniversalIdentifiers = (ledger) => new Set(Object.values(ledger.objects).map((object) => object.universalIdentifier));

const declaredFixtureEntries = async (admin, ledger) => {
  const { entityPermissionScopeDeclaration: value } = await gqlOrThrow(admin, DECLARATION, undefined, 'metadata');

  if (value?.status === 'malformed') {
    throw new Error(`declaration is malformed (${value.reason}); refusing to touch it`);
  }

  if (value?.status !== 'declared') return [];

  const owned = fixtureUniversalIdentifiers(ledger);
  const { registries, anchors, bindings } = value.declaration;

  return [
    ...registries.map((entry) => ({ subject: entry.registryObjectUniversalIdentifier, state: entry.state })),
    ...anchors.map((entry) => ({ subject: entry.anchorObjectUniversalIdentifier, state: entry.state })),
    ...bindings.map((entry) => ({ subject: entry.businessObjectUniversalIdentifier, state: entry.state })),
  ].filter((entry) => owned.has(entry.subject));
};

// retire first so the objects deny everything while their data is removed
const retireDeclaration = async (admin, ledger) => {
  const entries = await declaredFixtureEntries(admin, ledger);
  const objectIdByUniversalIdentifier = Object.fromEntries(Object.values(ledger.objects).map((object) => [object.universalIdentifier, object.id]));

  for (const subject of new Set(entries.filter((entry) => entry.state === 'active').map((entry) => entry.subject))) {
    await gqlOrThrow(admin, `mutation($id: UUID!) { retireEntityPermissionScopeSubject(objectMetadataId: $id) }`, { id: objectIdByUniversalIdentifier[subject] }, 'metadata');
  }

  record('declaration.retired', (await declaredFixtureEntries(admin, ledger)).every((entry) => entry.state === 'retired'), { entries: entries.length });
};

const forgetDeclaration = async (admin, ledger) => {
  const entries = await declaredFixtureEntries(admin, ledger);

  for (const subject of new Set(entries.map((entry) => entry.subject))) {
    await gqlOrThrow(admin, `mutation($subject: UUID!) { forgetEntityPermissionScopeSubject(subjectUniversalIdentifier: $subject) }`, { subject }, 'metadata');
  }

  record('declaration.forgotten', (await declaredFixtureEntries(admin, ledger)).length === 0, { forgotten: new Set(entries.map((entry) => entry.subject)).size });
};

// The target columns exist only for the fixture objects, so every row matched
// here links a fixture record; rows are removed by exact id
const purgeLinkedRows = (ledger) => {
  for (const table of LINK_TABLES) {
    const columns = psql(`select column_name from information_schema.columns where table_schema = '${WORKSPACE_SCHEMA}' and table_name = '${table}' and column_name in (${Object.values(ledger.objects).map((object) => `'target${object.nameSingular[0].toUpperCase()}${object.nameSingular.slice(1)}Id'`).join(', ')});`).split('\n').filter(Boolean);

    if (columns.length === 0) {
      record(`linked.${table}`, true, { columns: 0 });
      continue;
    }

    const ids = psql(`select id from ${WORKSPACE_SCHEMA}."${table}" where ${columns.map((column) => `"${column}" is not null`).join(' or ')};`).split('\n').filter(Boolean);

    if (ids.length > 0) {
      psql(`delete from ${WORKSPACE_SCHEMA}."${table}" where id in (${ids.map((id) => `'${id}'`).join(', ')});`);
    }

    record(`linked.${table}`, true, { removedIds: ids });
  }

  const noteIds = [...(ledger.repro?.noteIds ?? []), ...(ledger.notes ?? []).map((note) => note.id ?? note)].filter(Boolean);

  for (const noteId of noteIds) {
    const title = psql(`select coalesce(title, '') from ${WORKSPACE_SCHEMA}.note where id = '${noteId}';`);

    if (title === '') {
      record(`note.${noteId}`, true, { alreadyGone: true });
      continue;
    }

    assertOwned(`note.${noteId}`, title.startsWith('EPI-'), { title });
    psql(`delete from ${WORKSPACE_SCHEMA}.note where id = '${noteId}';`);
    record(`note.${noteId}`, true, { title });
  }
};

// workflows created by the hardening run, destroyed through the native API;
// the core mapping row and their timeline rows are then removed by exact id
const purgeWorkflows = async (admin, ledger) => {
  const workflowIds = ledger.hardening?.workflowIds ?? [];

  for (const runId of ledger.hardening?.workflowRunIds ?? []) {
    const exists = psql(`select count(*) from ${WORKSPACE_SCHEMA}."workflowRun" where id = '${runId}';`) === '1';

    if (exists) await gqlOrThrow(admin, `mutation($id: UUID!) { destroyWorkflowRun(id: $id) { id } }`, { id: runId });
    record(`workflowRun.${runId}`, psql(`select count(*) from ${WORKSPACE_SCHEMA}."workflowRun" where id = '${runId}';`) === '0', { existed: exists });
  }

  for (const workflowId of workflowIds) {
    const name = psql(`select coalesce(name, '') from ${WORKSPACE_SCHEMA}.workflow where id = '${workflowId}';`);
    const versionIds = psql(`select id from ${WORKSPACE_SCHEMA}."workflowVersion" where "workflowId" = '${workflowId}';`).split('\n').filter(Boolean);

    if (name !== '') {
      assertOwned(`workflow.${workflowId}`, name.startsWith('EPI-H-'), { name });
      await gqlOrThrow(admin, `mutation($id: UUID!) { destroyWorkflow(id: $id) { id } }`, { id: workflowId });
    }

    for (const versionId of versionIds) {
      if (psql(`select count(*) from ${WORKSPACE_SCHEMA}."workflowVersion" where id = '${versionId}';`) === '1') {
        await gqlOrThrow(admin, `mutation($id: UUID!) { destroyWorkflowVersion(id: $id) { id } }`, { id: versionId });
      }
    }

    const timelineIds = psql(`select id from ${WORKSPACE_SCHEMA}."timelineActivity" where "targetWorkflowId" = '${workflowId}'${versionIds.length > 0 ? ` or "targetWorkflowVersionId" in (${versionIds.map((id) => `'${id}'`).join(', ')})` : ''};`).split('\n').filter(Boolean);

    if (timelineIds.length > 0) {
      psql(`delete from ${WORKSPACE_SCHEMA}."timelineActivity" where id in (${timelineIds.map((id) => `'${id}'`).join(', ')});`);
    }

    psql(`delete from core.workflow where "workspaceId" = '${WORKSPACE_ID}' and "workspaceWorkflowId" = '${workflowId}';`);
    record(`workflow.${workflowId}`, psql(`select (select count(*) from ${WORKSPACE_SCHEMA}.workflow where id = '${workflowId}') + (select count(*) from ${WORKSPACE_SCHEMA}."workflowVersion" where "workflowId" = '${workflowId}') + (select count(*) from core.workflow where "workspaceWorkflowId" = '${workflowId}');`) === '0', { name, removedTimelineIds: timelineIds });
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

    const otherActiveMembers = Number(psql(`select count(*) from ${WORKSPACE_SCHEMA}."workspaceMember" where "deletedAt" is null and "userEmail" !~ '^epi[0-9]*\\.[a-z]+@local\\.test$';`));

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
    await retireDeclaration(admin, ledger);
    await purgeWorkflows(admin, ledger);
    await unregisterBindings(admin, ledger);
    await revokeApiKeys(admin, ledger);
    purgeLinkedRows(ledger);
    await deleteObjects(admin, ledger);
    await forgetDeclaration(admin, ledger);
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
