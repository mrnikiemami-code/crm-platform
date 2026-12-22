#!/usr/bin/env node
// Reproduces architect findings A1/A2/A3 against the marker-based artifact,
// using only the EPI fixtures from the ledger. EPI_REPRO_ONLY=A1all,A1one,
// A2plain,A2dup,A3 reruns selected sections and merges them into the evidence
const fs = require('node:fs');
const path = require('node:path');

const {
  WORKSPACE_ID,
  WORKSPACE_SCHEMA,
  EVIDENCE_DIR,
  loadLedger,
  saveLedger,
  loadSecrets,
  psql,
  gql,
  gqlOrThrow,
  mint,
  mintAdmin,
  errorText,
} = require('./epi-poc-lib.cjs');

const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'reproduction-evidence.json');
const T = (table) => `"${WORKSPACE_SCHEMA}"."${table}"`;
const isDenied = (result) => (result.errors?.length ?? 0) > 0;
const marker = `EPI-REPRO-${Date.now()}`;
const only = (process.env.EPI_REPRO_ONLY ?? '').split(',').filter(Boolean);
const runs = (section) => only.length === 0 || only.includes(section);

const evidence = fs.existsSync(EVIDENCE_PATH) && only.length > 0
  ? JSON.parse(fs.readFileSync(EVIDENCE_PATH, 'utf8'))
  : { startedAt: new Date().toISOString(), artifact: process.env.EPI_POC_ARTIFACT ?? 'unspecified', findings: [] };
const record = (id, finding, reproduced, detail) => {
  evidence.findings = evidence.findings.filter((entry) => entry.id !== id);
  evidence.findings.push({ id, finding, reproduced, detail, at: new Date().toISOString() });
  console.log(`${reproduced ? 'REPRODUCED' : 'NOT_REPRODUCED'} ${id} ${JSON.stringify(detail).slice(0, 300)}`);
};

const totalCount = async (token, plural) => {
  const result = await gql(token, `query { ${plural} { totalCount } }`);

  return isDenied(result) ? { denied: true, error: errorText(result).slice(0, 120) } : { count: result.data[plural].totalCount };
};

