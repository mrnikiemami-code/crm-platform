#!/usr/bin/env node
// EPI POC fixture setup through native Twenty metadata, role and auth routes.
// Idempotent through the fixture ledger; secrets stay in %TEMP% only.
const fs = require('node:fs');
const path = require('node:path');

const {
  EVIDENCE_DIR,
  WORKSPACE_ID,
  loadLedger,
  saveLedger,
  loadSecrets,
  saveSecrets,
  psql,
  gql,
  gqlOrThrow,
  mint,
  mintAdmin,
  randomPassword,
  errorText,
  ROLES,
  applyRoleGrants,
} = require('./epi-poc-lib.cjs');

const OBJECTS = [
  { key: 'tehranAnchor', nameSingular: 'epiSalesTehran', namePlural: 'epiSalesTehrans', labelSingular: 'EPI Sales Tehran', labelPlural: 'EPI Sales Tehran Anchors' },
  { key: 'esfahanAnchor', nameSingular: 'epiSalesEsfahan', namePlural: 'epiSalesEsfahans', labelSingular: 'EPI Sales Esfahan', labelPlural: 'EPI Sales Esfahan Anchors' },
  { key: 'registry', nameSingular: 'epiAccessScope', namePlural: 'epiAccessScopes', labelSingular: 'EPI Access Scope', labelPlural: 'EPI Access Scopes' },
  { key: 'workRecord', nameSingular: 'epiWorkRecord', namePlural: 'epiWorkRecords', labelSingular: 'EPI Work Record', labelPlural: 'EPI Work Records' },
  { key: 'followUp', nameSingular: 'epiFollowUp', namePlural: 'epiFollowUps', labelSingular: 'EPI Follow Up', labelPlural: 'EPI Follow Ups' },
];

const USERS = {
  operator: 'epi.operator@local.test',
  tehran: 'epi.tehran@local.test',
  esfahan: 'epi.esfahan@local.test',
  supervisor: 'epi.supervisor@local.test',
  noBase: 'epi.nobase@local.test',
  broad: 'epi.broad@local.test',
};

const TEHRAN_RECORDS = 1300;
const ESFAHAN_RECORDS = 1250;
const FOLLOW_UPS_PER_SCOPE = 60;
const BATCH = 100;

