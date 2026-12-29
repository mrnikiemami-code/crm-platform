// Compare saved registry search results offline. See CATALOG-PARITY.md.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pageSize = 250;
const maximum = 10000;

function inventory(snapshot, keyword) {
  if (
    snapshot?.keyword !== keyword ||
    !Array.isArray(snapshot.pages) ||
    !snapshot.pages.length
  )
    throw new Error('missing pages or incorrect keyword');
  const total = snapshot.pages[0]?.total;
  if (
    !Number.isSafeInteger(total) ||
    total < 1 ||
    total > maximum ||
    snapshot.pages.length !== Math.ceil(total / pageSize)
  ) {
    throw new Error('empty, truncated or incomplete inventory');
  }

  const packages = new Map();
  for (const [index, page] of snapshot.pages.entries()) {
    const from = index * pageSize;
    if (
      page?.from !== from ||
      page.total !== total ||
      !Array.isArray(page.objects) ||
      page.objects.length !== Math.min(pageSize, total - from)
    ) {
      throw new Error('page offset, total or size mismatch');
    }
    for (const item of page.objects) {
      const { name, version } = item?.package ?? {};
      if (
        typeof name !== 'string' ||
        !/^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i.test(
          name,
        ) ||
        typeof version !== 'string' ||
        !/^[a-z0-9][a-z0-9._+-]*$/i.test(version)
      ) {
        throw new Error('invalid package identity');
      }
      // Duplicates can hide a skipped record when the index moves between pages.
      if (packages.has(name))
        throw new Error('duplicate package across search results');
      packages.set(name, version);
    }
  }
  return packages;
}

export function compareCatalogs(before, after) {
  const original = inventory(before, 'twenty-app');
  const current = inventory(after, 'crm-app');
  const removed = [],
    added = [],
    changed = [];
  for (const name of [...original.keys()].sort()) {
    if (!current.has(name)) removed.push(name);
    else if (original.get(name) !== current.get(name)) {
      changed.push({
        name,
        before: original.get(name),
        after: current.get(name),
      });
    }
  }
  for (const name of [...current.keys()].sort()) {
    if (!original.has(name)) added.push(name);
  }
  return {
    before: original.size,
    after: current.size,
    removed,
    added,
    changed,
    equal: removed.length + added.length + changed.length === 0,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2) throw new Error();
    const snapshots = args.map((file) =>
      JSON.parse(readFileSync(file, 'utf8')),
    );
    const result = compareCatalogs(...snapshots);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.equal ? 0 : 1;
  } catch {
    // Native JSON errors can include untrusted response fragments.
    console.error(
      'Expected two complete, non-empty catalog snapshots. See CATALOG-PARITY.md.',
    );
    process.exitCode = 2;
  }
}
