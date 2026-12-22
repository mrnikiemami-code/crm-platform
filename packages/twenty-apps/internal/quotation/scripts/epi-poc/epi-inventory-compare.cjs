#!/usr/bin/env node
// Compares the before/after inventories and attributes every difference to
// exact fixture ids, or to digest column ordering with unchanged row data.
const fs = require('node:fs');
const path = require('node:path');

const { EVIDENCE_DIR, WORKSPACE_ID, WORKSPACE_SCHEMA, loadLedger, psql } = require('./epi-poc-lib.cjs');

const before = JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, 'inventory-before.json'), 'utf8'));
const after = JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, 'inventory-after.json'), 'utf8'));
const ledger = loadLedger();
// earlier fixture runs were cleaned within the same before/after window
const ledgers = [ledger, ...['fixture-ledger-marker-era.json', 'fixture-ledger-epi3.json', 'fixture-ledger-epi4.json', 'fixture-ledger-epi5.json'].map((name) => path.join(EVIDENCE_DIR, name)).filter((file) => fs.existsSync(file)).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')))];
const DECLARATION_KEY = 'ENTITY_PERMISSION_SCOPE_DECLARATION';

const permutations = (items) =>
  items.length <= 1 ? [items] : items.flatMap((item, index) => permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]));

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');
const fixtureUserIds = ledgers.flatMap((entry) => Object.values(entry.users).map((user) => user.userId));
const fixtureApiKeyIds = ledgers.flatMap((entry) => Object.values(entry.apiKeys ?? {}).map((apiKey) => apiKey.id));
const md5Of = (sql) => psql(`select count(*) || '|' || coalesce(md5(string_agg(r::text, ',' order by r::text)), '-') from (${sql}) r;`);

const attributeCore = (key) => {
  if (key === 'keyValuePair') {
    const withoutFixtures = md5Of(`select key, type, md5(coalesce(value::text, '')) from core."keyValuePair" where "workspaceId" = '${WORKSPACE_ID}' and ("userId" is null or "userId" not in (${sqlList(fixtureUserIds)})) and key <> '${DECLARATION_KEY}'`);
    const fixtureRows = psql(`select key || ':' || count(*) from core."keyValuePair" where "workspaceId" = '${WORKSPACE_ID}' and "userId" in (${sqlList(fixtureUserIds)}) group by key order by key;`).split('\n').filter(Boolean);
    const declarationRow = psql(`select type || ':entries=' || (jsonb_array_length(value->'registries') + jsonb_array_length(value->'anchors') + jsonb_array_length(value->'bindings')) || ':audit=' || jsonb_array_length(value->'audit') from core."keyValuePair" where "workspaceId" = '${WORKSPACE_ID}' and key = '${DECLARATION_KEY}';`);

    return { explained: withoutFixtures === `${before.core[key].count}|${before.core[key].md5}` && /^CONFIG_VARIABLE:entries=0:/.test(declarationRow), reason: 'native onboarding flags of the soft-deleted fixture users, plus the emptied permission-scope declaration kept for its audit trail', fixtureRows, declarationRow };
  }

  if (key === 'apiKeyActive') {
    const withoutFixtures = md5Of(`select id, name, "revokedAt" from core."apiKey" where "workspaceId" = '${WORKSPACE_ID}' and id not in (${sqlList(fixtureApiKeyIds)})`);
    const fixtureRows = psql(`select name || ':revoked=' || ("revokedAt" is not null) from core."apiKey" where id in (${sqlList(fixtureApiKeyIds)});`).split('\n').filter(Boolean);

    return { explained: withoutFixtures === `${before.core[key].count}|${before.core[key].md5}`, reason: 'fixture API key kept as a revoked row by the native revoke route', fixtureRows };
  }

  return { explained: false, reason: 'unattributed' };
};

const attributeData = (key) => {
  const table = key.replace(/^data\./, '');
  const columns = psql(`select string_agg(column_name, ',') from information_schema.columns where table_schema = '${WORKSPACE_SCHEMA}' and table_name = '${table}' and column_name in ('id', 'updatedAt', 'deletedAt');`).split(',');
  const matchingOrder = permutations(columns).find((order) => md5Of(`select ${order.map((column) => `"${column}"`).join(', ')} from "${WORKSPACE_SCHEMA}"."${table}"`) === `${before.data[key].count}|${before.data[key].md5}`);

  return matchingOrder
    ? { explained: true, reason: 'row data identical; the before digest used an unordered column list (string_agg without ORDER BY)', matchingOrder }
    : { explained: false, reason: 'unattributed' };
};

const differences = [];

for (const section of ['core', 'data']) {
  for (const key of new Set([...Object.keys(before[section]), ...Object.keys(after[section])])) {
    if (JSON.stringify(before[section][key]) === JSON.stringify(after[section][key])) continue;

    differences.push({
      section,
      key,
      before: before[section][key],
      after: after[section][key],
      ...(section === 'core' ? attributeCore(key) : attributeData(key)),
    });
  }
}

const unchanged = ['core', 'data'].reduce((total, section) => total + Object.keys(before[section]).length, 0) - differences.length;
const result = { generatedAt: new Date().toISOString(), unchangedDigests: unchanged, differences, allExplained: differences.every((difference) => difference.explained) };

fs.writeFileSync(path.join(EVIDENCE_DIR, 'inventory-comparison.json'), `${JSON.stringify(result, null, 2)}\n`);
differences.forEach((difference) => console.log(difference.explained ? 'EXPLAINED' : 'UNEXPLAINED', `${difference.section}.${difference.key}`, difference.reason));
console.log(JSON.stringify({ unchangedDigests: unchanged, differences: differences.length, allExplained: result.allExplained }));

if (!result.allExplained) process.exit(1);