const evidence = { startedAt: new Date().toISOString(), checks: [] };
const check = (id, gate, pass, detail) => {
  evidence.checks.push({ id, gate, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
};

const objectIdByName = (nameSingular) =>
  psql(`select id from core."objectMetadata" where "workspaceId" = '${WORKSPACE_ID}' and "nameSingular" = '${nameSingular}';`);

const fieldRow = (fieldId) => {
  const [universalIdentifier, settings] = psql(
    `select "universalIdentifier" || '|' || coalesce(settings::text, 'null') from core."fieldMetadata" where id = '${fieldId}';`,
  ).split(/\|(.*)/s);

  return { universalIdentifier, settings: JSON.parse(settings) };
};

const ensureObjects = async (admin, ledger) => {
  for (const definition of OBJECTS) {
    if (ledger.objects[definition.key]) continue;

    const data = await gqlOrThrow(
      admin,
      `mutation($input: CreateOneObjectInput!) { createOneObject(input: $input) { id universalIdentifier nameSingular } }`,
      { input: { object: { nameSingular: definition.nameSingular, namePlural: definition.namePlural, labelSingular: definition.labelSingular, labelPlural: definition.labelPlural, icon: 'IconLock', isLabelSyncedWithName: false } } },
      'metadata',
    );

    ledger.objects[definition.key] = data.createOneObject;
    saveLedger(ledger);
  }
};

const createField = async (admin, ledger, key, field) => {
  if (ledger.fields[key]) return ledger.fields[key];

  const data = await gqlOrThrow(
    admin,
    `mutation($input: CreateOneFieldMetadataInput!) { createOneField(input: $input) { id name } }`,
    { input: { field: { isLabelSyncedWithName: false, ...field } } },
    'metadata',
  );
  const { universalIdentifier } = fieldRow(data.createOneField.id);

  ledger.fields[key] = { id: data.createOneField.id, name: data.createOneField.name, universalIdentifier };
  saveLedger(ledger);

  return ledger.fields[key];
};

const ensureFields = async (admin, ledger) => {
  const { registry, workRecord, followUp } = ledger.objects;
  const workspaceMemberObjectId = objectIdByName('workspaceMember');

  await createField(admin, ledger, 'anchorObjectUid', { objectMetadataId: registry.id, type: 'TEXT', name: 'anchorObjectUid', label: 'Anchor object' });
  await createField(admin, ledger, 'workRecordScope', {
    objectMetadataId: workRecord.id, type: 'RELATION', name: 'scope', label: 'Scope', icon: 'IconLock',
    relationCreationPayload: { targetObjectMetadataId: registry.id, targetFieldLabel: 'EPI Work Records', targetFieldIcon: 'IconLock', type: 'MANY_TO_ONE' },
  });
  await createField(admin, ledger, 'workRecordAssignee', {
    objectMetadataId: workRecord.id, type: 'RELATION', name: 'assignee', label: 'Assignee', icon: 'IconUser',
    relationCreationPayload: { targetObjectMetadataId: workspaceMemberObjectId, targetFieldLabel: 'EPI Assigned Work', targetFieldIcon: 'IconLock', type: 'MANY_TO_ONE' },
  });
  await createField(admin, ledger, 'workRecordSecretNote', { objectMetadataId: workRecord.id, type: 'TEXT', name: 'secretNote', label: 'Secret note' });
  await createField(admin, ledger, 'followUpScope', {
    objectMetadataId: followUp.id, type: 'RELATION', name: 'scope', label: 'Scope', icon: 'IconLock',
    relationCreationPayload: { targetObjectMetadataId: registry.id, targetFieldLabel: 'EPI Follow Ups', targetFieldIcon: 'IconLock', type: 'MANY_TO_ONE' },
  });
};

// Metadata-only registration: the binding marker on the scope field
const bindScopeField = async (admin, ledger, objectKey, fieldKey) => {
  const scopeField = ledger.fields[fieldKey];
  const { settings } = fieldRow(scopeField.id);

  if (settings?.entityPermissionScope) return;

  await gqlOrThrow(
    admin,
    `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`,
    {
      input: {
        id: scopeField.id,
        update: {
          settings: {
            ...settings,
            entityPermissionScope: {
              businessObjectUniversalIdentifier: ledger.objects[objectKey].universalIdentifier,
              scopeFieldUniversalIdentifier: scopeField.universalIdentifier,
              registryAnchorFieldUniversalIdentifier: ledger.fields.anchorObjectUid.universalIdentifier,
            },
          },
        },
      },
    },
    'metadata',
  );

  const after = fieldRow(scopeField.id).settings;

  check(`setup.bind.${objectKey}`, 'POC-01', after?.entityPermissionScope?.scopeFieldUniversalIdentifier === scopeField.universalIdentifier && after.relationType === 'MANY_TO_ONE', { joinColumnName: after?.joinColumnName });
};

const ensureRoles = async (admin, ledger) => {
  for (const [roleKey, definition] of Object.entries(ROLES)) {
    if (!ledger.roles[roleKey]) {
      const data = await gqlOrThrow(
        admin,
        `mutation($input: CreateRoleInput!) { createOneRole(createRoleInput: $input) { id label } }`,
        {
          input: {
            label: definition.label,
            description: 'EPI permission-anchor POC fixture role',
            icon: 'IconLock',
            canUpdateAllSettings: false,
            canAccessAllTools: false,
            canReadAllObjectRecords: definition.broad === true,
            canUpdateAllObjectRecords: definition.broad === true,
            canSoftDeleteAllObjectRecords: false,
            canDestroyAllObjectRecords: false,
            canBeAssignedToUsers: true,
            canBeAssignedToAgents: false,
            canBeAssignedToApiKeys: definition.apiKeys === true,
          },
        },
        'metadata',
      );

      ledger.roles[roleKey] = { id: data.createOneRole.id, label: data.createOneRole.label, overridesApplied: false };
      saveLedger(ledger);
    }

    if (!ledger.roles[roleKey].overridesApplied) {
      await applyRoleGrants(admin, ledger, roleKey);

      if (definition.restrictSecretNote) {
        await gqlOrThrow(
          admin,
          `mutation($input: UpsertFieldPermissionsInput!) { upsertFieldPermissions(upsertFieldPermissionsInput: $input) { id } }`,
          { input: { roleId: ledger.roles[roleKey].id, fieldPermissions: [{ objectMetadataId: ledger.objects.workRecord.id, fieldMetadataId: ledger.fields.workRecordSecretNote.id, canReadFieldValue: false, canUpdateFieldValue: false }] } },
          'metadata',
        );
      }

      ledger.roles[roleKey].overridesApplied = true;
      saveLedger(ledger);
    }
  }
};

const ensureUsers = async (admin, ledger, secrets) => {
  const inviteHash = psql(`select "inviteHash" from core.workspace where id = '${WORKSPACE_ID}';`);

  for (const [userKey, email] of Object.entries(USERS)) {
    if (!ledger.users[userKey]) {
      const existing = psql(`select count(*) from core."user" where email = '${email}';`);

      if (existing !== '0') {
        throw new Error(`${email} already exists outside the ledger; refusing to adopt it`);
      }

      const password = randomPassword();

      await gqlOrThrow(
        null,
        `mutation($email: String!, $password: String!, $workspaceId: UUID, $workspaceInviteHash: String) {
          signUpInWorkspace(email: $email, password: $password, workspaceId: $workspaceId, workspaceInviteHash: $workspaceInviteHash) { workspace { id } }
        }`,
        { email, password, workspaceId: WORKSPACE_ID, workspaceInviteHash: inviteHash },
        'metadata',
      );

      secrets.users[userKey] = { email, password };
      saveSecrets(secrets);

      const [userId, userWorkspaceId] = psql(
        `select u.id || '|' || uw.id from core."user" u join core."userWorkspace" uw on uw."userId" = u.id and uw."workspaceId" = '${WORKSPACE_ID}' where u.email = '${email}';`,
      ).split('|');
      const workspaceMemberId = psql(
        `select id from "workspace_aemygqnvl0yhlv0fg3qwjt525"."workspaceMember" where "userId" = '${userId}' and "deletedAt" is null;`,
      );

      ledger.users[userKey] = { email, userId, userWorkspaceId, workspaceMemberId, roleAssigned: false };
      saveLedger(ledger);
    }

    if (!ledger.users[userKey].roleAssigned) {
      await gqlOrThrow(
        admin,
        `mutation($workspaceMemberId: UUID!, $roleId: UUID!) { updateWorkspaceMemberRole(workspaceMemberId: $workspaceMemberId, roleId: $roleId) { id } }`,
        { workspaceMemberId: ledger.users[userKey].workspaceMemberId, roleId: ledger.roles[userKey].id },
        'metadata',
      );
      ledger.users[userKey].roleAssigned = true;
      saveLedger(ledger);
    }
  }
};

const ensureApiKey = async (admin, ledger, secrets) => {
  if (ledger.apiKeys.tehran && secrets.apiKeys.tehran) return;

  const expiresAt = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
  const created = await gqlOrThrow(
    admin,
    `mutation($input: CreateApiKeyInput!) { createApiKey(input: $input) { id } }`,
    { input: { name: 'EPI-POC Tehran key', expiresAt, roleId: ledger.roles.tehran.id } },
    'metadata',
  );
  const generated = await gqlOrThrow(
    admin,
    `mutation($apiKeyId: UUID!, $expiresAt: String!) { generateApiKeyToken(apiKeyId: $apiKeyId, expiresAt: $expiresAt) { token } }`,
    { apiKeyId: created.createApiKey.id, expiresAt },
    'metadata',
  );

  ledger.apiKeys.tehran = { id: created.createApiKey.id, roleId: ledger.roles.tehran.id };
  secrets.apiKeys.tehran = generated.generateApiKeyToken.token;
  saveLedger(ledger);
  saveSecrets(secrets);
};

const ensureRegistry = async (operator, ledger) => {
  for (const [scopeKey, anchorKey, name] of [
    ['tehran', 'tehranAnchor', 'EPI Scope Sales Tehran'],
    ['esfahan', 'esfahanAnchor', 'EPI Scope Sales Esfahan'],
  ]) {
    if (ledger.registry[scopeKey]) continue;

    const data = await gqlOrThrow(
      operator,
      `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`,
      { data: { name, anchorObjectUid: ledger.objects[anchorKey].universalIdentifier } },
    );

    ledger.registry[scopeKey] = { id: data.createEpiAccessScope.id, anchorUniversalIdentifier: ledger.objects[anchorKey].universalIdentifier };
    saveLedger(ledger);
  }
};

const seedRecords = async ({ operator, ledger, mutation, inputType, ledgerKey, plan }) => {
  const table = ledgerKey === 'workRecords' ? '_epiWorkRecord' : '_epiFollowUp';
  const existing = Number(psql(`select count(*) from "workspace_aemygqnvl0yhlv0fg3qwjt525"."${table}";`));

  if (existing > 0) {
    ledger[ledgerKey] = { count: existing };
    saveLedger(ledger);
    return [];
  }

  const rows = plan.flatMap(({ prefix, count, scopeId, assigneeId }) =>
    Array.from({ length: count }, (_, index) => ({
      name: `${prefix}-${String(index + 1).padStart(4, '0')}`,
      scopeId,
      ...(assigneeId ? { assigneeId } : {}),
      ...(ledgerKey === 'workRecords' ? { secretNote: `secret ${prefix} ${index + 1}` } : {}),
    })),
  );
  const timings = [];

  for (let start = 0; start < rows.length; start += BATCH) {
    const result = await gql(operator, `mutation($data: [${inputType}!]!) { ${mutation}(data: $data) { id } }`, { data: rows.slice(start, start + BATCH) });

    if (result.errors?.length) throw new Error(`seed ${ledgerKey} failed: ${errorText(result)}`);
    timings.push(Math.round(result.ms));
  }

  ledger[ledgerKey] = { count: rows.length };
  saveLedger(ledger);

  return timings;
};

const main = async () => {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const ledger = loadLedger();
  const secrets = loadSecrets();
  const admin = await mintAdmin();

  await ensureObjects(admin, ledger);
  await ensureFields(admin, ledger);
  check('setup.objects', 'POC-01', Object.keys(ledger.objects).length === 5, Object.fromEntries(Object.entries(ledger.objects).map(([key, value]) => [key, value.nameSingular])));

  await bindScopeField(admin, ledger, 'workRecord', 'workRecordScope');
  await ensureRoles(admin, ledger);
  await ensureUsers(admin, ledger, secrets);
  await ensureApiKey(admin, ledger, secrets);

  const operator = await mint(secrets.users.operator.email, secrets.users.operator.password);

  await ensureRegistry(operator, ledger);

  // POC-07 before registration: the follow-up scope field already points at the
  // registry, yet without its binding marker a linked row must be refused
  if (!ledger.followUpBound) {
    const unboundAttempt = await gql(
      operator,
      `mutation($data: EpiFollowUpCreateInput!) { createEpiFollowUp(data: $data) { id } }`,
      { data: { name: 'EPI-F-unbound', scopeId: ledger.registry.tehran.id } },
    );

    check('setup.poc07.unbound-link-refused', 'POC-07', (unboundAttempt.errors?.length ?? 0) > 0 && /permission-scoped/.test(errorText(unboundAttempt)), errorText(unboundAttempt).slice(0, 160));

    await bindScopeField(admin, ledger, 'followUp', 'followUpScope');
    ledger.followUpBound = true;
    saveLedger(ledger);
  }

  const workRecordTimings = await seedRecords({
    operator,
    ledger,
    mutation: 'createEpiWorkRecords',
    inputType: 'EpiWorkRecordCreateInput',
    ledgerKey: 'workRecords',
    plan: [
      { prefix: 'EPI-T', count: TEHRAN_RECORDS, scopeId: ledger.registry.tehran.id, assigneeId: ledger.users.tehran.workspaceMemberId },
      { prefix: 'EPI-E', count: ESFAHAN_RECORDS, scopeId: ledger.registry.esfahan.id, assigneeId: ledger.users.esfahan.workspaceMemberId },
    ],
  });
  const followUpTimings = await seedRecords({
    operator,
    ledger,
    mutation: 'createEpiFollowUps',
    inputType: 'EpiFollowUpCreateInput',
    ledgerKey: 'followUps',
    plan: [
      { prefix: 'EPI-FT', count: FOLLOW_UPS_PER_SCOPE, scopeId: ledger.registry.tehran.id },
      { prefix: 'EPI-FE', count: FOLLOW_UPS_PER_SCOPE, scopeId: ledger.registry.esfahan.id },
    ],
  });

  check('setup.seed', 'POC-08', ledger.workRecords.count >= 2500, { workRecords: ledger.workRecords.count, followUps: ledger.followUps.count, batchMsWorkRecords: workRecordTimings, batchMsFollowUps: followUpTimings });

  evidence.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'setup-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);

  if (evidence.checks.some((entry) => !entry.pass)) process.exit(1);
};

main().catch((error) => {
  console.error('SETUP_FAIL', String(error?.stack ?? error).slice(0, 1500));
  process.exit(1);
});
