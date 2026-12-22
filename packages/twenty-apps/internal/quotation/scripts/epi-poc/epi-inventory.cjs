#!/usr/bin/env node
// Read-only before/after inventory for the EPI permission-anchor POC.
// Prints counts and md5 digests only; never values of variables or secrets.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const WORKSPACE_SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';

const psql = (sql) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-v', 'ON_ERROR_STOP=1'],
    { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim();

const digest = (label, sql) => {
  const [count, md5] = psql(
    `select count(*) || '|' || coalesce(md5(string_agg(r::text, ',' order by r::text)), '-') from (${sql}) r;`,
  ).split('|');

  return [label, { count: Number(count), md5 }];
};

const W = `'${WORKSPACE_ID}'`;

const coreDigests = [
  digest('role', `select id, label, "canReadAllObjectRecords", "canUpdateAllObjectRecords", "canSoftDeleteAllObjectRecords", "canDestroyAllObjectRecords", "canUpdateAllSettings", "canAccessAllTools" from core.role where "workspaceId" = ${W}`),
  digest('roleTarget', `select id, "roleId", "userWorkspaceId", "apiKeyId", "agentId" from core."roleTarget" where "workspaceId" = ${W}`),
  digest('objectPermission', `select id, "roleId", "objectMetadataId", "canReadObjectRecords", "canUpdateObjectRecords", "canSoftDeleteObjectRecords", "canDestroyObjectRecords" from core."objectPermission" where "workspaceId" = ${W}`),
  digest('fieldPermission', `select id, "roleId", "fieldMetadataId", "canReadFieldValue", "canUpdateFieldValue" from core."fieldPermission" where "workspaceId" = ${W}`),
  digest('rolePermissionFlag', `select id, "roleId", "permissionFlagId" from core."rolePermissionFlag" where "workspaceId" = ${W}`),
  digest('rowLevelPermissionPredicate', `select id, "roleId", "deletedAt" from core."rowLevelPermissionPredicate" where "workspaceId" = ${W}`),
  digest('objectMetadata', `select id, "nameSingular", "isActive", "isSystem", "applicationId" from core."objectMetadata" where "workspaceId" = ${W}`),
  digest('fieldMetadata', `select id, "objectMetadataId", name, type, "isActive", settings::text from core."fieldMetadata" where "workspaceId" = ${W}`),
  digest('view', `select id, "objectMetadataId", name, "deletedAt" from core.view where "workspaceId" = ${W}`),
  digest('applicationVariable', `select "applicationId", key, md5(coalesce(value::text, '')) from core."applicationVariable" where "workspaceId" = ${W}`),
  digest('application', `select id, name, version from core.application where "workspaceId" = ${W}`),
  digest('featureFlag', `select key, value from core."featureFlag" where "workspaceId" = ${W}`),
  digest('keyValuePair', `select key, type, md5(coalesce(value::text, '')) from core."keyValuePair" where "workspaceId" = ${W}`),
  digest('userWorkspaceActive', `select id, "userId" from core."userWorkspace" where "workspaceId" = ${W} and "deletedAt" is null`),
  digest('apiKeyActive', `select id, name, "revokedAt" from core."apiKey" where "workspaceId" = ${W}`),
];

const tables = psql(
  `select table_name from information_schema.tables where table_schema = '${WORKSPACE_SCHEMA}' and table_type = 'BASE TABLE' order by 1;`,
)
  .split('\n')
  .filter(Boolean);

const tableColumns = psql(
  `select table_name || '|' || string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = '${WORKSPACE_SCHEMA}' and column_name in ('id', 'updatedAt', 'deletedAt') group by table_name;`,
)
  .split('\n')
  .filter(Boolean)
  .reduce((acc, line) => {
    const [table, columns] = line.split('|');
    acc[table] = columns.split(',');
    return acc;
  }, {});

const dataDigests = tables.map((table) => {
  const columns = (tableColumns[table] ?? []).map((column) => `"${column}"`);
  const projection = columns.length > 0 ? columns.join(', ') : '*';

  return digest(`data.${table}`, `select ${projection} from "${WORKSPACE_SCHEMA}"."${table}"`);
});

const inventory = {
  capturedAt: new Date().toISOString(),
  workspaceId: WORKSPACE_ID,
  core: Object.fromEntries(coreDigests),
  data: Object.fromEntries(dataDigests),
};

const outputPath = process.argv[2];

if (outputPath) {
  fs.writeFileSync(outputPath, `${JSON.stringify(inventory, null, 2)}\n`);
}

console.log(
  JSON.stringify({
    tables: tables.length,
    core: Object.fromEntries(coreDigests.map(([label, value]) => [label, value.count])),
  }),
);
