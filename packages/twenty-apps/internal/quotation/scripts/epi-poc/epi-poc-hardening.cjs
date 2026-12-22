#!/usr/bin/env node
// Executed matrix for architect findings A1-A6 against the declaration-based
// artifact, using only ledger fixtures. EPI_HARDEN_ONLY=A1,A2,... reruns
// selected sections and merges them into the evidence file.
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  BASE,
  WORKSPACE_ID,
  WORKSPACE_SCHEMA,
  EVIDENCE_DIR,
  loadLedger,
  saveLedger,
  loadSecrets,
  psql,
  request,
  gql,
  gqlOrThrow,
  mint,
  mintAdmin,
  errorText,
  applyRoleGrants,
} = require('./epi-poc-lib.cjs');

const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'hardening-evidence.json');
const DECLARATION_BACKUP_PATH = path.join(os.tmpdir(), 'epi-declaration-row-backup.json');
const DECLARATION_KEY = 'ENTITY_PERMISSION_SCOPE_DECLARATION';
const only = (process.env.EPI_HARDEN_ONLY ?? '').split(',').filter(Boolean);
const runs = (section) => only.length === 0 || only.includes(section);
const evidence = fs.existsSync(EVIDENCE_PATH) && only.length > 0
  ? JSON.parse(fs.readFileSync(EVIDENCE_PATH, 'utf8'))
  : { startedAt: new Date().toISOString(), checks: [] };
const check = (id, finding, pass, detail) => {
  evidence.checks = evidence.checks.filter((entry) => entry.id !== id);
  evidence.checks.push({ id, finding, pass: Boolean(pass), detail, at: new Date().toISOString() });
  console.log(`${pass ? 'PASS' : 'FAIL'} [${finding}] ${id} ${JSON.stringify(detail).slice(0, 320)}`);
};
const isDenied = (result) => (result.errors?.length ?? 0) > 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const T = (table) => `"${WORKSPACE_SCHEMA}"."${table}"`;
const sqlCount = (sql) => Number(psql(sql));
const RUN = `EPI-H-${Date.now()}`;

const FILTER_TYPE = { epiWorkRecords: 'EpiWorkRecord', epiPlainRecords: 'EpiPlainRecord', epiFollowUps: 'EpiFollowUp', epiSalesTehrans: 'EpiSalesTehran', companies: 'Company' };

const totalCount = async (token, plural, filter) => {
  const result = await gql(token, `query($filter: ${FILTER_TYPE[plural]}FilterInput) { ${plural}(filter: $filter, first: 1) { totalCount } }`, { filter: filter ?? null });

  return isDenied(result) ? { denied: true, error: errorText(result).slice(0, 140) } : { count: result.data[plural].totalCount };
};
const closed = (result) => result.denied === true || result.count === 0;
const countOf = (result) => (result.denied ? null : result.count);

const declare = (admin, mutation, args) =>
  gql(admin, `mutation(${Object.keys(args).map((key) => `$${key}: UUID!`).join(', ')}) { ${mutation}(${Object.keys(args).map((key) => `${key}: $${key}`).join(', ')}) }`, args, 'metadata');
const readDeclaration = async (admin) =>
  (await gqlOrThrow(admin, `query { entityPermissionScopeDeclaration }`, undefined, 'metadata')).entityPermissionScopeDeclaration;

const waitHealthy = async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(5000);

    try {
      const response = await fetch(`${BASE}/healthz`);

      if (response.status === 200) return true;
    } catch {
      // not up yet
    }
  }

  return false;
};

const restartServerAndWorker = async () => {
  const startedAt = Date.now();

  execFileSync('docker', ['restart', 'twenty-server-1', 'twenty-worker-1'], { encoding: 'utf8' });
  const healthy = await waitHealthy();

  return { healthy, seconds: Math.round((Date.now() - startedAt) / 1000) };
};

// the local cache revalidates against Redis every 100ms and the memoizer
// holds results for 10s, so a dropped Redis entry is reread from the row
const dropDeclarationCache = async () => {
  for (const suffix of ['hash', 'data']) {
    execFileSync('docker', ['exec', 'twenty-redis-1', 'redis-cli', 'DEL', `engine:workspace:entityPermissionScopeDeclaration:${WORKSPACE_ID}:${suffix}`], { encoding: 'utf8' });
  }
  await sleep(12000);
};

const declarationRowId = () => psql(`select id from core."keyValuePair" where "workspaceId" = '${WORKSPACE_ID}' and key = '${DECLARATION_KEY}' and "userId" is null and "applicationId" is null;`);

