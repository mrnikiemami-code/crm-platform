const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compare, probe, sql, run } = require('./audit-crm-recovery.cjs');
const vm = require('node:vm');
const a = {
  workspaces: [{ id: 'private-id' }],
  columns: [{ id: 'private-id', object: 'company', field: 'accountOwnerId' }],
  ledger: [],
  triggers: [
    { id: 'private-id', field: 'sy_test', body_marker: 'private-digest' },
  ],
  metadata: [],
};
test('equal structures', () =>
  assert.ok(Object.values(compare(a, a)).every((x) => x.differences === 0)));
test('ledger alone does not change column result', () => {
  const diff = compare(a, {
    ...a,
    ledger: [{ id: 'private-id', field: 'step' }],
  });
  assert.equal(diff.columns.differences, 0);
  assert.equal(diff.ledger.differences, 1);
});
test('trigger body drift without printing digest or IDs', () => {
  const d = compare(a, {
    ...a,
    triggers: [{ ...a.triggers[0], body_marker: 'private-digest2' }],
  });
  assert.equal(d.triggers.differences, 1);
  assert.doesNotMatch(JSON.stringify(d), /private/);
});
test('distinguishes missing recovery columns', () =>
  assert.equal(
    compare(a, { ...a, columns: [] }).columns.sample[0].change,
    'dev-only',
  ));
test('incomplete data cannot pass', () =>
  assert.equal(compare(a, {}).columns.incomplete, true));
test('rejects duplicate keys', () =>
  assert.equal(
    compare(a, { ...a, columns: a.columns.concat(a.columns) }).columns
      .ambiguous,
    true,
  ));
test('invalid container ID is refused before Docker', () =>
  assert.throws(() => run(['--env', 'none'])));
async function simulate(env, pid, fail = false) {
  const statements = [];
  const result = await vm.runInNewContext(
    '(' + probe.toString() + ')(queries)',
    {
      queries: sql,
      process: { env },
      require(name) {
        if (name === 'node:fs')
          return { readdirSync: () => [], readFileSync: () => pid };
        assert.equal(name, 'pg');
        return {
          Client: class {
            async connect() {}
            async end() {}
            async query(q) {
              statements.push(q);
              if (fail) throw Error('private');
              return { rows: [] };
            }
          },
        };
      },
    },
  );
  assert.doesNotMatch(JSON.stringify(result), /private/);
  return { result, statements };
}
test('checks only in read-only transaction', async () => {
  const { result, statements } = await simulate(
    { PG_DATABASE_URL: 'private', APP_SECRET: 'private' },
    'PG_DATABASE_URL=private',
  );
  assert.equal(result.error, undefined);
  assert.equal(result.pid1Mismatch[0], 'APP_SECRET');
  assert.match(statements[0], /READ ONLY$/);
  assert.equal(statements.at(-1), 'ROLLBACK');
  assert.ok(Object.values(sql).every((q) => q.startsWith('SELECT ')));
});
test('no implicit DB connection', async () =>
  assert.equal((await simulate({}, '')).statements.length, 0));
test('ambiguous DB stops before connect', async () =>
  assert.equal(
    (await simulate({ PG_DATABASE_URL: 'private' }, 'PG_DATABASE_URL=other'))
      .result.error,
    'AMBIGUOUS_DB_TARGET',
  ));
test('no database error details leaked', async () =>
  assert.equal(
    (
      await simulate(
        { PG_DATABASE_URL: 'private' },
        'PG_DATABASE_URL=private',
        true,
      )
    ).result.error,
    'INCOMPLETE_DB_CHECK',
  ));
