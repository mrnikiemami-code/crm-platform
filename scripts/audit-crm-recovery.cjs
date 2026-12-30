'use strict';
// Node 24 on the Docker host. Pass the two *server* container IDs, never credentials.
// No shell, docker inspect dumps, restarts, filesystem writes or database mutations.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');

const sql = {
  workspaces: `SELECT id, "activationStatus" AS status FROM core.workspace
    WHERE "databaseSchema" IS NOT NULL ORDER BY id`,
  columns: `SELECT w.id, c.relname AS object, a.attname AS field,
      pg_catalog.format_type(a.atttypid,a.atttypmod) AS type, a.attnotnull AS required,
      EXISTS (SELECT FROM pg_catalog.pg_index i WHERE i.indrelid=c.oid
        AND i.indisvalid AND i.indkey[0]=a.attnum) AS indexed
    FROM core.workspace w JOIN pg_catalog.pg_namespace n ON n.nspname=w."databaseSchema"
    JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relkind IN ('r','p')
    JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND NOT a.attisdropped
    WHERE a.attname IN ('assignedToId','accountOwnerId','assigneeId','responsibleMemberId','responsibleRoleId')
    ORDER BY 1,2,3`,
  metadata: `SELECT o."workspaceId" AS id, o."nameSingular" AS object,
      o."isActive" AS active, o."isSystem" AS system, o."isRemote" AS remote,
      o."isUIEditable" AS editable, o.readability, o.writability,
      f.name AS field, f.type, f."isSystem" AS system_field, f."isActive" AS active_field,
      f.settings->>'joinColumnName' AS join_column, t."nameSingular" AS target
    FROM core."objectMetadata" o LEFT JOIN core."fieldMetadata" f
      ON f."objectMetadataId"=o.id AND f."workspaceId"=o."workspaceId"
      AND f.name IN ('assignedTo','accountOwner','assignee','responsibleMember','responsibleRoleId')
    LEFT JOIN core."objectMetadata" t ON t.id=f."relationTargetObjectMetadataId"
      AND t."workspaceId"=o."workspaceId"
    ORDER BY 1,2,9`,
  triggers: `SELECT w.id,c.relname AS object,t.tgname AS field,t.tgenabled AS enabled,
      strpos(p.prosrc,'twenty.record_access_ownership_transfer')>0 AS transfer_marker,
      md5(p.prosrc) AS body_marker,md5(pg_catalog.pg_get_triggerdef(t.oid)) AS binding_marker
    FROM core.workspace w JOIN pg_catalog.pg_namespace n ON n.nspname=w."databaseSchema"
    JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid
    JOIN pg_catalog.pg_trigger t ON t.tgrelid=c.oid AND NOT t.tgisinternal
    JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid
    WHERE t.tgname IN ('sy_record_access_event_lead','sy_record_access_event_registration',
      'sy_record_access_registration_payment','sy_record_access_sales_interaction')
    ORDER BY 1,2,3`,
  ledger: `SELECT DISTINCT ON ("workspaceId",name) "workspaceId" AS id,name AS field,status,attempt
    FROM core."upgradeMigration" WHERE name ILIKE '%ownership%'
    ORDER BY "workspaceId",name,attempt DESC,"createdAt" DESC`,
};

// This function runs inside the application's container. Never serialize env values.
async function probe(queries) {
  const fs = require('node:fs');
  const names = [
    'PG_DATABASE_URL',
    'REDIS_URL',
    'APP_SECRET',
    'ENCRYPTION_KEY',
    'FALLBACK_ENCRYPTION_KEY',
    'SERVER_URL',
    'STORAGE_TYPE',
    'DEFAULT_SUBDOMAIN',
    'DISABLE_DB_MIGRATIONS',
    'DISABLE_CRON_JOBS_REGISTRATION',
  ];
  const persisted = Object.fromEntries(
    names.map((k) => [k, Boolean(process.env[k])]),
  );
  const report = {
    persisted,
    migrationsOff: process.env.DISABLE_DB_MIGRATIONS === 'true',
    cronOff: process.env.DISABLE_CRON_JOBS_REGISTRATION === 'true',
    tables: {},
  };
  try {
    const base = '/app/packages/twenty-server/dist/';
    const dir = base + 'database/commands/upgrade-version-command/2-42';
    report.compiledOwnership = fs
      .readdirSync(dir)
      .filter((x) => x.endsWith('.js') && /179842648561[78]-/.test(x)).length;
  } catch {
    report.compiledOwnership = 'unverified';
  }
  // A wrapper can set variables only for the running process. Compare flags locally.
  try {
    const pidEnv = fs.readFileSync('/proc/1/environ', 'utf8').split('\0');
    report.pid1Mismatch = names.filter((k) => {
      const line = pidEnv.find((x) => x.startsWith(k + '='));
      return (
        (line === undefined ? undefined : line.slice(k.length + 1)) !==
        process.env[k]
      );
    });
  } catch {
    report.pid1Mismatch = 'unverified';
  }
  let client;
  try {
    if (!persisted.PG_DATABASE_URL) {
      report.error = 'DB_URL_NOT_IN_CONTAINER_CONFIG';
      return report;
    }
    if (
      Array.isArray(report.pid1Mismatch) &&
      report.pid1Mismatch.includes('PG_DATABASE_URL')
    ) {
      report.error = 'AMBIGUOUS_DB_TARGET';
      return report;
    }
    const { Client } = require('pg');
    client = new Client({
      connectionString: process.env.PG_DATABASE_URL,
      application_name: 'crm_recovery_readonly',
      connectionTimeoutMillis: 5000,
    });
    await client.connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout='10s'");
    await client.query("SET LOCAL lock_timeout='2s'");
    for (const [name, query] of Object.entries(queries)) {
      report.stage = name;
      report.tables[name] = (await client.query(query)).rows;
    }
    await client.query('ROLLBACK');
    delete report.stage;
  } catch {
    report.error = 'INCOMPLETE_DB_CHECK';
  } finally {
    if (client) await client.end().catch(() => {});
  }
  return report;
}

