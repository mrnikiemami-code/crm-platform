#!/usr/bin/env node
// Focused regressions for objects outside the EPI binding: existing row-level
// rules, admin reads, Quotation version and the T19 OFF preflight.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { EVIDENCE_DIR, WORKSPACE_ID, WORKSPACE_SCHEMA, psql, gql, mint, mintAdmin, errorText } = require('./epi-poc-lib.cjs');

const RESTRICTED_PREDICATE_OBJECTS = [
  { nameSingular: 'person', joinColumn: 'assigneeId' },
  { nameSingular: 'eventLead', joinColumn: 'assignedToId' },
  { nameSingular: 'eventRegistration', joinColumn: 'assigneeId' },
  { nameSingular: 'registrationPayment', joinColumn: 'assigneeId' },
  { nameSingular: 'salesInteraction', joinColumn: 'assigneeId' },
];
const ADMIN_UNREGISTERED_OBJECTS = ['person', 'company', 'opportunity', 'task', 'note', 'quotation', 'catalogItem', 'accountingConnection'];

const objectRow = (nameSingular) => {
  const namePlural = psql(`select "namePlural" from core."objectMetadata" where "workspaceId" = '${WORKSPACE_ID}' and "nameSingular" = '${nameSingular}';`);
  const tableName = psql(`select table_name from information_schema.tables where table_schema = '${WORKSPACE_SCHEMA}' and table_name in ('${nameSingular}', '_${nameSingular}') order by table_name limit 1;`);

  return { namePlural, table: `${WORKSPACE_SCHEMA}."${tableName}"` };
};

const apiCount = async (token, namePlural) => {
  const response = await gql(token, `query { ${namePlural} { totalCount } }`);

  return { count: response.data?.[namePlural]?.totalCount ?? null, error: errorText(response).slice(0, 120) };
};

const main = async () => {
  if (!process.env.CRM129_PILOT_B_PASSWORD) throw new Error('CRM129_PILOT_B_PASSWORD is not set');

  const admin = await mintAdmin();
  const pilotB = await mint('pilot.b@local.test', process.env.CRM129_PILOT_B_PASSWORD);
  const pilotBMemberId = psql(`select id from ${WORKSPACE_SCHEMA}."workspaceMember" where "userEmail" = 'pilot.b@local.test' and "deletedAt" is null;`);
  const checks = [];
  const check = (name, passed, details) => {
    checks.push({ name, passed, details });
    console.log(passed ? 'PASS' : 'FAIL', name, JSON.stringify(details));
  };

  for (const { nameSingular, joinColumn } of RESTRICTED_PREDICATE_OBJECTS) {
    const { namePlural, table } = objectRow(nameSingular);
    const expected = Number(psql(`select count(*) from ${table} where "deletedAt" is null and "${joinColumn}" = '${pilotBMemberId}';`));
    const actual = await apiCount(pilotB, namePlural);

    check(`regression.existing-row-rule.${nameSingular}`, actual.count === expected, { expected, actual });
  }

  for (const nameSingular of ADMIN_UNREGISTERED_OBJECTS) {
    const { namePlural, table } = objectRow(nameSingular);
    const expected = Number(psql(`select count(*) from ${table} where "deletedAt" is null;`));
    const actual = await apiCount(admin, namePlural);

    check(`regression.unregistered-object-unchanged.${nameSingular}`, actual.count === expected, { expected, actual });
  }

  const pilotBEpi = await apiCount(pilotB, 'epiWorkRecords');

  check('regression.unrelated-role-cannot-reach-epi', pilotBEpi.count === null || pilotBEpi.count === 0, pilotBEpi);

  const quotationVersion = psql(`select version from core.application where "workspaceId" = '${WORKSPACE_ID}' and name = 'پیش‌فاکتور' and "deletedAt" is null;`);

  check('regression.quotation-version', quotationVersion === '0.1.141', { quotationVersion });

  let preflight = '';

  try {
    preflight = execFileSync(process.execPath, [path.join(__dirname, '..', 'verify-t19-asan-gate.cjs'), '--preflight-only'], { encoding: 'utf8' });
  } catch (error) {
    preflight = `${error.stdout ?? ''}${error.stderr ?? ''}`;
  }

  check('regression.t19-preflight-off', /^PREFLIGHT_OFF/m.test(preflight), { verdict: preflight.trim().split('\n').pop().slice(0, 300) });

  const evidence = { generatedAt: new Date().toISOString(), checks };

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'regression-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify({ total: checks.length, passed: checks.filter((entry) => entry.passed).length }));

  if (!checks.every((entry) => entry.passed)) process.exit(1);
};

main().catch((error) => {
  console.error('REGRESSION_FAIL', error.message);
  process.exit(1);
});