const main = async () => {
  const ledger = loadLedger();
  const secrets = loadSecrets();
  const admin = await mintAdmin();
  const login = (userKey) => mint(secrets.users[userKey].email, secrets.users[userKey].password);
  const [operator, tehran, broad] = [await login('operator'), await login('tehran'), await login('broad')];

  ledger.repro = ledger.repro ?? { workRecordIds: [], registryIds: [], noteIds: [], noteTargetIds: [] };

  const fieldSettings = (fieldKey) => JSON.parse(psql(`select settings::text from core."fieldMetadata" where id = '${ledger.fields[fieldKey].id}';`));
  const setSettings = (fieldKey, settings) =>
    gqlOrThrow(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: ledger.fields[fieldKey].id, update: { settings } } }, 'metadata');
  const bound = { workRecordScope: fieldSettings('workRecordScope'), followUpScope: fieldSettings('followUpScope') };
  const withoutMarker = (settings) => Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'entityPermissionScope'));

  if (!bound.workRecordScope.entityPermissionScope || !bound.followUpScope.entityPermissionScope) {
    throw new Error('both binding markers must be present before reproducing');
  }

  const tehranScopeId = ledger.registry.tehran.id;
  const esfahanScopeId = ledger.registry.esfahan.id;
  const tehranRecordId = psql(`select id from ${T('_epiWorkRecord')} where name = 'EPI-T-0005';`);
  const baseline = { broadWork: await totalCount(broad, 'epiWorkRecords'), broadScopes: await totalCount(broad, 'epiAccessScopes') };

  try {
    if (runs('A1all')) {
      // every marker removed -> the index is empty and the gate opens
      await setSettings('workRecordScope', withoutMarker(bound.workRecordScope));
      await setSettings('followUpScope', withoutMarker(bound.followUpScope));

      const openRead = { broadWork: await totalCount(broad, 'epiWorkRecords'), broadScopes: await totalCount(broad, 'epiAccessScopes') };
      const crossInsert = await gql(tehran, `mutation($data: EpiWorkRecordCreateInput!) { createEpiWorkRecord(data: $data) { id } }`, { data: { name: `${marker}-a1-cross-scope`, scopeId: esfahanScopeId } });

      if (!isDenied(crossInsert)) ledger.repro.workRecordIds.push(crossInsert.data.createEpiWorkRecord.id);

      // A3 precondition: a child linked to a scoped record while the gate is open
      const note = await gql(tehran, `mutation($data: NoteCreateInput!) { createNote(data: $data) { id } }`, { data: { title: `${marker}-note-on-scoped-record` } });
      const noteId = note.data?.createNote?.id;
      const noteTarget = noteId ? await gql(tehran, `mutation($data: NoteTargetCreateInput!) { createNoteTarget(data: $data) { id } }`, { data: { noteId, targetEpiWorkRecordId: tehranRecordId } }) : note;
      const noteTargetId = noteTarget.data?.createNoteTarget?.id;

      if (noteId) ledger.repro.noteIds.push(noteId);
      if (noteTargetId) ledger.repro.noteTargetIds.push(noteTargetId);
      saveLedger(ledger);

      record('A1.all-markers-removed', 'A1', openRead.broadWork.count === 2550 && openRead.broadScopes.count >= 2 && !isDenied(crossInsert), {
        baseline,
        openRead,
        tehranCrossScopeInsert: isDenied(crossInsert) ? errorText(crossInsert).slice(0, 120) : 'accepted',
        preLinkedNote: { noteCreated: Boolean(noteId), noteTargetCreated: Boolean(noteTargetId) },
      });
    }

    if (runs('A1one')) {
      // one marker removed -> the business object loses the bound-object write rules
      await setSettings('workRecordScope', withoutMarker(bound.workRecordScope));
      await setSettings('followUpScope', bound.followUpScope);

      // a seeded Tehran record is soft-deleted and restored inside the same window
      const seededId = psql(`select id from ${T('_epiWorkRecord')} where name = 'EPI-T-1300';`);
      const softDelete = await gql(tehran, `mutation($id: UUID!) { deleteEpiWorkRecord(id: $id) { id } }`, { id: seededId });
      const softDeleted = psql(`select ("deletedAt" is not null)::text from ${T('_epiWorkRecord')} where id = '${seededId}';`);
      const restore = await gql(tehran, `mutation($id: UUID!) { restoreEpiWorkRecord(id: $id) { id } }`, { id: seededId });
      const restored = psql(`select ("deletedAt" is null)::text from ${T('_epiWorkRecord')} where id = '${seededId}';`);
      const partialRead = { broadWork: await totalCount(broad, 'epiWorkRecords'), tehranWork: await totalCount(tehran, 'epiWorkRecords') };

      record('A1.one-marker-removed', 'A1', !isDenied(softDelete) && softDeleted === 'true', {
        tehranSoftDeleteOfScopedRecord: isDenied(softDelete) ? errorText(softDelete).slice(0, 120) : 'accepted',
        softDeletedInSql: softDeleted,
        tehranRestore: isDenied(restore) ? errorText(restore).slice(0, 120) : 'accepted',
        restoredInSql: restored,
        partialRead,
      });
    }
  } finally {
    await setSettings('workRecordScope', bound.workRecordScope);
    await setSettings('followUpScope', bound.followUpScope);
  }

  if (runs('A2plain')) {
    // an ordinary custom object acts as an anchor
    const plainScope = await gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${marker}-plain-anchor-scope`, anchorObjectUid: ledger.objects.plainObject.universalIdentifier } });
    const plainScopeId = plainScope.data?.createEpiAccessScope?.id;

    if (plainScopeId) ledger.repro.registryIds.push(plainScopeId);

    const plainRecord = plainScopeId ? await gql(operator, `mutation($data: EpiWorkRecordCreateInput!) { createEpiWorkRecord(data: $data) { id } }`, { data: { name: `${marker}-a2-plain-scoped`, scopeId: plainScopeId } }) : plainScope;
    const plainRecordId = plainRecord.data?.createEpiWorkRecord?.id;

    if (plainRecordId) ledger.repro.workRecordIds.push(plainRecordId);
    saveLedger(ledger);

    const operatorSeesPlain = plainRecordId ? (await gql(operator, `query($id: UUID!) { epiWorkRecord(filter: { id: { eq: $id } }) { id } }`, { id: plainRecordId })).data?.epiWorkRecord?.id === plainRecordId : false;

    record('A2.non-designated-anchor-admitted', 'A2', Boolean(plainScopeId) && Boolean(plainRecordId) && operatorSeesPlain, {
      plainScope: plainScopeId ? 'accepted' : errorText(plainScope).slice(0, 120),
      plainScopedRecord: plainRecordId ? 'accepted' : errorText(plainRecord).slice(0, 120),
      operatorSeesPlainScopedRecord: operatorSeesPlain,
    });
  }

  if (runs('A2dup')) {
    // registry rows are not unique per anchor
    const duplicate = await gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${marker}-duplicate-tehran-scope`, anchorObjectUid: ledger.objects.tehranAnchor.universalIdentifier } });
    const duplicateId = duplicate.data?.createEpiAccessScope?.id;

    if (duplicateId) ledger.repro.registryIds.push(duplicateId);
    saveLedger(ledger);

    const tehranAnchorRows = Number(psql(`select count(*) from ${T('_epiAccessScope')} where "anchorObjectUid" = '${ledger.objects.tehranAnchor.universalIdentifier}' and "deletedAt" is null;`));
    const tehranScopesVisible = await totalCount(tehran, 'epiAccessScopes');

    // every reproduction duplicate is soft-deleted again by the fixture operator
    const duplicateIds = psql(`select id from ${T('_epiAccessScope')} where name like 'EPI-REPRO-%-duplicate-tehran-scope' and "deletedAt" is null;`).split('\n').filter(Boolean);
    const removals = [];

    for (const id of duplicateIds) {
      if (!ledger.repro.registryIds.includes(id)) ledger.repro.registryIds.push(id);
      removals.push(await gql(operator, `mutation($id: UUID!) { deleteEpiAccessScope(id: $id) { id } }`, { id }));
    }
    saveLedger(ledger);

    const liveDuplicatesAfter = Number(psql(`select count(*) from ${T('_epiAccessScope')} where name like 'EPI-REPRO-%-duplicate-tehran-scope' and "deletedAt" is null;`));

    record('A2.duplicate-anchor-row-accepted', 'A2', Boolean(duplicateId) && tehranAnchorRows >= 2, {
      duplicate: duplicateId ? 'accepted' : errorText(duplicate).slice(0, 120),
      liveRowsForTehranAnchor: tehranAnchorRows,
      tehranScopesVisible,
      duplicatesSoftDeletedAfterwards: removals.every((removal) => !isDenied(removal)) && liveDuplicatesAfter === 0,
    });
  }

  if (runs('A3')) {
    // the pre-linked child stays readable through multi-level paths and can be detached
    const noteId = ledger.repro.noteIds.at(-1);
    const noteTargetId = ledger.repro.noteTargetIds.at(-1);

    if (noteId && noteTargetId) {
      const broadNote = await gql(broad, `query($id: UUID!) { note(filter: { id: { eq: $id } }) { id title } }`, { id: noteId });
      const broadTargetBefore = await gql(broad, `query($id: UUID!) { noteTarget(filter: { id: { eq: $id } }) { id } }`, { id: noteTargetId });
      const detach = await gql(tehran, `mutation($id: UUID!, $data: NoteTargetUpdateInput!) { updateNoteTarget(id: $id, data: $data) { id } }`, { id: noteTargetId, data: { targetEpiWorkRecordId: null } });
      const detachedInSql = psql(`select ("targetEpiWorkRecordId" is null)::text from ${T('noteTarget')} where id = '${noteTargetId}';`);
      const broadTargetAfter = await gql(broad, `query($id: UUID!) { noteTarget(filter: { id: { eq: $id } }) { id } }`, { id: noteTargetId });

      record('A3.pre-linked-child-and-detach', 'A3', broadNote.data?.note?.id === noteId || (!isDenied(detach) && detachedInSql === 'true'), {
        broadReadsNoteOfScopedRecord: broadNote.data?.note?.id === noteId,
        broadReadsLinkBeforeDetach: broadTargetBefore.data?.noteTarget?.id === noteTargetId,
        tehranDetach: isDenied(detach) ? errorText(detach).slice(0, 120) : 'accepted',
        detachedInSql,
        broadReadsLinkAfterDetach: broadTargetAfter.data?.noteTarget?.id === noteTargetId,
      });
    } else {
      record('A3.pre-linked-child-and-detach', 'A3', false, { reason: 'pre-linked note could not be created while the gate was open' });
    }
  }

  const markersRestored = psql(`select count(*) from core."fieldMetadata" where "workspaceId" = '${WORKSPACE_ID}' and settings ? 'entityPermissionScope';`);

  evidence.markersRestored = markersRestored === '2';
  evidence.finishedAt = new Date().toISOString();
  fs.writeFileSync(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`);

  if (!evidence.markersRestored) process.exit(1);
};

main().catch((error) => {
  console.error('REPRO_FAIL', String(error?.stack ?? error).slice(0, 1500));
  process.exit(1);
});
