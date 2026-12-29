// Read-only. No response bodies, URLs, tokens or source lines enter the report.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const [scope] = process.argv.slice(2);
const roots = {
  front: ['packages/twenty-front/build'],
  website: [
    'packages/twenty-website/.next/server',
    'packages/twenty-website/.next/static',
    'packages/twenty-website/public',
  ],
  server: [
    'packages/twenty-server/dist',
    'packages/twenty-emails/dist',
    'packages/twenty-shared/dist',
  ],
};
if (scope !== 'source' && !Object.hasOwn(roots, scope))
  throw Error('Specify source, website, front or server');
const tracked = scope === 'source';
const counts = {
  files: 0,
  links: 0,
  binary: 0,
  named: 0,
  brand: 0,
  indicators: 0,
  literal: 0,
};
const report = 'inventory-' + scope + '.jsonl';
const output = fs.openSync(report, 'w');
const files = tracked
  ? execFileSync('git', ['ls-files', '-z'], {
      encoding: 'utf8',
      maxBuffer: 128 * 1024 ** 2,
    })
      .split('\0')
      .filter(Boolean)
  : roots[scope].flatMap((root) => {
      const found = [];
      function walk(dir) {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const file = path.join(dir, ent.name);
          if (ent.isDirectory()) walk(file);
          else found.push(file);
        }
      }
      walk(root);
      if (!found.length) throw Error('No artifacts under ' + root);
      return found;
    });
const emit = (row) => fs.writeSync(output, JSON.stringify(row) + '\n');
const names = /twenty|twenity|توئنتی|توینتی|توینیتی|تونتی/i;
const domains = [
  ...fs
    .readFileSync(
      'packages/twenty-shared/src/utils/isBlockedOutboundHost.ts',
      'utf8',
    )
    .matchAll(/^\s*'([a-z0-9.-]+)',\s*$/gm),
].map((m) => m[1]);
if (!domains.includes('twenty.com') || domains.length < 12)
  throw Error('Missing domain policy');
const indicator = new RegExp(
  domains.map((d) => d.replaceAll('.', '\\.')).join('|') +
    '|(?:github\\.com|raw\\.githubusercontent\\.com)/twentyhq|chatgpt\\.com/apps/twenty',
  'i',
);
const literal =
  /(?:https?:)?\/\/(?:[a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}\.*(?::[0-9]+)?(?:\/[a-z0-9_.-]+){0,3}|@[a-z0-9.-]+\.[a-z]{2,}/gi;
const hits = {};
for (const file of files.sort()) {
  const stat = fs.lstatSync(file);
  const symlink = stat.isSymbolicLink();
  if (!symlink && !stat.isFile()) throw Error('Non-file: ' + file);
  const data = symlink
    ? Buffer.from(fs.readlinkSync(file))
    : fs.readFileSync(file);
  const binary = data.includes(0);
  const text = data
    .toString(binary ? 'latin1' : 'utf8')
    .replace(/\\u([\da-f]{4})|\\x([\da-f]{2})|%([\da-f]{2})/gi, (_, a, b, c) =>
      String.fromCharCode(parseInt(a || b || c, 16)),
    )
    .replace(/\\\//g, '/');
  const named = names.test(file),
    brand = names.test(text),
    indicators = indicator.test(text);
  const targets = new Set();
  if (indicators)
    for (const match of text.matchAll(literal)) {
      const value = match[0].toLowerCase();
      const host = value
        .split('@')
        .at(-1)
        .replace(/^(?:https?:)?\/\//, '')
        .split(/[/:]/)[0]
        .replace(/\.+$/, '');
      const target = domains.find((d) => host === d || host.endsWith('.' + d));
      if (target) targets.add(target);
      else if (
        /\/\/(?:(?:raw|www)\.)?(?:github\.com|raw\.githubusercontent\.com)\/twentyhq(?:\/|$)|\/\/chatgpt\.com\/apps\/twenty(?:\/|$)/.test(
          value,
        )
      )
        targets.add('shared-account');
    }
  const category = symlink
    ? 'link'
    : /\/(?:__tests__|test|tests|fixtures|__fixtures__|__mocks__|__snapshots__|storybook)\//.test(
          file,
        ) || /\.(?:spec|test|stories)\./.test(file)
      ? 'test'
      : /\/locales\/|\.po$/.test(file)
        ? 'catalog'
        : /LICENSE|NOTICE|COPYING|\/legal\//.test(file)
          ? 'notice'
          : /\.map$/.test(file)
            ? 'source-map'
            : /^(?:docs\/|scripts\/|\.github\/)/.test(file)
              ? 'engineering'
              : /^(?:packages\/twenty-(?:front|website|server|ui|shared|emails|client-sdk|sdk)\/)/.test(
                    file,
                  )
                ? 'core'
                : 'other';
  counts.files++;
  counts.links += Number(symlink);
  counts.binary += Number(binary);
  counts.named += Number(named);
  counts.brand += Number(brand);
  counts.indicators += Number(indicators);
  if (targets.size) {
    counts.literal++;
    hits[category] = (hits[category] || 0) + 1;
    if (category === 'core' && hits[category] <= 400)
      console.log(
        'REVIEW ' + JSON.stringify(file) + ' ' + [...targets].join(','),
      );
  }
  emit({
    file,
    sha256: crypto.createHash('sha256').update(data).digest('hex'),
    category,
    named,
    brand,
    indicators,
    binary,
    targets: [...targets],
  });
}
if (!counts.files || counts.files !== new Set(files).size)
  throw Error('Incomplete coverage');
const summary = {
  scope,
  sha:
    process.env.GITHUB_SHA ||
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  counts,
  hits,
};
emit(summary);
fs.closeSync(output);
console.log(JSON.stringify(summary));
