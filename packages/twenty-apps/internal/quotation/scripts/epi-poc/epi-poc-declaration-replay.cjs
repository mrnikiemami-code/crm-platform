#!/usr/bin/env node
// Post-deploy replay on the marker-era fixtures: markers must be inert, and the
// protected declaration must refuse registration while legacy links exist.
const fs = require('node:fs');
const path = require('node:path');

const {
  WORKSPACE_SCHEMA,
  EVIDENCE_DIR,
  loadLedger,
  loadSecrets,
  psql,
  gql,
  gqlOrThrow,
  mint,
  mintAdmin,
  errorText,
} = require('./epi-poc-lib.cjs');

const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'declaration-replay-evidence.json');
const evidence = { startedAt: new Date().toISOString(), checks: [] };
const check = (id, pass, detail) => {
  evidence.checks.push({ id, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail).slice(0, 300)}`);
};

const DECLARATION = `query { entityPermissionScopeDeclaration }`;
const mutate = (admin, name, args) =>
  gql(
    admin,
    `mutation(${Object.keys(args).map((key) => `$${key}: UUID!`).join(', ')}) { ${name}(${Object.keys(args).map((key) => `${key}: $${key}`).join(', ')}) }`,
    args,
    'metadata',
  );

const main = async () => {
  const ledger = loadLedger();
  const secrets = loadSecrets();
  const admin = await mintAdmin();
  const tehran = await mint(secrets.users.tehran.email, secrets.users.tehran.password);

  const before = await gqlOrThrow(admin, DECLARATION, undefined, 'metadata');
  check('replay.declaration-absent', before.entityPermissionScopeDeclaration?.status === 'absent', before.entityPermissionScopeDeclaration);

  const markerCount = psql(`select count(*) from core."fieldMetadata" where id in ('${ledger.fields.workRecordScope.id}', '${ledger.fields.followUpScope.id}') and settings ? 'entityPermissionScope';`);
  const visible = await gql(tehran, `query { epiWorkRecords(filter: { name: { like: "EPI-E-%" } }) { totalCount } }`);
  // without a declaration the scope is unregistered: native permissions apply
  // and leftover markers must change nothing
  check('replay.markers-inert', markerCount === '2' && visible.data?.epiWorkRecords?.totalCount === 1250, { markerCount, tehranSeesEsfahan: visible.data?.epiWorkRecords?.totalCount, error: errorText(visible).slice(0, 120) });

  const nonUnique = await mutate(admin, 'registerEntityPermissionScopeRegistry', { registryObjectMetadataId: ledger.objects.registry.id, anchorFieldMetadataId: ledger.fields.anchorObjectUid.id });
  check('replay.registry-refused-while-legacy-links-or-non-unique', /refused/.test(errorText(nonUnique)), errorText(nonUnique).slice(0, 240));

  const readIndex = () => psql(`select indexdef from pg_indexes where schemaname = '${WORKSPACE_SCHEMA}' and tablename = '_epiAccessScope' and indexdef ilike '%anchorObjectUid%';`);

  // the A2 reproduction left a second (soft-deleted) Tehran row, so the native
  // unique index must refuse and the registry must stay unregistrable
  const duplicateAnchors = psql(`select count(*) from ${`"${WORKSPACE_SCHEMA}"."_epiAccessScope"`} group by "anchorObjectUid" having count(*) > 1 limit 1;`);
  const makeUnique = await gql(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: ledger.fields.anchorObjectUid.id, update: { isUnique: true } } }, 'metadata');
  check('replay.unique-index-refuses-duplicate-anchor-rows', duplicateAnchors !== '' && /23505|duplicated/.test(errorText(makeUnique)) && !/UNIQUE/i.test(readIndex()), { duplicateRowsForOneAnchor: duplicateAnchors, error: errorText(makeUnique).slice(0, 200) });

  const registry = await mutate(admin, 'registerEntityPermissionScopeRegistry', { registryObjectMetadataId: ledger.objects.registry.id, anchorFieldMetadataId: ledger.fields.anchorObjectUid.id });
  check('replay.registry-still-refused', /not an active unique text field/.test(errorText(registry)), errorText(registry).slice(0, 240));

  const binding = await mutate(admin, 'registerEntityPermissionScopeBinding', { scopeFieldMetadataId: ledger.fields.workRecordScope.id });
  const bindingError = errorText(binding);
  check('replay.binding-refused', /refused/.test(bindingError), bindingError.slice(0, 240));

  const after = await gqlOrThrow(admin, DECLARATION, undefined, 'metadata');
  const stillOpen = await gql(tehran, `query { epiWorkRecords(filter: { name: { like: "EPI-E-%" } }) { totalCount } }`);
  check('replay.refusals-left-declaration-unchanged', JSON.stringify(after) === JSON.stringify(before) && stillOpen.data?.epiWorkRecords?.totalCount === 1250, { after: after.entityPermissionScopeDeclaration?.status });

  evidence.finishedAt = new Date().toISOString();
  fs.writeFileSync(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`);

  if (evidence.checks.some((entry) => !entry.pass)) process.exit(1);
};

main().catch((error) => {
  console.error('REPLAY_FAIL', String(error?.stack ?? error).slice(0, 1500));
  process.exit(1);
});
