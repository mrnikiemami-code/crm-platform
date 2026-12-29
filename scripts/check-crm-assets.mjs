// From the repository root: node scripts/check-crm-assets.mjs [built-front-directory]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const front = 'packages/twenty-front';
const ui = 'packages/twenty-ui/src';
const problems = [];
const retired =
  /(?:twenty-logo|twenty-star(?:-filled)?)\.svg|mcp-and-apis\/assets\/cover-(?:light|dark)\.png/i;
const retiredCovers = new Set([
  'ed26bed5e975ad147314a0532e1c99c688ebd77fe6f857a272f69bcc5ce78a73',
  'd2293a844653cdcdb43e4f50c3f8d0ea778beb53b3d79cf33c63d44774e07909',
]);
let scanned = 0;

function scan(root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const file = join(root, entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules', '.git'].includes(entry.name)) scan(file);
      continue;
    }
    if (!entry.isFile()) continue;
    scanned++;
    if (retired.test(file.replaceAll('\\', '/')))
      problems.push('Retired path: ' + file);
    if (
      /\.(?:[cm]?[jt]sx?|html|json|css|scss|svg|po|webmanifest)$/i.test(file) &&
      retired.test(readFileSync(file, 'utf8'))
    )
      problems.push('Retired reference: ' + file);
    if (
      /\.png$/i.test(file) &&
      retiredCovers.has(
        createHash('sha256').update(readFileSync(file)).digest('hex'),
      )
    )
      problems.push('Retired API cover: ' + file);
  }
}

// The PWA artwork lives at neutral, stable paths so an old build can have
// the correct filenames and dimensions but still contain the previous logo.
function getInstallIcons(root) {
  const dir = join(root, 'images/icons');
  if (!existsSync(dir)) {
    problems.push('Missing install icon directory: ' + dir);
    return [];
  }

  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.png$/i.test(entry.name))
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
}

function checkInstallIcons(source, dist) {
  const sourceIcons = getInstallIcons(source);
  const expectedCounts = { android: 6, ios: 26, windows11: 80 };

  for (const [platform, expected] of Object.entries(expectedCounts)) {
    const count = sourceIcons.filter(
      (file) => dirname(file) === platform,
    ).length;
    if (count !== expected) {
      problems.push(
        `Unexpected source install icon count for ${platform}: ${count} (expected ${expected})`,
      );
    }
  }

  if (sourceIcons.length !== 112) {
    problems.push(
      'Expected 112 source install icons, found ' + sourceIcons.length,
    );
  }

  if (!dist) return;

  const distIcons = new Set(getInstallIcons(dist));
  for (const icon of sourceIcons) {
    const sourceFile = join(source, 'images/icons', icon);
    const builtFile = join(dist, 'images/icons', icon);

    if (!distIcons.delete(icon)) {
      problems.push('Missing built install icon: ' + builtFile);
    } else if (!readFileSync(sourceFile).equals(readFileSync(builtFile))) {
      problems.push('Built install icon differs from source: ' + builtFile);
    }
  }

  for (const icon of distIcons) {
    problems.push(
      'Unexpected built install icon: ' + join(dist, 'images/icons', icon),
    );
  }
}

function checkPublic(root, index = join(root, 'index.html')) {
  const manifest = JSON.parse(
    readFileSync(join(root, 'manifest.json'), 'utf8'),
  );
  const html = readFileSync(index, 'utf8');
  const touch = html
    .match(/<link\b[^>]*\brel=["']apple-touch-icon["'][^>]*>/i)?.[0]
    ?.match(/\bhref=["']([^"']+)/i)?.[1];
  const list = [...manifest.icons, { src: touch, sizes: '180x180' }];
  for (const size of ['192x192', '512x512', 'any']) {
    if (!manifest.icons.some((icon) => icon.sizes === size))
      problems.push('Missing manifest icon ' + size + ' in ' + root);
  }
  for (const icon of list) {
    if (!icon.src?.startsWith('/') || icon.src.startsWith('//')) {
      problems.push('Expected local icon in ' + root);
      continue;
    }
    const file = join(root, new URL(icon.src, 'https://crm.invalid').pathname);
    const bytes = readFileSync(file);
    if (icon.sizes === 'any') {
      if (!bytes.equals(readFileSync(join(front, 'public/crm.svg'))))
        problems.push('Unexpected SVG: ' + file);
    } else if (
      bytes.length < 24 ||
      bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20) !== icon.sizes
    ) {
      problems.push('Unexpected PNG dimensions: ' + file);
    }
  }
}

for (const root of [
  front + '/src',
  front + '/public',
  ui,
  'packages/twenty-server/src',
  'packages/twenty-shared/src',
])
  scan(root);
const iconExports = readFileSync(join(ui, 'icon/index.ts'), 'utf8');
const rating = readFileSync(
  join(front, 'src/modules/ui/field/input/components/RatingInput.tsx'),
  'utf8',
);
if (!rating.includes('IconCrmStarFilled') || rating.includes('IconTwentyStar')) {
  problems.push('RatingInput must use the CRM star export');
}
for (const suffix of ['', 'Filled']) {
  const name = 'IconCrmStar' + suffix;
  if (!iconExports.includes(`export { ${name} } from './components/${name}'`)) {
    problems.push('Missing generated export: ' + name);
  }
  const file = join(ui, 'icon/components/IconCrmStar' + suffix + '.tsx');
  const asset = 'icons/crm-star' + (suffix ? '-filled' : '') + '.svg';
  if (
    !readFileSync(file, 'utf8').includes('@assets/' + asset + '?react') ||
    !existsSync(join(ui, 'assets', asset))
  )
    problems.push('Missing star asset for ' + file);
}
const header = readFileSync(
  join(front, 'src/modules/applications/components/AppConnectionHeader.tsx'),
  'utf8',
);
if (!header.includes('/crm.svg'))
  problems.push('Check CRM logo in connection header');
const page = readFileSync(
  join(front, 'src/pages/settings/api-webhooks/SettingsApiWebhooks.tsx'),
  'utf8',
);
for (const theme of ['light', 'dark']) {
  const path = 'settings/mcp-and-apis/assets/mcp-cover-' + theme + '.png';
  if (!page.includes(path) || !existsSync(join(front, 'src/modules', path)))
    problems.push('Missing API cover ' + theme);
}
const publicRoot = join(front, 'public');
const dist = process.argv[2] ? resolve(process.argv[2]) : undefined;
checkPublic(publicRoot, join(front, 'index.html'));
checkInstallIcons(publicRoot, dist);
if (dist) {
  scan(dist);
  checkPublic(dist);
}
console.log(
  'Files examined:',
  scanned,
  'build supplied:',
  Boolean(process.argv[2]),
  'problems:',
  problems.length,
);
for (const problem of problems) console.error(problem);
if (problems.length) process.exitCode = 1;
