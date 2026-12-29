import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareCatalogs } from './compare-crm-catalogs.mjs';

function fixture(size = 251) {
  const objects = Array.from({ length: size }, (_, i) => ({
    package: { name: '@fixture/item-' + i, version: '1.0.0' },
  }));
  function snapshot(keyword, list) {
    const pages = [];
    for (let from = 0; from < size; from += 250)
      pages.push({ from, total: size, objects: list.slice(from, from + 250) });
    return { keyword, pages };
  }
  return [
    snapshot('twenty-app', objects),
    snapshot('crm-app', structuredClone(objects).reverse()),
  ];
}

for (const size of [1, 250, 251, 10000])
  test('order independent at size ' + size, () => {
    assert.equal(compareCatalogs(...fixture(size)).equal, true);
  });

test('equal counts do not hide removal, addition, or version drift', () => {
  const [a, b] = fixture(2);
  b.pages[0].objects[0].package.name = 'new-item';
  b.pages[0].objects[1].package.version = '1.1.0';
  assert.deepEqual(compareCatalogs(a, b), {
    before: 2,
    after: 2,
    removed: ['@fixture/item-1'],
    added: ['new-item'],
    changed: [{ name: '@fixture/item-0', before: '1.0.0', after: '1.1.0' }],
    equal: false,
  });
});
for (const [name, alter] of Object.entries({
  'missing page': (b) => b.pages.pop(),
  'bad offset': (b) => b.pages[1].from++,
  'shifting total': (b) => b.pages[1].total++,
  'short page': (b) => b.pages[0].objects.pop(),
  duplicate: (b) => (b.pages[1].objects[0] = b.pages[0].objects[0]),
  'wrong keyword': (b) => (b.keyword = 'twenty-app'),
  'invalid identity': (b) => (b.pages[0].objects[0].package.version = null),
})) {
  test('rejects ' + name, () => {
    const [a, b] = fixture();
    alter(b);
    assert.throws(() => compareCatalogs(a, b));
  });
}
test('empty and over-limit snapshots cannot pass', () => {
  for (const size of [0, 10001])
    assert.throws(() => compareCatalogs(...fixture(size)));
});