const main = async () => {
  const ledger = loadLedger();
  const secrets = loadSecrets();
  const admin = await mintAdmin();
  const tokens = {};

  for (const [userKey, { email, password }] of Object.entries(secrets.users)) {
    tokens[userKey] = await mint(email, password);
  }

  const { tehran, tehranB, esfahan, supervisor, operator, noBase } = tokens;
  const tehranScopeId = ledger.registry.tehran.id;
  const esfahanScopeId = ledger.registry.esfahan.id;
  const scopeCount = (scopeId) => sqlCount(`select count(*) from ${T('_epiWorkRecord')} where "scopeId" = '${scopeId}' and "deletedAt" is null;`);
  const recordIdByName = (name) => psql(`select id from ${T('_epiWorkRecord')} where name = '${name}' and "deletedAt" is null;`);
  const probeRecordId = recordIdByName('EPI-T-0001');
  // list/count, by-id read and a same-value write on an existing record
  const probe = async () => {
    const byId = await gql(tehran, `query($id: UUID!) { epiWorkRecord(filter: { id: { eq: $id } }) { id } }`, { id: probeRecordId });
    const write = await gql(tehran, `mutation($id: UUID!) { updateEpiWorkRecord(id: $id, data: { name: "EPI-T-0001" }) { id } }`, { id: probeRecordId });

    return {
      tehranWork: await totalCount(tehran, 'epiWorkRecords'),
      tehranById: Boolean(byId.data?.epiWorkRecord),
      tehranWrite: !isDenied(write) && write.data?.updateEpiWorkRecord?.id === probeRecordId,
      operatorWork: await totalCount(operator, 'epiWorkRecords'),
      operatorPlain: await totalCount(operator, 'epiPlainRecords'),
      operatorAnchor: await totalCount(operator, 'epiSalesTehrans'),
      adminCompanies: await totalCount(admin, 'companies'),
    };
  };
  const companies = () => sqlCount(`select count(*) from ${T('company')} where "deletedAt" is null;`);
  const tehranClosed = (state) => closed(state.tehranWork) && !state.tehranById && !state.tehranWrite;
  const isOpenAsDeclared = (state, tehranCount) => countOf(state.tehranWork) === tehranCount && state.tehranById && state.tehranWrite && countOf(state.operatorPlain) !== null && countOf(state.adminCompanies) === companies();
  const isEveryCustomDenied = (state) => tehranClosed(state) && closed(state.operatorWork) && closed(state.operatorPlain) && closed(state.operatorAnchor) && countOf(state.adminCompanies) === companies();

  // ---------------- A1 fail-closed registration ----------------
  if (runs('A1')) {
    const TEHRAN = scopeCount(tehranScopeId);
    const rowId = declarationRowId();
    const backup = psql(`select row_to_json(k)::text from core."keyValuePair" k where id = '${rowId}';`);

    fs.writeFileSync(DECLARATION_BACKUP_PATH, backup);

    const restoreRow = async () => {
      psql(`update core."keyValuePair" k set value = r.value, "deletedAt" = r."deletedAt", type = r.type from json_populate_record(null::core."keyValuePair", $epi$${backup}$epi$::json) r where k.id = '${rowId}';`);
      await dropDeclarationCache();
    };

    const baseline = await probe();

    check('a1.baseline-declared', 'A1', isOpenAsDeclared(baseline, TEHRAN), baseline);

    try {
      psql(`update core."keyValuePair" set value = '{"version":99}'::jsonb where id = '${rowId}';`);
      await dropDeclarationCache();
      const malformed = await probe();
      const status = await readDeclaration(admin);
      const mutationOnMalformed = await declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: ledger.objects.tehranAnchor.id, registryObjectMetadataId: ledger.objects.registry.id });

      check('a1.malformed-declaration-denies-every-custom-object', 'A1', status.status === 'malformed' && isEveryCustomDenied(malformed) && /malformed/.test(errorText(mutationOnMalformed)), { status, malformed, mutation: errorText(mutationOnMalformed).slice(0, 140) });

      const restart = await restartServerAndWorker();
      const afterRestart = await probe();

      check('a5.restart-while-malformed-stays-closed', 'A5', restart.healthy && isEveryCustomDenied(afterRestart), { restart, afterRestart });
    } finally {
      await restoreRow();
    }

    const restored = await probe();

    check('a1.restored-declaration-reopens-exactly', 'A1', isOpenAsDeclared(restored, TEHRAN), restored);

    try {
      psql(`update core."keyValuePair" set "deletedAt" = now() where id = '${rowId}';`);
      await dropDeclarationCache();
      const softDeleted = await probe();

      check('a1.soft-deleted-declaration-denies-every-custom-object', 'A1', isEveryCustomDenied(softDeleted), softDeleted);

      psql(`update core."keyValuePair" set type = 'USER_VARIABLE', "deletedAt" = null where id = '${rowId}';`);
      await dropDeclarationCache();
      const wrongType = await probe();

      check('a1.wrong-type-declaration-denies-every-custom-object', 'A1', isEveryCustomDenied(wrongType), wrongType);
    } finally {
      await restoreRow();
    }

    // out-of-band row deletion is a database-superuser act with no API path;
    // it is executed here only to disclose the boundary
    try {
      psql(`delete from core."keyValuePair" where id = '${rowId}';`);
      await dropDeclarationCache();
      const deleted = await probe();

      check('a1.boundary.row-deleted-in-database-returns-to-unregistered', 'A1-boundary', countOf(deleted.tehranWork) === TEHRAN + scopeCount(esfahanScopeId), { deleted, note: 'no API deletes this key; disclosed, not a PASS for A1' });
    } finally {
      psql(`insert into core."keyValuePair" select * from json_populate_record(null::core."keyValuePair", $epi$${backup}$epi$::json) where not exists (select 1 from core."keyValuePair" where id = '${rowId}');`);
      await restoreRow();
    }

    const reinstated = await probe();

    check('a1.reinstated-row-restores-scope', 'A1', isOpenAsDeclared(reinstated, TEHRAN) && psql(`select md5(value::text) from core."keyValuePair" where id = '${rowId}';`) === psql(`select md5((($epi$${backup}$epi$::json)->'value')::jsonb::text);`), reinstated);

    // retiring each declared subject denies; re-registering restores
    for (const [label, objectId, reregister, expectClosed] of [
      ['registry', ledger.objects.registry.id, () => declare(admin, 'registerEntityPermissionScopeRegistry', { registryObjectMetadataId: ledger.objects.registry.id, anchorFieldMetadataId: ledger.fields.anchorObjectUid.id }), (state) => tehranClosed(state) && closed(state.operatorWork)],
      ['tehran-anchor', ledger.objects.tehranAnchor.id, () => declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: ledger.objects.tehranAnchor.id, registryObjectMetadataId: ledger.objects.registry.id }), (state) => tehranClosed(state) && countOf(state.operatorWork) === scopeCount(esfahanScopeId)],
      ['work-binding', ledger.objects.workRecord.id, () => declare(admin, 'registerEntityPermissionScopeBinding', { scopeFieldMetadataId: ledger.fields.workRecordScope.id }), (state) => tehranClosed(state) && closed(state.operatorWork)],
    ]) {
      const retire = await declare(admin, 'retireEntityPermissionScopeSubject', { objectMetadataId: objectId });
      const retired = await probe();
      const back = await reregister();
      const after = await probe();

      check(`a1.retire-${label}-denies-then-reregister-restores`, 'A1', !isDenied(retire) && expectClosed(retired) && !isDenied(back) && isOpenAsDeclared(after, TEHRAN), { retire: errorText(retire).slice(0, 100), retired, back: errorText(back).slice(0, 100), after });
    }

    // metadata drift under a live declaration: deactivating the anchor field or
    // the scope field invalidates the declaration instead of opening it
    for (const [label, fieldId] of [['anchor-field', ledger.fields.anchorObjectUid.id], ['scope-field', ledger.fields.workRecordScope.id]]) {
      const deactivate = await gql(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: fieldId, update: { isActive: false } } }, 'metadata');
      const deactivated = await probe();
      const reactivate = await gql(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: fieldId, update: { isActive: true } } }, 'metadata');
      const after = await probe();
      const refusedNatively = isDenied(deactivate);

      check(`a1.${label}-deactivation-fails-closed`, 'A1', (refusedNatively || (tehranClosed(deactivated) && closed(deactivated.operatorWork))) && isOpenAsDeclared(after, TEHRAN), { refusedNatively, deactivate: errorText(deactivate).slice(0, 140), deactivated, reactivate: errorText(reactivate).slice(0, 100), after });
    }

    const setAnchorActive = (isActive) => gql(admin, `mutation($input: UpdateOneObjectInput!) { updateOneObject(input: $input) { id } }`, { input: { id: ledger.objects.tehranAnchor.id, update: { isActive } } }, 'metadata');
    const deactivateAnchor = await setAnchorActive(false);
    const anchorInactive = await probe();
    const reactivateAnchor = await setAnchorActive(true);
    const anchorActiveAgain = await probe();

    check('a1.anchor-object-deactivation-fails-closed', 'A1', (isDenied(deactivateAnchor) || (tehranClosed(anchorInactive) && countOf(anchorInactive.operatorWork) === scopeCount(esfahanScopeId))) && !isDenied(reactivateAnchor) && isOpenAsDeclared(anchorActiveAgain, TEHRAN), { deactivate: errorText(deactivateAnchor).slice(0, 120), anchorInactive, reactivate: errorText(reactivateAnchor).slice(0, 100), anchorActiveAgain });

    const scopeFieldSettings = () => JSON.parse(psql(`select settings::text from core."fieldMetadata" where id = '${ledger.fields.workRecordScope.id}';`));
    const originalScopeSettings = scopeFieldSettings();
    const setScopeSettings = (settings) => gql(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: ledger.fields.workRecordScope.id, update: { settings } } }, 'metadata');

    try {
      const retarget = await setScopeSettings({ ...originalScopeSettings, joinColumnName: 'assigneeId' });
      const afterRetarget = await probe();
      const joinColumn = scopeFieldSettings().joinColumnName;

      check('a1.scope-field-retarget-refused-or-closed', 'A1', (joinColumn === 'scopeId' && isOpenAsDeclared(afterRetarget, TEHRAN)) || (tehranClosed(afterRetarget) && closed(afterRetarget.operatorWork)), { retarget: errorText(retarget).slice(0, 140), joinColumn, afterRetarget });

      // the retired field marker no longer carries any meaning
      const markerWrite = await setScopeSettings({ ...originalScopeSettings, entityPermissionScope: { removed: true } });
      const afterMarker = await probe();

      check('a1.field-settings-cannot-alter-registration', 'A1', isOpenAsDeclared(afterMarker, TEHRAN), { markerWrite: errorText(markerWrite).slice(0, 120), afterMarker });
    } finally {
      if (JSON.stringify(scopeFieldSettings()) !== JSON.stringify(originalScopeSettings)) {
        await setScopeSettings(originalScopeSettings);
      }
    }

    check('a1.scope-field-settings-restored', 'A1', JSON.stringify(scopeFieldSettings()) === JSON.stringify(originalScopeSettings) && isOpenAsDeclared(await probe(), TEHRAN), {});

    const audit = (await readDeclaration(admin)).declaration?.audit ?? [];

    check('a1.declaration-changes-audited', 'A1', audit.length >= 9 && audit.every((entry) => entry.at && entry.action && entry.actorUserWorkspaceId && entry.subjectUniversalIdentifier), { auditEntries: audit.length, lastActions: audit.slice(-4).map((entry) => entry.action) });

    const memberMutation = await declare(tehran, 'retireEntityPermissionScopeSubject', { objectMetadataId: ledger.objects.workRecord.id });
    const memberRead = await gql(tehran, `query { entityPermissionScopeDeclaration }`, undefined, 'metadata');

    check('a1.declaration-mutations-require-roles-setting', 'A1', isDenied(memberMutation) && isDenied(memberRead) && isOpenAsDeclared(await probe(), TEHRAN), { mutation: errorText(memberMutation).slice(0, 120), read: errorText(memberRead).slice(0, 120) });
  }

  // ---------------- A2 anchor invariants ----------------
  if (runs('A2')) {
    const personObjectId = psql(`select id from core."objectMetadata" where "workspaceId" = '${WORKSPACE_ID}' and "nameSingular" = 'person';`);
    const undesignated = await gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${RUN}-plain-scope`, anchorObjectUid: ledger.objects.plainObject.universalIdentifier } });
    const designateScoped = await declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: ledger.objects.workRecord.id, registryObjectMetadataId: ledger.objects.registry.id });
    const designateStandard = await declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: personObjectId, registryObjectMetadataId: ledger.objects.registry.id });
    const designateRegistry = await declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: ledger.objects.registry.id, registryObjectMetadataId: ledger.objects.registry.id });
    const plainRegistry = await declare(admin, 'registerEntityPermissionScopeRegistry', { registryObjectMetadataId: ledger.objects.plainObject.id, anchorFieldMetadataId: ledger.fields.anchorObjectUid.id });

    check('a2.only-designated-custom-anchors', 'A2', isDenied(undesignated) && sqlCount(`select count(*) from ${T('_epiAccessScope')} where name like '${RUN}%';`) === 0 && [designateScoped, designateStandard, designateRegistry, plainRegistry].every((result) => /refused/.test(errorText(result))), { undesignated: errorText(undesignated).slice(0, 100), scoped: errorText(designateScoped).slice(0, 100), standard: errorText(designateStandard).slice(0, 100), registry: errorText(designateRegistry).slice(0, 100), plainAsRegistry: errorText(plainRegistry).slice(0, 100) });

    const duplicate = await gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${RUN}-dup`, anchorObjectUid: ledger.objects.tehranAnchor.universalIdentifier } });

    check('a2.second-registry-row-for-anchor-refused', 'A2', isDenied(duplicate) && sqlCount(`select count(*) from ${T('_epiAccessScope')} where "anchorObjectUid" = '${ledger.objects.tehranAnchor.universalIdentifier}';`) === 1, errorText(duplicate).slice(0, 160));

    const designateMissing = await declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: crypto.randomUUID(), registryObjectMetadataId: ledger.objects.registry.id });

    check('a2.missing-anchor-object-refused', 'A2', /not found/.test(errorText(designateMissing)), errorText(designateMissing).slice(0, 120));

    // the unique index covers soft-deleted rows, so a removed registry row
    // cannot be replaced by a second row for the same anchor
    const softDeleteRow = await gql(operator, `mutation($id: UUID!) { deleteEpiAccessScope(id: $id) { id } }`, { id: tehranScopeId });
    const replacement = await gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${RUN}-replacement`, anchorObjectUid: ledger.objects.tehranAnchor.universalIdentifier } });
    const whileDeleted = await totalCount(tehran, 'epiWorkRecords');
    const restoreRow = await gql(operator, `mutation($id: UUID!) { restoreEpiAccessScope(id: $id) { id } }`, { id: tehranScopeId });
    const afterRestore = await totalCount(tehran, 'epiWorkRecords');

    check('a2.soft-deleted-registry-row-blocks-replacement-until-restored', 'A2', !isDenied(softDeleteRow) && isDenied(replacement) && closed(whileDeleted) && !isDenied(restoreRow) && countOf(afterRestore) === scopeCount(tehranScopeId) && sqlCount(`select count(*) from ${T('_epiAccessScope')} where "anchorObjectUid" = '${ledger.objects.tehranAnchor.universalIdentifier}';`) === 1, { replacement: errorText(replacement).slice(0, 120), whileDeleted, afterRestore });

    // a real race: the plain object becomes a designated anchor without a row,
    // then eight operator sessions create its registry row at once
    const designatePlain = await declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: ledger.objects.plainObject.id, registryObjectMetadataId: ledger.objects.registry.id });
    const race = await Promise.all(Array.from({ length: 8 }, (_, index) => gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${RUN}-race-${index}`, anchorObjectUid: ledger.objects.plainObject.universalIdentifier } })));
    const winners = race.filter((result) => !isDenied(result)).map((result) => result.data.createEpiAccessScope.id);
    const raceRows = psql(`select id from ${T('_epiAccessScope')} where "anchorObjectUid" = '${ledger.objects.plainObject.universalIdentifier}';`).split('\n').filter(Boolean);

    ledger.hardening = { ...(ledger.hardening ?? {}), raceRegistryRowIds: raceRows };
    saveLedger(ledger);

    check('a2.concurrent-registry-creates-single-winner', 'A2', !isDenied(designatePlain) && winners.length === 1 && raceRows.length === 1 && raceRows[0] === winners[0], { winners: winners.length, rows: raceRows.length, refusals: [...new Set(race.filter(isDenied).map((result) => errorText(result).slice(0, 80)))] });

    // undo through the lifecycle: retire, remove the row by its exact id, forget
    const retirePlain = await declare(admin, 'retireEntityPermissionScopeSubject', { objectMetadataId: ledger.objects.plainObject.id });
    const forgetWhileNamed = await gql(admin, `mutation($subject: UUID!) { forgetEntityPermissionScopeSubject(subjectUniversalIdentifier: $subject) }`, { subject: ledger.objects.plainObject.universalIdentifier }, 'metadata');

    for (const rowId of raceRows) {
      psql(`delete from ${T('_epiAccessScope')} where id = '${rowId}' and "anchorObjectUid" = '${ledger.objects.plainObject.universalIdentifier}' and name like '${RUN}-race-%';`);
    }

    const forgetPlain = await gql(admin, `mutation($subject: UUID!) { forgetEntityPermissionScopeSubject(subjectUniversalIdentifier: $subject) }`, { subject: ledger.objects.plainObject.universalIdentifier }, 'metadata');
    const plainStillDeclared = (await readDeclaration(admin)).declaration.anchors.some((anchor) => anchor.anchorObjectUniversalIdentifier === ledger.objects.plainObject.universalIdentifier);
    const operatorPlainAfter = await totalCount(operator, 'epiPlainRecords');

    check('a2.anchor-lifecycle-retire-forget-guarded', 'A2', !isDenied(retirePlain) && /registry rows still name this anchor/.test(errorText(forgetWhileNamed)) && !isDenied(forgetPlain) && !plainStillDeclared && countOf(operatorPlainAfter) !== null, { forgetWhileNamed: errorText(forgetWhileNamed).slice(0, 120), forget: errorText(forgetPlain).slice(0, 120), operatorPlainAfter });

    const concurrentDeclarations = await Promise.all([
      ...Array.from({ length: 4 }, () => declare(admin, 'designateEntityPermissionScopeAnchor', { anchorObjectMetadataId: ledger.objects.tehranAnchor.id, registryObjectMetadataId: ledger.objects.registry.id })),
      ...Array.from({ length: 4 }, () => declare(admin, 'registerEntityPermissionScopeBinding', { scopeFieldMetadataId: ledger.fields.followUpScope.id })),
    ]);
    const after = await readDeclaration(admin);

    check('a5.concurrent-declaration-changes-serialised', 'A5', concurrentDeclarations.every((result) => !isDenied(result)) && after.status === 'declared' && after.declaration.anchors.length === 2 && after.declaration.bindings.length === 2 && after.declaration.registries.length === 1, { errors: concurrentDeclarations.filter(isDenied).map((result) => errorText(result).slice(0, 80)), anchors: after.declaration?.anchors?.length, bindings: after.declaration?.bindings?.length });
  }

  // ---------------- A3 references ----------------
  if (runs('A3')) {
    if (!ledger.fields.plainLinkedWork) {
      const created = await gqlOrThrow(admin, `mutation($input: CreateOneFieldMetadataInput!) { createOneField(input: $input) { id name } }`, {
        input: { field: { isLabelSyncedWithName: false, objectMetadataId: ledger.objects.plainObject.id, type: 'RELATION', name: 'linkedWork', label: 'Linked work', icon: 'IconLink', relationCreationPayload: { targetObjectMetadataId: ledger.objects.workRecord.id, targetFieldLabel: 'EPI Plain Links', targetFieldIcon: 'IconLink', type: 'MANY_TO_ONE' } } },
      }, 'metadata');

      ledger.fields.plainLinkedWork = { id: created.createOneField.id, name: created.createOneField.name };
      saveLedger(ledger);
    }

    const tehranOwn = recordIdByName('EPI-T-0030');
    const esfahanOther = recordIdByName('EPI-E-0030');
    const tehranDeletedTarget = recordIdByName('EPI-T-0031');
    const rows = { own: crypto.randomUUID(), other: crypto.randomUUID(), deletedTarget: crypto.randomUUID(), unlinked: crypto.randomUUID() };

    ledger.hardening = { ...(ledger.hardening ?? {}), plainRowIds: Object.values(rows), softDeletedWorkRecordId: tehranDeletedTarget };
    saveLedger(ledger);

    // linked rows can no longer be written through the API, so the legacy
    // pre-linked state is reproduced directly on fixture rows
    psql(`insert into ${T('_epiPlainRecord')} (id, name, "linkedWorkId", "createdByName", "updatedByName") select v.id::uuid, v.name, v.link::uuid, 'EPI fixture', 'EPI fixture' from (values ('${rows.own}', '${RUN}-own', '${tehranOwn}'), ('${rows.other}', '${RUN}-other', '${esfahanOther}'), ('${rows.deletedTarget}', '${RUN}-deleted', '${tehranDeletedTarget}'), ('${rows.unlinked}', '${RUN}-unlinked', null)) as v(id, name, link);`);
    psql(`update ${T('_epiWorkRecord')} set "deletedAt" = now() where id = '${tehranDeletedTarget}';`);
    await applyRoleGrants(admin, ledger, 'tehran', { plainObject: 'rw' });

    try {
      const list = await gql(tehran, `query { epiPlainRecords(filter: { name: { like: "${RUN}-%" } }) { edges { node { id name linkedWork { id name } } } } }`);
      const visible = (list.data?.epiPlainRecords?.edges ?? []).map(({ node }) => node);
      const visibleIds = visible.map((node) => node.id).sort();

      check('a3.reference-read-requires-live-readable-target', 'A3', !isDenied(list) && JSON.stringify(visibleIds) === JSON.stringify([rows.own, rows.unlinked].sort()) && visible.find((node) => node.id === rows.own)?.linkedWork?.name === 'EPI-T-0030', { visible: visible.map((node) => node.name), error: errorText(list).slice(0, 140) });

      const esfahanList = await totalCount(esfahan, 'epiPlainRecords', { name: { like: `${RUN}-%` } });

      check('a3.reference-host-needs-its-own-base-permission', 'A3', closed(esfahanList), esfahanList);

      const update = (id, data) => gql(tehran, `mutation($id: UUID!, $data: EpiPlainRecordUpdateInput!) { updateEpiPlainRecord(id: $id, data: $data) { id } }`, { id, data });
      const detachOther = await update(rows.other, { linkedWorkId: null });
      const detachDeleted = await update(rows.deletedTarget, { linkedWorkId: null });
      const renameOwn = await update(rows.own, { name: `${RUN}-own-renamed` });
      const linkUnlinked = await update(rows.unlinked, { linkedWorkId: esfahanOther });
      const linkOwn = await update(rows.unlinked, { linkedWorkId: tehranOwn });
      const linkState = psql(`select string_agg(name || '=' || coalesce("linkedWorkId"::text, 'null'), ',' order by name) from ${T('_epiPlainRecord')} where id in (${Object.values(rows).map((id) => `'${id}'`).join(', ')});`);

      check('a3.reference-writes-guarded-including-detach', 'A3', isDenied(detachOther) && isDenied(detachDeleted) && isDenied(renameOwn) && isDenied(linkUnlinked) && isDenied(linkOwn) && linkState === [`${RUN}-deleted=${tehranDeletedTarget}`, `${RUN}-other=${esfahanOther}`, `${RUN}-own=${tehranOwn}`, `${RUN}-unlinked=null`].join(','), { detachOther: errorText(detachOther).slice(0, 90), detachDeleted: errorText(detachDeleted).slice(0, 90), renameOwn: errorText(renameOwn).slice(0, 90), linkOther: errorText(linkUnlinked).slice(0, 90), linkOwn: errorText(linkOwn).slice(0, 90), linkState });

      const nested = await gql(tehran, `query($id: UUID!) { epiWorkRecords(filter: { id: { eq: $id } }) { edges { node { name epiPlainLinks { edges { node { name } } } } } } }`, { id: tehranOwn });
      const nestedNames = (nested.data?.epiWorkRecords?.edges?.[0]?.node?.epiPlainLinks?.edges ?? []).map(({ node }) => node.name);

      check('a3.reverse-nested-reference-scoped', 'A3', !isDenied(nested) && JSON.stringify(nestedNames) === JSON.stringify([`${RUN}-own`]), { nestedNames, error: errorText(nested).slice(0, 120) });

      const restoreTarget = await gql(operator, `mutation($id: UUID!) { restoreEpiWorkRecord(id: $id) { id } }`, { id: tehranDeletedTarget });

      check('a3.soft-deleted-scoped-target-stays-unrestorable-by-api', 'A3', isDenied(restoreTarget), errorText(restoreTarget).slice(0, 120));

      const registration = await declare(admin, 'registerEntityPermissionScopeBinding', { scopeFieldMetadataId: ledger.fields.workRecordScope.id });

      check('a3.binding-reregistration-refused-while-references-exist', 'A3', /already linked/.test(errorText(registration)), errorText(registration).slice(0, 160));
    } finally {
      await applyRoleGrants(admin, ledger, 'tehran');
      psql(`update ${T('_epiWorkRecord')} set "deletedAt" = null where id = '${tehranDeletedTarget}';`);
      psql(`delete from ${T('_epiPlainRecord')} where id in (${Object.values(rows).map((id) => `'${id}'`).join(', ')}) and name like '${RUN}-%';`);
    }
  }

  // ---------------- A4 team proof ----------------
  if (runs('A4')) {
    const TEHRAN = scopeCount(tehranScopeId);
    const ESFAHAN = scopeCount(esfahanScopeId);
    const target = recordIdByName('EPI-T-0020');
    const members = { tehran: ledger.users.tehran.workspaceMemberId, tehranB: ledger.users.tehranB.workspaceMemberId };
    const roleOf = (userKey) => psql(`select r.label from core."roleTarget" rt join core.role r on r.id = rt."roleId" where rt."userWorkspaceId" = '${ledger.users[userKey].userWorkspaceId}';`);
    const counts = { tehran: await totalCount(tehran, 'epiWorkRecords'), tehranB: await totalCount(tehranB, 'epiWorkRecords') };

    check('a4.two-users-same-role-same-scope', 'A4', roleOf('tehran') === 'EPI-POC Tehran' && roleOf('tehranB') === 'EPI-POC Tehran' && countOf(counts.tehran) === TEHRAN && countOf(counts.tehranB) === TEHRAN, { roles: [roleOf('tehran'), roleOf('tehranB')], counts });

    const update = (token, id, data) => gql(token, `mutation($id: UUID!, $data: EpiWorkRecordUpdateInput!) { updateEpiWorkRecord(id: $id, data: $data) { id name } }`, { id, data });
    const read = async (token) => (await gql(token, `query($id: UUID!) { epiWorkRecord(filter: { id: { eq: $id } }) { name progressNote assigneeId scopeId } }`, { id: target })).data?.epiWorkRecord;
    const rowState = () => {
      const [progressNote, name, assigneeId, scopeId, updatedBy] = psql(`select coalesce("progressNote", '') || '|' || name || '|' || "assigneeId" || '|' || "scopeId" || '|' || "updatedByWorkspaceMemberId" from ${T('_epiWorkRecord')} where id = '${target}';`).split('|');

      return { progressNote, name, assigneeId, scopeId, updatedBy };
    };
    const noteByB = `${RUN} B: called customer`;
    const nameByA = `EPI-T-0020 ${RUN} A follow-up`;

    // A is the assignee; B changes one field, A sees it and changes another
    const assignedToA = rowState().assigneeId === members.tehran;
    const byB = await update(tehranB, target, { progressNote: noteByB });
    const afterB = rowState();
    const seenByA = await read(tehran);
    const byA = await update(tehran, target, { name: nameByA });
    const afterA = rowState();
    const seenByB = await read(tehranB);

    check('a4.team-members-share-assigned-record-sql-confirmed', 'A4', assignedToA && !isDenied(byB) && afterB.progressNote === noteByB && afterB.updatedBy === members.tehranB && seenByA?.progressNote === noteByB && !isDenied(byA) && afterA.name === nameByA && afterA.progressNote === noteByB && afterA.updatedBy === members.tehran && seenByB?.name === nameByA && seenByB?.progressNote === noteByB && afterA.assigneeId === members.tehran && afterA.scopeId === tehranScopeId, { assignedToA, afterB: { progressNote: afterB.progressNote, updatedByB: afterB.updatedBy === members.tehranB }, seenByA: seenByA?.progressNote, afterA: { name: afterA.name, updatedByA: afterA.updatedBy === members.tehran, assigneeUnchanged: afterA.assigneeId === members.tehran, scopeUnchanged: afterA.scopeId === tehranScopeId }, seenByB });

    await update(tehran, target, { name: 'EPI-T-0020', progressNote: null });

    const esfahanUpdate = await update(esfahan, target, { name: `${RUN}-esfahan` });
    const esfahanRead = await gql(esfahan, `query($id: UUID!) { epiWorkRecord(filter: { id: { eq: $id } }) { name } }`, { id: target });

    check('a4.other-team-refused', 'A4', isDenied(esfahanUpdate) && !esfahanRead.data?.epiWorkRecord && psql(`select name from ${T('_epiWorkRecord')} where id = '${target}';`) === 'EPI-T-0020', { update: errorText(esfahanUpdate).slice(0, 120) });

    const supervisorRole = psql(`select string_agg(o."nameSingular" || ':' || p."canReadObjectRecords" || '/' || p."canUpdateObjectRecords", ',' order by o."nameSingular") from core."objectPermission" p join core."objectMetadata" o on o.id = p."objectMetadataId" where p."roleId" = '${ledger.roles.supervisor.id}';`);
    const supervisorRead = await totalCount(supervisor, 'epiWorkRecords');
    const supervisorUpdate = await update(supervisor, target, { name: `${RUN}-supervisor` });
    const supervisorBulk = await gql(supervisor, `mutation { updateEpiWorkRecords(filter: { name: { eq: "EPI-E-0020" } }, data: { name: "${RUN}-supervisor-bulk" }) { id } }`);

    check('a4.supervisor-base-update-true-anchors-read-only', 'A4', /epiWorkRecord:true\/true/.test(supervisorRole) && /epiSalesTehran:true\/false/.test(supervisorRole) && countOf(supervisorRead) === TEHRAN + ESFAHAN && isDenied(supervisorUpdate) && (isDenied(supervisorBulk) || supervisorBulk.data?.updateEpiWorkRecords?.length === 0) && psql(`select count(*) from ${T('_epiWorkRecord')} where name like '${RUN}-supervisor%';`) === '0', { supervisorRole, supervisorRead, update: errorText(supervisorUpdate).slice(0, 100), bulk: errorText(supervisorBulk).slice(0, 100) || { updatedRows: supervisorBulk.data?.updateEpiWorkRecords?.length } });

    const noBaseRead = await totalCount(noBase, 'epiWorkRecords');

    check('a4.no-base-permission-denied', 'A4', noBaseRead.denied === true, noBaseRead);

    await applyRoleGrants(admin, ledger, 'tehran', { tehranAnchor: 'r' });
    const readOnlyAnchor = { read: await totalCount(tehranB, 'epiWorkRecords'), update: await update(tehranB, target, { name: `${RUN}-ro` }) };
    await applyRoleGrants(admin, ledger, 'tehran', { tehranAnchor: 'none' });
    const revoked = { a: await totalCount(tehran, 'epiWorkRecords'), b: await totalCount(tehranB, 'epiWorkRecords') };
    await applyRoleGrants(admin, ledger, 'tehran');
    const restored = { a: await totalCount(tehran, 'epiWorkRecords'), b: await totalCount(tehranB, 'epiWorkRecords') };

    check('a4.revoke-removes-team-override-for-both-members', 'A4', countOf(readOnlyAnchor.read) === TEHRAN && isDenied(readOnlyAnchor.update) && closed(revoked.a) && closed(revoked.b) && countOf(restored.a) === TEHRAN && countOf(restored.b) === TEHRAN, { readOnlyAnchor: { read: readOnlyAnchor.read, update: errorText(readOnlyAnchor.update).slice(0, 80) }, revoked, restored });

    const anchorOverrideRows = () => psql(`select count(*) from core."objectPermission" where "roleId" = '${ledger.roles.tehran.id}' and "objectMetadataId" = '${ledger.objects.tehranAnchor.id}';`);

    await applyRoleGrants(admin, ledger, 'tehran', { tehranAnchor: 'omit' });
    const removedRows = anchorOverrideRows();
    const removed = { a: await totalCount(tehran, 'epiWorkRecords'), b: await totalCount(tehranB, 'epiWorkRecords'), bUpdate: await update(tehranB, target, { name: `${RUN}-no-override` }) };
    await applyRoleGrants(admin, ledger, 'tehran');
    const reinstated = { rows: anchorOverrideRows(), a: await totalCount(tehran, 'epiWorkRecords') };

    check('a4.removing-explicit-override-row-closes-team', 'A4', removedRows === '0' && closed(removed.a) && closed(removed.b) && isDenied(removed.bUpdate) && reinstated.rows === '1' && countOf(reinstated.a) === TEHRAN, { removedRows, removed: { a: removed.a, b: removed.b, bUpdate: errorText(removed.bUpdate).slice(0, 80) }, reinstated });
  }

  // ---------------- A5 concurrency and worker ----------------
  if (runs('A5')) {
    const TEHRAN = scopeCount(tehranScopeId);
    const observations = [];
    let toggling = true;

    const reader = async (token, label) => {
      while (toggling) {
        const result = await gql(token, `query { epiWorkRecords(first: 60, orderBy: [{ name: AscNullsFirst }]) { totalCount edges { node { name scopeId } } } }`);
        const connection = result.data?.epiWorkRecords;

        observations.push({
          label,
          denied: isDenied(result),
          total: connection?.totalCount ?? null,
          leaked: (connection?.edges ?? []).filter(({ node }) => node.scopeId !== tehranScopeId).length,
        });
      }
    };

    const readers = [reader(tehran, 'tehran'), reader(tehranB, 'tehranB'), reader(tehran, 'tehran-2')];

    for (let round = 0; round < 10; round += 1) {
      await applyRoleGrants(admin, ledger, 'tehran', { tehranAnchor: 'none' });
      await sleep(250);
      await applyRoleGrants(admin, ledger, 'tehran');
      await sleep(250);
    }

    toggling = false;
    await Promise.all(readers);
    const finalCount = await totalCount(tehran, 'epiWorkRecords');
    const totals = [...new Set(observations.map((entry) => (entry.denied ? 'denied' : entry.total)))];

    check('a5.concurrent-revoke-loop-never-partial-or-leaking', 'A5', observations.length > 30 && observations.every((entry) => entry.leaked === 0) && totals.every((value) => value === 'denied' || value === 0 || value === TEHRAN) && countOf(finalCount) === TEHRAN, { observations: observations.length, distinctTotals: totals, leaked: observations.reduce((sum, entry) => sum + entry.leaked, 0) });

    // a change is committed when its mutation returns; requests that start
    // after that point and finish before the next change starts must see the
    // committed state, while requests straddling a change may use either
    const windows = [];
    let openWindow = { state: 'open', from: Date.now() };
    const startChange = () => {
      openWindow.to = Date.now();
      windows.push(openWindow);
    };
    const commitChange = (state, change) => {
      openWindow = { state, change, from: Date.now() };
    };
    const writeTargets = psql(`select id from ${T('_epiWorkRecord')} where "scopeId" = '${tehranScopeId}' and "deletedAt" is null and name like 'EPI-T-%' and name not in ('EPI-T-0001', 'EPI-T-0020') order by name;`).split('\n');
    const timed = [];
    let running = true;
    let writeIndex = 0;

    const timedReader = async (token, label) => {
      while (running) {
        const startedAt = Date.now();
        const result = await gql(token, `query { epiWorkRecords(first: 60) { totalCount edges { node { scopeId } } } }`);
        const connection = result.data?.epiWorkRecords;

        timed.push({ kind: 'read', label, startedAt, endedAt: Date.now(), denied: isDenied(result), total: connection?.totalCount ?? null, leaked: (connection?.edges ?? []).filter(({ node }) => node.scopeId !== tehranScopeId).length });
      }
    };
    const timedWriter = async (token, label) => {
      while (running && writeIndex < writeTargets.length) {
        const id = writeTargets[writeIndex];
        const note = `${RUN}-W${writeIndex}`;

        writeIndex += 1;
        const startedAt = Date.now();
        const result = await gql(token, `mutation($id: UUID!, $note: String) { updateEpiWorkRecord(id: $id, data: { progressNote: $note }) { id } }`, { id, note });

        timed.push({ kind: 'write', label, id, note, startedAt, endedAt: Date.now(), accepted: !isDenied(result) && result.data?.updateEpiWorkRecord?.id === id });
      }
    };
    const workers = [timedReader(tehran, 'tehran'), timedReader(tehranB, 'tehranB'), timedWriter(tehranB, 'tehranB-writer'), timedWriter(tehran, 'tehran-writer')];
    const changes = [
      ...Array.from({ length: 8 }, () => [['closed', 'role-revoke', () => applyRoleGrants(admin, ledger, 'tehran', { tehranAnchor: 'none' })], ['open', 'role-regrant', () => applyRoleGrants(admin, ledger, 'tehran')]]),
      ...Array.from({ length: 4 }, () => [['closed', 'binding-retire', () => declare(admin, 'retireEntityPermissionScopeSubject', { objectMetadataId: ledger.objects.workRecord.id })], ['open', 'binding-register', () => declare(admin, 'registerEntityPermissionScopeBinding', { scopeFieldMetadataId: ledger.fields.workRecordScope.id })]]),
    ].flat();
    const changeErrors = [];

    await sleep(600);

    for (const [state, change, action] of changes) {
      startChange();
      const result = await action();

      if (result && isDenied(result)) changeErrors.push(`${change}: ${errorText(result).slice(0, 100)}`);
      commitChange(state, change);
      await sleep(700);
    }

    startChange();
    running = false;
    await Promise.all(workers);

    const windowOf = (entry) => windows.find((window) => entry.startedAt >= window.from && entry.endedAt <= window.to);
    const persistedNotes = new Set(psql(`select "progressNote" from ${T('_epiWorkRecord')} where "progressNote" like '${RUN}-W%';`).split('\n').filter(Boolean));
    const classified = timed.map((entry) => ({ ...entry, window: windowOf(entry)?.state ?? 'straddling' }));
    const reads = classified.filter((entry) => entry.kind === 'read');
    const writes = classified.filter((entry) => entry.kind === 'write');
    const closedReadsOpened = reads.filter((entry) => entry.window === 'closed' && !(entry.denied || entry.total === 0));
    const openReadsDenied = reads.filter((entry) => entry.window === 'open' && entry.total !== TEHRAN);
    const closedWritesAccepted = writes.filter((entry) => entry.window === 'closed' && (entry.accepted || persistedNotes.has(entry.note)));
    const openWritesLost = writes.filter((entry) => entry.window === 'open' && !(entry.accepted && persistedNotes.has(entry.note)));
    const acceptedNotPersisted = writes.filter((entry) => entry.accepted !== persistedNotes.has(entry.note));
    const tally = (entries, window) => entries.filter((entry) => entry.window === window).length;
    const summary = {
      changes: changes.length,
      changeErrors,
      reads: { total: reads.length, closed: tally(reads, 'closed'), open: tally(reads, 'open'), straddling: tally(reads, 'straddling'), leakedRows: reads.reduce((sum, entry) => sum + entry.leaked, 0), distinctTotals: [...new Set(reads.map((entry) => (entry.denied ? 'denied' : entry.total)))] },
      writes: { total: writes.length, closed: tally(writes, 'closed'), open: tally(writes, 'open'), straddling: tally(writes, 'straddling'), straddlingAccepted: writes.filter((entry) => entry.window === 'straddling' && entry.accepted).length },
      violations: { closedReadsOpened: closedReadsOpened.length, openReadsDenied: openReadsDenied.length, closedWritesAccepted: closedWritesAccepted.length, openWritesLost: openWritesLost.length, acceptedNotPersisted: acceptedNotPersisted.length },
    };
    const afterChanges = await totalCount(tehran, 'epiWorkRecords');

    check('a5.concurrent-role-and-binding-changes-with-reads-and-writes-linearized', 'A5', changeErrors.length === 0 && summary.reads.closed > 20 && summary.reads.open > 20 && summary.writes.closed > 5 && summary.writes.open > 5 && summary.reads.leakedRows === 0 && Object.values(summary.violations).every((count) => count === 0) && countOf(afterChanges) === TEHRAN, summary);

    const restart = await restartServerAndWorker();
    const freshTokens = { tehran: await mint(secrets.users.tehran.email, secrets.users.tehran.password), esfahan: await mint(secrets.users.esfahan.email, secrets.users.esfahan.password) };
    const afterRestart = { tehran: await totalCount(freshTokens.tehran, 'epiWorkRecords'), esfahan: await totalCount(freshTokens.esfahan, 'epiWorkRecords'), oldToken: await totalCount(tehran, 'epiWorkRecords') };

    check('a5.restart-preserves-declared-scope', 'A5', restart.healthy && countOf(afterRestart.tehran) === TEHRAN && countOf(afterRestart.esfahan) === scopeCount(esfahanScopeId) && countOf(afterRestart.oldToken) === TEHRAN, { restart, afterRestart });

    // the worker consumes record events: an unscoped create must reach the
    // timeline through it, a scoped create must not emit anything
    const plainCreate = await gql(operator, `mutation($data: EpiPlainRecordCreateInput!) { createEpiPlainRecord(data: $data) { id } }`, { data: { name: `${RUN}-worker-plain` } });
    const workCreate = await gql(tehran, `mutation($data: EpiWorkRecordCreateInput!) { createEpiWorkRecord(data: $data) { id } }`, { data: { name: `${RUN}-worker-work`, scopeId: tehranScopeId } });
    const plainId = plainCreate.data?.createEpiPlainRecord?.id;
    const workId = workCreate.data?.createEpiWorkRecord?.id;

    ledger.hardening = { ...(ledger.hardening ?? {}), workerPlainId: plainId, workerWorkId: workId };
    saveLedger(ledger);

    let plainTimeline = 0;

    for (let attempt = 0; attempt < 20 && plainTimeline === 0; attempt += 1) {
      await sleep(1500);
      plainTimeline = sqlCount(`select count(*) from ${T('timelineActivity')} where "targetEpiPlainRecordId" = '${plainId}';`);
    }

    const workTimeline = sqlCount(`select count(*) from ${T('timelineActivity')} where "targetEpiWorkRecordId" = '${workId}';`);

    check('a5.worker-processes-unscoped-events-and-receives-none-for-scoped', 'A5', isDefined(plainId) && isDefined(workId) && plainTimeline > 0 && workTimeline === 0, { plainTimeline, workTimeline });
  }

  // ---------------- A6 secondary paths ----------------
  if (runs('A6')) {
    const workflow = await gqlOrThrow(admin, `mutation($data: WorkflowCreateInput!) { createWorkflow(data: $data) { id } }`, { data: { name: `${RUN} scoped find` } });
    const workflowId = workflow.createWorkflow.id;

    ledger.hardening = { ...(ledger.hardening ?? {}), workflowIds: [...(ledger.hardening?.workflowIds ?? []), workflowId], workflowRunIds: ledger.hardening?.workflowRunIds ?? [] };
    saveLedger(ledger);

    const versionId = (await gqlOrThrow(admin, `query($id: UUID!) { workflow(filter: { id: { eq: $id } }) { versions { edges { node { id } } } } }`, { id: workflowId })).workflow.versions.edges[0].node.id;

    await gqlOrThrow(admin, `mutation($input: UpdateWorkflowVersionTriggerInput!) { updateWorkflowVersionTrigger(input: $input) { trigger } }`, { input: { workflowVersionId: versionId, trigger: { name: 'Manual Trigger', type: 'MANUAL', settings: { outputSchema: {} }, nextStepIds: [], position: { x: 0, y: 0 } } } });

    const addFindStep = async (objectName, x) => {
      const before = (await gqlOrThrow(admin, `query($id: UUID!) { workflowVersion(filter: { id: { eq: $id } }) { steps } }`, { id: versionId })).workflowVersion.steps ?? [];

      await gqlOrThrow(admin, `mutation($input: CreateWorkflowVersionStepInput!) { createWorkflowVersionStep(input: $input) { stepsDiff } }`, { input: { workflowVersionId: versionId, stepType: 'FIND_RECORDS', parentStepId: 'trigger', position: { x, y: 0 } } });

      const steps = (await gqlOrThrow(admin, `query($id: UUID!) { workflowVersion(filter: { id: { eq: $id } }) { steps } }`, { id: versionId })).workflowVersion.steps;
      const step = steps.find((candidate) => !before.some((existing) => existing.id === candidate.id));

      await gqlOrThrow(admin, `mutation($input: UpdateWorkflowVersionStepInput!) { updateWorkflowVersionStep(input: $input) { id } }`, { input: { workflowVersionId: versionId, step: { ...step, settings: { ...step.settings, input: { ...step.settings.input, objectName, limit: 5 } } } } });

      return step.id;
    };

    const plainStepId = await addFindStep('epiPlainRecord', 200);
    const scopedStepId = await addFindStep('epiWorkRecord', 400);
    const run = await gqlOrThrow(admin, `mutation($input: RunWorkflowVersionInput!) { runWorkflowVersion(input: $input) { workflowRunId } }`, { input: { workflowVersionId: versionId, payload: {} } });
    const workflowRunId = run.runWorkflowVersion.workflowRunId;

    ledger.hardening.workflowRunIds.push(workflowRunId);
    saveLedger(ledger);

    let workflowRun;

    for (let attempt = 0; attempt < 40; attempt += 1) {
      await sleep(1500);
      workflowRun = (await gql(admin, `query($id: UUID!) { workflowRun(filter: { id: { eq: $id } }) { status state } }`, { id: workflowRunId })).data?.workflowRun;

      if (workflowRun && !['NOT_STARTED', 'ENQUEUED', 'RUNNING'].includes(workflowRun.status)) break;
    }

    const stepInfos = workflowRun?.state?.stepInfos ?? {};
    const scopedStep = stepInfos[scopedStepId] ?? {};
    const plainStep = stepInfos[plainStepId] ?? {};
    const plainRows = sqlCount(`select count(*) from ${T('_epiPlainRecord')} where "deletedAt" is null;`);

    // a manual run acts as its initiator's role (here the broad-default admin
    // without anchor grants); a run without an initiator falls back to the
    // workspace admin role, so the roleless refusal is only reachable when
    // that role is missing and stays covered by the unit test
    check('a6.automation-run-in-worker-is-scoped-by-initiator-role', 'A6', workflowRun?.status === 'COMPLETED' && plainStep.status === 'SUCCESS' && plainStep.result?.all?.length === plainRows && plainRows > 0 && scopedStep.status === 'SUCCESS' && String(scopedStep.result?.totalCount) === '0' && (scopedStep.result?.all ?? []).length === 0, { runStatus: workflowRun?.status, plainRows: plainStep.result?.all?.length, scopedTotal: scopedStep.result?.totalCount });

    const filesField = await gql(admin, `mutation($input: CreateOneFieldMetadataInput!) { createOneField(input: $input) { id } }`, { input: { field: { isLabelSyncedWithName: false, objectMetadataId: ledger.objects.followUp.id, type: 'FILES', name: 'epiFiles', label: 'EPI files', settings: { maxNumberOfValues: 5 } } } }, 'metadata');
    const filesFieldId = filesField.data?.createOneField?.id;
    const withFiles = { tehran: await totalCount(tehran, 'epiFollowUps'), operator: await totalCount(operator, 'epiFollowUps') };

    if (filesFieldId) {
      await gqlOrThrow(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: filesFieldId, update: { isActive: false } } }, 'metadata');
      await gqlOrThrow(admin, `mutation($input: DeleteOneFieldInput!) { deleteOneField(input: $input) { id } }`, { input: { id: filesFieldId } }, 'metadata');
    }

    const withoutFiles = await totalCount(tehran, 'epiFollowUps');

    check('a6.files-field-on-bound-object-fails-closed', 'A6', isDefined(filesFieldId) && closed(withFiles.tehran) && closed(withFiles.operator) && countOf(withoutFiles) > 0, { created: isDefined(filesFieldId), withFiles, withoutFiles, error: errorText(filesField).slice(0, 120) });

    const attachmentOnWork = await gql(tehran, `mutation($data: AttachmentCreateInput!) { createAttachment(data: $data) { id } }`, { data: { name: `${RUN}-file`, targetEpiWorkRecordId: recordIdByName('EPI-T-0001') } });

    check('a6.attachment-link-to-scoped-record-refused', 'A6', isDenied(attachmentOnWork) && sqlCount(`select count(*) from ${T('attachment')} where name = '${RUN}-file';`) === 0, errorText(attachmentOnWork).slice(0, 140));

    const asyncFlag = psql(`select coalesce((select value::text from core."featureFlag" where "workspaceId" = '${WORKSPACE_ID}' and key = 'IS_ASYNC_CSV_EXPORT_ENABLED'), 'absent');`);
    const asyncExport = async (token) => {
      const response = await request({ url: `${BASE}/metadata`, token, headers: { Accept: 'text/event-stream' }, body: { query: `subscription($input: CreateRecordExportInput!) { exportRecords(input: $input) { __typename } }`, variables: { input: { objectMetadataId: ledger.objects.workRecord.id, fieldMetadataIds: [ledger.fields.workRecordScope.id] } } } });

      return { status: response.status, body: JSON.stringify(response.json).slice(0, 400) };
    };
    const asyncAdmin = await asyncExport(admin);
    const asyncMember = await asyncExport(tehran);

    check('a6.async-export-refused', 'A6', asyncFlag !== 'true' && /Asynchronous CSV export is not enabled/.test(asyncAdmin.body) && /not enabled|permission/i.test(asyncMember.body) && ![asyncAdmin, asyncMember].some(({ body }) => body.includes('EPI-')), { asyncFlag, asyncAdmin, asyncMember });
  }

  // destroys the follow-up binding field, so it only runs when named
  if (only.includes('A1delete')) {
    const TEHRAN = scopeCount(tehranScopeId);
    const followUpId = psql(`select id from ${T('_epiFollowUp')} where "deletedAt" is null and "scopeId" = '${tehranScopeId}' order by "createdAt" limit 1;`);
    const followUpState = async () => {
      const byId = await gql(tehran, `query($id: UUID!) { epiFollowUp(filter: { id: { eq: $id } }) { id } }`, { id: followUpId });
      const write = await gql(tehran, `mutation($id: UUID!) { updateEpiFollowUp(id: $id, data: { name: "${RUN}-follow-up" }) { id } }`, { id: followUpId });

      return { tehran: await totalCount(tehran, 'epiFollowUps'), operator: await totalCount(operator, 'epiFollowUps'), byId: Boolean(byId.data?.epiFollowUp), write: !isDenied(write), tehranWork: await totalCount(tehran, 'epiWorkRecords') };
    };
    const before = await followUpState();
    const deactivate = await gql(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: ledger.fields.followUpScope.id, update: { isActive: false } } }, 'metadata');
    const deleted = await gql(admin, `mutation($input: DeleteOneFieldInput!) { deleteOneField(input: $input) { id } }`, { input: { id: ledger.fields.followUpScope.id } }, 'metadata');
    const fieldRows = psql(`select count(*) from core."fieldMetadata" where id = '${ledger.fields.followUpScope.id}';`);
    const after = await followUpState();

    check('a1.scope-field-delete-fails-closed', 'A1', countOf(before.tehran) > 0 && before.byId && !isDenied(deactivate) && !isDenied(deleted) && fieldRows === '0' && closed(after.tehran) && closed(after.operator) && !after.byId && !after.write && countOf(after.tehranWork) === TEHRAN, { before, deactivate: errorText(deactivate).slice(0, 100), deleted: errorText(deleted).slice(0, 100), fieldRows, after });
  }

  evidence.finishedAt = new Date().toISOString();
  evidence.summary = evidence.checks.reduce((summary, entry) => {
    summary[entry.finding] = summary[entry.finding] ?? { total: 0, passed: 0 };
    summary[entry.finding].total += 1;
    summary[entry.finding].passed += entry.pass ? 1 : 0;

    return summary;
  }, {});
  fs.writeFileSync(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence.summary));

  if (evidence.checks.some((entry) => !entry.pass)) process.exit(1);
};

const isDefined = (value) => value !== undefined && value !== null;

main().catch((error) => {
  console.error('HARDENING_FAIL', String(error?.stack ?? error).slice(0, 1500));
  process.exit(1);
});