function compare(left, right) {
  const result = {};
  for (const key of Object.keys(sql)) {
    const a = left[key],
      b = right[key];
    if (!a || !b) {
      result[key] = { incomplete: true };
      continue;
    }
    const index = (rows) =>
      new Map(
        rows.map((row) => [
          JSON.stringify([row.id, row.object, row.field]),
          row,
        ]),
      );
    const x = index(a),
      y = index(b);
    if (x.size !== a.length || y.size !== b.length) {
      result[key] = { ambiguous: true };
      continue;
    }
    const diffs = [];
    const spaces = [
      ...new Set(
        [...(left.workspaces || []), ...(right.workspaces || [])].map(
          (row) => row.id,
        ),
      ),
    ].sort();
    for (const id of new Set([...x.keys(), ...y.keys()])) {
      const l = x.get(id),
        r = y.get(id);
      if (JSON.stringify(l) === JSON.stringify(r)) continue;
      const row = l || r;
      diffs.push({
        workspace: spaces.indexOf(row.id) + 1,
        object: row.object,
        field: row.field,
        change: !l
          ? 'recovery-only'
          : !r
            ? 'dev-only'
            : Object.keys(row).filter((k) => l[k] !== r[k]),
      });
    }
    result[key] = {
      dev: a.length,
      recovery: b.length,
      differences: diffs.length,
      sample: diffs.slice(0, 30),
    };
  }
  return result;
}
function docker(args, input) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    input,
    timeout: 65000,
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 8388608,
  }).trim();
}
function inspect(id) {
  assert.match(id, /^[0-9a-f]{12,64}$/);
  const format =
    '{{.Id}} {{.State.Running}} {{.HostConfig.AutoRemove}} {{.Image}}';
  const [full, running, auto, image] = docker([
    'inspect',
    '--type',
    'container',
    '--format',
    format,
    id,
  ]).split(' ');
  assert.equal(running, 'true');
  const mounts = docker([
    'inspect',
    '--type',
    'container',
    '--format',
    '{{range .Mounts}}{{println .Type .Destination .RW}}{{end}}',
    full,
  ]);
  const codeMounts = mounts.split('\n').filter(
    (x) =>
      x &&
      ['dist', 'scripts'].some((part) => {
        const path = '/app/packages/twenty-server/' + part;
        const dst = x.split(' ')[1];
        return (
          dst &&
          (dst === path ||
            path.startsWith(dst + '/') ||
            dst.startsWith(path + '/'))
        );
      }),
  );
  let imageAvailable = true;
  try {
    docker(['image', 'inspect', '--format', '{{.Id}}', image]);
  } catch {
    imageAvailable = false;
  }
  // Only boolean markers go to stdout. Never request raw arguments or environment.
  const hints = docker([
    'inspect',
    '--type',
    'container',
    '--format',
    '{{range .Args}}{{if or (eq . "--env-file") (eq . "--env-file-if-exists")}}envflag{{end}}{{end}}{{range .Mounts}}{{if eq .Type "bind"}}bind{{end}}{{end}}',
    full,
  ]);
  return {
    full,
    autoRemove: auto === 'true',
    imageAvailable,
    codeMounts,
    bindMountsPresent: hints.includes('bind'),
    explicitEnvFileFlag: hints.includes('envflag'),
  };
}
function run(ids) {
  assert.equal(ids.length, 2);
  const targets = ids.map(inspect);
  assert.notEqual(targets[0].full, targets[1].full);
  const results = targets.map(({ full, ...state }) => {
    const input =
      '(' +
      probe.toString() +
      ')(' +
      JSON.stringify(sql) +
      ').then(x=>console.log(JSON.stringify(x)))';
    const obj = JSON.parse(
      docker(
        ['exec', '-i', '-w', '/app/packages/twenty-server', full, 'node', '-'],
        input,
      ),
    );
    return { ...state, ...obj };
  });
  const overview = ({ tables, ...rest }) => ({
    ...rest,
    transferMarkers: tables.triggers?.filter((t) => t.transfer_marker).length,
    ledgerCompleted: tables.ledger?.filter((t) => t.status === 'completed')
      .length,
  });
  const diff = compare(results[0].tables, results[1].tables);
  console.log(
    JSON.stringify(
      {
        dev: overview(results[0]),
        recovery: overview(results[1]),
        diff,
        restartVerified: false,
        upgradeAuthorized: false,
      },
      null,
      2,
    ),
  );
  if (
    results.some((r) => r.error || !r.tables.workspaces?.length) ||
    Object.values(diff).some((x) => x.incomplete || x.ambiguous)
  )
    process.exitCode = 2;
}
if (require.main === module) {
  try {
    run(process.argv.slice(2));
  } catch {
    console.error(
      'INCOMPLETE: verify two distinct running server IDs, Docker access and Node working directory.',
    );
    process.exitCode = 1;
  }
}
module.exports = { compare, sql, probe, run };
